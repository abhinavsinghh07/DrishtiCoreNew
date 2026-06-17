import { InferenceSession } from 'onnxruntime-react-native';
import RNFS from 'react-native-fs';

let faceNetSession = null;
let livenessSession = null;

export const loadAIModels = async () => {
  try {
    console.log("Extracting AI Models from Android APK... 📦");

    const faceNetPath = `${RNFS.DocumentDirectoryPath}/mobilefacenet_quant.onnx`;
    const livenessPath = `${RNFS.DocumentDirectoryPath}/liveness_quant.onnx`;

    if (!(await RNFS.exists(faceNetPath))) {
      await RNFS.copyFileAssets('mobilefacenet_quant.onnx', faceNetPath);
    }
    
    if (!(await RNFS.exists(livenessPath))) {
      await RNFS.copyFileAssets('liveness_quant.onnx', livenessPath);
    }

    console.log("Models Extracted! Booting ONNX Engine... 🧠");

    // ADD THE 'file://' PREFIX SO ANDROID KNOWS IT IS A LOCAL FILE
    const faceNetUri = `file://${faceNetPath}`;
    const livenessUri = `file://${livenessPath}`;

    // Feed the proper URI strings to the ONNX engine
    faceNetSession = await InferenceSession.create(faceNetUri);
    console.log("MobileFaceNet Loaded! ✅");

    livenessSession = await InferenceSession.create(livenessUri);
    console.log("Liveness Filter Loaded! ✅");

    return true;
  } catch (error) {
    console.error("Failed to load AI Models: ❌", error);
    return false;
  }
};

// Export getters so App.tsx can reference loaded sessions
export const getFaceNetSession = () => faceNetSession;
export const getLivenessSession = () => livenessSession;