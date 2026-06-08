import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Camera, useCameraDevice, useCameraPermission } from 'react-native-vision-camera';

export default function App() {
  // 1. Hook into the device camera hardware
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('front');

  // 2. Ask the user for permission on first boot
  useEffect(() => {
    if (!hasPermission) {
      requestPermission();
    }
  }, [hasPermission]);

  // 3. Loading States
  if (!hasPermission) return <View style={styles.container}><Text style={styles.text}>Requesting Camera Permission...</Text></View>;
  if (device == null) return <View style={styles.container}><Text style={styles.text}>No Camera Hardware Found</Text></View>;

  // 4. The Main UI Render
  return (
    <View style={styles.container}>
      {/* Live Camera Feed */}
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={true}
      />
      
      {/* DrishtiCore Custom Overlay */}
      <View style={styles.overlay}>
        <View style={styles.header}>
          <Text style={styles.logo}>DrishtiCore</Text>
          <Text style={styles.badge}>🔴 OFFLINE</Text>
        </View>
        
        {/* Cyber-Cyan Targeting Box */}
        <View style={styles.targetBox} />
        
        <Text style={styles.promptText}>Please blink to verify...</Text>
      </View>
    </View>
  );
}

// 5. Aesthetic Styling
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B192C', justifyContent: 'center', alignItems: 'center' },
  text: { color: '#00E5FF', fontSize: 18, fontWeight: 'bold' },
  overlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', alignItems: 'center', paddingVertical: 60, paddingHorizontal: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', width: '100%' },
  logo: { color: '#FFFFFF', fontSize: 20, fontWeight: 'bold', letterSpacing: 1 },
  badge: { color: '#FF4444', fontWeight: 'bold', fontSize: 16, backgroundColor: '#1A1A1A', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, overflow: 'hidden' },
  targetBox: { width: 280, height: 280, borderWidth: 4, borderColor: '#00E5FF', borderRadius: 20, backgroundColor: 'transparent' },
  promptText: { color: '#FFFFFF', fontSize: 22, fontWeight: '600', backgroundColor: 'rgba(11, 25, 44, 0.7)', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 }
});