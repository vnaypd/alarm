// public/sw.js
const CACHE_NAME = 'smart-alarm-v3';
const ALARM_DB_NAME = 'smartAlarmsDB';

// Install Service Worker
self.addEventListener('install', (event) => {
     console.log('Service Worker installed');
     self.skipWaiting();
});

// Activate Service Worker
self.addEventListener('activate', (event) => {
     console.log('Service Worker activated');
     event.waitUntil(self.clients.claim());
     startBackgroundAlarmChecker();
});

// Background alarm checking (runs even when tab is closed)
function startBackgroundAlarmChecker() {
     setInterval(() => {
          checkBackgroundAlarms();
     }, 30000); // Check every 30 seconds
}

async function checkBackgroundAlarms() {
     try {
          const alarms = await getAlarmsFromDB();
          const now = Date.now();

          alarms.forEach(alarm => {
               // Check if alarm should ring (within 10-minute window)
               if (alarm.isActive && now >= alarm.scheduledTime && now <= alarm.scheduledTime + 600000) {
                    console.log('Background: Alarm triggered', alarm.label);
                    triggerBackgroundAlarm(alarm);
               }
          });
     } catch (error) {
          console.log('Background alarm check error:', error);
     }
}

async function getAlarmsFromDB() {
     return new Promise((resolve) => {
          const request = indexedDB.open(ALARM_DB_NAME, 1);

          request.onsuccess = (event) => {
               const db = event.target.result;
               if (!db.objectStoreNames.contains('alarms')) {
                    resolve([]);
                    return;
               }

               const transaction = db.transaction(['alarms'], 'readonly');
               const store = transaction.objectStore('alarms');
               const getAllRequest = store.getAll();

               getAllRequest.onsuccess = () => resolve(getAllRequest.result || []);
               getAllRequest.onerror = () => resolve([]);
          };

          request.onerror = () => resolve([]);
     });
}

function triggerBackgroundAlarm(alarm) {
     // Show browser notification (works even when tab closed)
     self.registration.showNotification(`🚨 ${alarm.label}`, {
          body: 'Click to solve the question and stop the alarm!',
          icon: '/icons/icon-192x192.png',
          badge: '/icons/icon-192x192.png',
          tag: `alarm-${alarm.id}`,
          requireInteraction: true,
          silent: false,
          vibrate: [200, 100, 200, 100, 200],
          data: {
               alarmId: alarm.id,
               alarmData: alarm
          }
     });

     // Deactivate alarm in background
     deactivateAlarmInDB(alarm.id);
}

async function deactivateAlarmInDB(alarmId) {
     const request = indexedDB.open(ALARM_DB_NAME, 1);

     request.onsuccess = (event) => {
          const db = event.target.result;
          if (db.objectStoreNames.contains('alarms')) {
               const transaction = db.transaction(['alarms'], 'readwrite');
               const store = transaction.objectStore('alarms');
               const getRequest = store.get(alarmId);

               getRequest.onsuccess = () => {
                    const alarm = getRequest.result;
                    if (alarm) {
                         alarm.isActive = false;
                         store.put(alarm);
                    }
               };
          }
     };
}

// Handle notification clicks
self.addEventListener('notificationclick', (event) => {
     event.notification.close();

     const alarmData = event.notification.data.alarmData;

     event.waitUntil(
          self.clients.matchAll().then(clients => {
               // Focus existing tab or open new one
               if (clients.length > 0) {
                    clients[0].focus();
                    clients[0].postMessage({
                         type: 'ALARM_TRIGGERED_BACKGROUND',
                         alarm: alarmData
                    });
               } else {
                    // Open new tab with alarm data
                    self.clients.openWindow('/?alarm=' + alarmData.id);
               }
          })
     );
});

// Handle messages from main app
self.addEventListener('message', (event) => {
     if (event.data.type === 'NEW_ALARM') {
          console.log('Service Worker: New alarm registered');
     }
});