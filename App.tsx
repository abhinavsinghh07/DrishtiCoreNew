// @ts-nocheck
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Alert } from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useFrameProcessor,
  VisionCameraProxy,
  type Frame,
} from 'react-native-vision-camera';
import { useFaceDetector } from 'react-native-vision-camera-face-detector';
import { runOnJS } from 'react-native-reanimated'; // Crucial for thread bridging
import { Tensor } from 'onnxruntime-react-native'; // ONNX math module

// Your custom architecture imports
import { initializeDatabase, getRegisteredWorkers, saveOfflineLog, registerNewWorker } from './src/database/OfflineStorage';
import { initializeOnlineSync } from './src/database/OnlineStorage';
import { loadAIModels, getFaceNetSession, getLivenessSession } from './src/ai/Engine';

// Initialize Native Plugin safely
const cropAndFormatFacePlugin = VisionCameraProxy?.initFrameProcessorPlugin?.('cropAndFormatFace', {});

// Helper function to calculate math vector distance (Euclidean)
const calculateDistance = (vec1, vec2) => {
  let sum = 0;
  for (let i = 0; i < vec1.length; i++) {
    sum += Math.pow(vec1[i] - vec2[i], 2);
  }
  return Math.sqrt(sum);
};

// Softmax utility to convert raw logits to probabilities
const softmax = (logits: number[]): number[] => {
  const maxLogit = Math.max(...logits);
  const scores = logits.map(l => Math.exp(l - maxLogit));
  const sumScores = scores.reduce((a, b) => a + b, 0);
  return scores.map(s => s / sumScores);
};

// Resizes NCHW float array [1, 3, 112, 112] to [1, 3, 80, 80] using Bilinear Interpolation
const resizeBilinearNCHW = (
  srcArray: number[] | Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Float32Array => {
  const channels = 3;
  const dstSize = dstW * dstH;
  const dstArray = new Float32Array(channels * dstSize);
  
  for (let c = 0; c < channels; c++) {
    const srcOffset = c * srcW * srcH;
    const dstOffset = c * dstW * dstH;
    
    for (let dy = 0; dy < dstH; dy++) {
      const y = (dy * (srcH - 1)) / (dstH - 1);
      const y0 = Math.floor(y);
      const y1 = Math.min(y0 + 1, srcH - 1);
      const dyWeight = y - y0;
      
      for (let dx = 0; dx < dstW; dx++) {
        const x = (dx * (srcW - 1)) / (dstW - 1);
        const x0 = Math.floor(x);
        const x1 = Math.min(x0 + 1, srcW - 1);
        const dxWeight = x - x0;
        
        const val00 = srcArray[srcOffset + y0 * srcW + x0];
        const val10 = srcArray[srcOffset + y0 * srcW + x1];
        const val01 = srcArray[srcOffset + y1 * srcW + x0];
        const val11 = srcArray[srcOffset + y1 * srcW + x1];
        
        const interpolated = 
          val00 * (1 - dxWeight) * (1 - dyWeight) +
          val10 * dxWeight * (1 - dyWeight) +
          val01 * (1 - dxWeight) * dyWeight +
          val11 * dxWeight * dyWeight;
          
        dstArray[dstOffset + dy * dstW + dx] = interpolated;
      }
    }
  }
  return dstArray;
};

export default function App() {
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('front');

  const [isAiCoreLoading, setIsAiCoreLoading] = useState(false);
  const [isRegistrationMode, setIsRegistrationMode] = useState(false);
  const recognitionSessionRef = useRef<any>(null);
  const livenessSessionRef = useRef<any>(null);
  const isProcessingRef = useRef<boolean>(false); // Prevents spamming the AI

  const faceDetector = useFaceDetector({
    performanceMode: 'fast',
  });

  useEffect(() => {
    initializeDatabase();
    initializeOnlineSync();

    setIsAiCoreLoading(true);

    loadAIModels()
      .then((success) => {
        if (success) {
          recognitionSessionRef.current = getFaceNetSession();
          livenessSessionRef.current = getLivenessSession();
          console.log('AI models and sessions loaded successfully! ✅');
        } else {
          console.log('Failed to load AI models ❌');
        }
      })
      .catch(error => {
        console.log('Model Load Error:', error);
      })
      .finally(() => {
        setIsAiCoreLoading(false);
      });

    if (!hasPermission) {
      requestPermission();
    }
  }, [hasPermission, requestPermission]);

  // --- THE BRAIN: Runs on the main JavaScript thread ---
  const processFaceData = async (floatArray: number[]) => {
    if (isProcessingRef.current || !recognitionSessionRef.current) return;
    isProcessingRef.current = true; 

    try {
      // 1. --- LIVENESS DETECTION (ANTI-SPOOFING) ---
      if (livenessSessionRef.current) {
        console.log("Checking liveness... 🔎");
        // MiniFASNetV2 expects [1, 3, 80, 80] input shape
        const resizedFloatArray = resizeBilinearNCHW(floatArray, 112, 112, 80, 80);
        const livenessTensor = new Tensor('float32', resizedFloatArray, [1, 3, 80, 80]);
        
        const livenessOutput = await livenessSessionRef.current.run({ input: livenessTensor });
        const livenessLogits = livenessOutput[Object.keys(livenessOutput)[0]].data;
        
        const probs = softmax(Array.from(livenessLogits));
        const liveScore = probs[1]; // Index 1 represents "Real Face"
        
        const threshold = 0.85; // Custom strictness threshold
        
        if (liveScore < threshold) {
          console.log(`❌ Spoof Detected! Liveness Score: ${liveScore.toFixed(4)}`);
          Alert.alert("Authentication Failed", "Face liveness check failed. Please scan a live face.");
          return; // Abort face recognition
        }
        
        console.log(`✅ Liveness Verified! Score: ${liveScore.toFixed(4)}`);
      }

      // 2. --- FACE RECOGNITION ---
      const tensorBuffer = new Float32Array(floatArray);
      const inputTensor = new Tensor('float32', tensorBuffer, [1, 3, 112, 112]);
      const output = await recognitionSessionRef.current.run({ input: inputTensor });
      const faceVector = output[Object.keys(output)[0]].data;

      // MODE 1: REGISTRATION
      if (isRegistrationMode) {
        const newWorkerId = `EMP_${Math.floor(Math.random() * 1000)}`;
        const success = registerNewWorker(newWorkerId, faceVector);
        
        if (success) {
          setIsRegistrationMode(false); 
          console.log(`Registered new face as: ${newWorkerId}`);
          Alert.alert("Success", `Registered face as: ${newWorkerId}`);
        }
      } 
      // MODE 2: ATTENDANCE MATCHING
      else {
        const workers = getRegisteredWorkers() || [];
        let matchedWorkerId = null;

        for (let worker of workers) {
          const distance = calculateDistance(faceVector, worker.savedVector);
          if (distance < 0.8) { 
            matchedWorkerId = worker.id;
            break;
          }
        }

        if (matchedWorkerId) {
          console.log(`✅ Match found! Logged Worker ID: ${matchedWorkerId}`);
          const newLogId = `LOG_${Math.floor(Math.random() * 10000)}`;
          saveOfflineLog(newLogId, matchedWorkerId);
          Alert.alert("Attendance Logged", `Welcome, Worker ${matchedWorkerId}!`);
        } else {
          console.log("❌ Face not recognized. Please register first.");
          Alert.alert("Not Recognized", "Face not recognized. Please register first.");
        }
      }

    } catch (error) {
      console.log('Processing Error:', error);
    } finally {
      setTimeout(() => {
        isProcessingRef.current = false;
      }, 3000);
    }
  };

  // --- THE OPTIC NERVE: Runs on the background UI Worklet thread ---
  const frameProcessor = useFrameProcessor((frame: Frame) => {
    'worklet';

    const faces = faceDetector.detectFaces(frame);

    if (faces.length > 0) {
      const face: any = faces[0];

      if (!isAiCoreLoading && cropAndFormatFacePlugin) {
        try {
          const floatArray = cropAndFormatFacePlugin.call(
            frame,
            face.bounds?.x ?? 0,
            face.bounds?.y ?? 0,
            face.bounds?.width ?? 0,
            face.bounds?.height ?? 0
          );

          if (floatArray) {
            runOnJS(processFaceData)(floatArray);
          }
        } catch (error) {
          console.log('Native Plugin Error:', error);
        }
      }
    }
  }, [isAiCoreLoading, faceDetector]);

  if (!hasPermission) {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>Requesting Camera Permission...</Text>
      </View>
    );
  }

  if (device == null) {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>No Camera Hardware Found</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={true}
        frameProcessor={frameProcessor}
      />

      <View style={styles.overlay}>
        <View style={styles.header}>
          <Text style={styles.logo}>DrishtiCore</Text>
          <Text style={styles.badge}>🔴 OFFLINE</Text>
        </View>
        
        <TouchableOpacity 
          style={[styles.regButton, isRegistrationMode ? styles.regActive : null]} 
          onPress={() => setIsRegistrationMode(!isRegistrationMode)}
        >
          <Text style={styles.regText}>
            {isRegistrationMode ? "SCANNING TO REGISTER..." : "+ REGISTER NEW FACE"}
          </Text>
        </TouchableOpacity>

        <View style={styles.targetBox} />

        <Text style={styles.promptText}>Please blink to verify...</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B192C', justifyContent: 'center', alignItems: 'center' },
  text: { color: '#00E5FF', fontSize: 18, fontWeight: 'bold' },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', alignItems: 'center', paddingVertical: 60, paddingHorizontal: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', width: '100%' },
  logo: { color: '#FFFFFF', fontSize: 20, fontWeight: 'bold', letterSpacing: 1 },
  badge: { color: '#FF4444', fontWeight: 'bold', fontSize: 16, backgroundColor: '#1A1A1A', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' },
  targetBox: { width: 280, height: 280, borderWidth: 4, borderColor: '#00E5FF', borderRadius: 20, backgroundColor: 'transparent' },
  promptText: { color: '#FFFFFF', fontSize: 22, fontWeight: '600', backgroundColor: 'rgba(11, 25, 44, 0.7)', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 },
  regButton: { backgroundColor: '#00E5FF', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 24 },
  regActive: { backgroundColor: '#FF4444' },
  regText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 16 }
});