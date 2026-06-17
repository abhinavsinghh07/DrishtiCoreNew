import { open } from 'react-native-quick-sqlite';

const db = open({ name: 'DrishtiCore_Offline.sqlite' });

export const initializeDatabase = () => {
  try {
    // 1. Table for daily attendance logs
    db.execute(`
      CREATE TABLE IF NOT EXISTS AttendanceLogs (
        log_id TEXT PRIMARY KEY,
        worker_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        synced INTEGER DEFAULT 0
      );
    `);
    
    // 2. NEW: Table to actually store registered faces
    db.execute(`
      CREATE TABLE IF NOT EXISTS Workers (
        worker_id TEXT PRIMARY KEY,
        face_vector TEXT NOT NULL
      );
    `);
    console.log("Real-Time Database Initialized Successfully! 🟢");
  } catch (error) {
    console.error("Database Initialization Failed: 🔴", error);
  }
};

// NEW: Save a real face scan to the database
export const registerNewWorker = (workerId, vectorArray) => {
  try {
    // Convert the Float32Array into a string so SQLite can store it
    const vectorString = JSON.stringify(Array.from(vectorArray));
    db.execute(
      `INSERT INTO Workers (worker_id, face_vector) VALUES (?, ?)`,
      [workerId, vectorString]
    );
    console.log(`✅ SUCCESS: Worker ${workerId} face registered in SQLite!`);
    return true;
  } catch (error) {
    console.error("Failed to register worker:", error);
    return false;
  }
};

// UPDATED: Fetch real faces from the database
export const getRegisteredWorkers = () => {
  try {
    const { rows } = db.execute(`SELECT * FROM Workers`);
    let workers = [];
    
    for (let i = 0; i < rows.length; i++) {
      workers.push({
        id: rows.item(i).worker_id,
        // Convert the string back into a math array for comparison
        savedVector: JSON.parse(rows.item(i).face_vector) 
      });
    }
    return workers;
  } catch (error) {
    console.error("Failed to fetch workers:", error);
    return [];
  }
};

export const saveOfflineLog = (logId, workerId) => {
  const currentTime = new Date().toISOString();
  try {
    db.execute(
      `INSERT INTO AttendanceLogs (log_id, worker_id, timestamp, synced) VALUES (?, ?, ?, ?)`,
      [logId, workerId, currentTime, 0]
    );
    console.log(`💾 Log saved for worker ${workerId} offline.`);
  } catch (error) {
    console.error("Failed to save log:", error);
  }
};