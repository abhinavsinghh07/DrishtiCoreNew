import NetInfo from '@react-native-community/netinfo';
import {open} from 'react-native-quick-sqlite';

const db = open({name: 'DrishtiCore_Offline.sqlite'});

const ONLINE_SYNC_URL = 'https://YOUR_API_GATEWAY_URL_HERE/attendance/sync';

const getUnsyncedLogs = () => {
  try {
    const result = db.execute(`
      SELECT log_id, worker_id, timestamp, synced
      FROM AttendanceLogs
      WHERE synced = 0
    `);

    return result?.rows?._array || [];
  } catch (error) {
    console.error('Failed to fetch unsynced logs:', error);
    return [];
  }
};

const markLogAsSynced = logId => {
  try {
    db.execute(
      `
      UPDATE AttendanceLogs
      SET synced = 1
      WHERE log_id = ?
      `,
      [logId],
    );
  } catch (error) {
    console.error('Failed to mark log as synced:', error);
  }
};

export const syncLogsToServer = async () => {
  try {
    const logs = getUnsyncedLogs();

    if (!logs.length) {
      console.log('No pending attendance logs to sync.');
      return;
    }

    const response = await fetch(ONLINE_SYNC_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        logs,
      }),
    });

    if (!response.ok) {
      throw new Error(`Server responded with status ${response.status}`);
    }

    logs.forEach(log => {
      markLogAsSynced(log.log_id);
    });

    console.log(`${logs.length} attendance log(s) synced successfully.`);
  } catch (error) {
    console.error('Attendance sync failed:', error);
  }
};

export const initializeOnlineSync = () => {
  NetInfo.addEventListener(state => {
    const isOnline = state.isConnected === true && state.isInternetReachable !== false;

    if (isOnline) {
      console.log('Internet available. Checking for unsynced logs...');
      syncLogsToServer();
    }
  });

  console.log('Online sync engine initialized.');
};