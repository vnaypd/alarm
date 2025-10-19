// public/sw.js
const CACHE_NAME = 'smart-alarm-v1';
const ALARM_DB_NAME = 'smartAlarmsDB';

// Install Service Worker
self.addEventListener('install', (event) => {
     console.log('Service Worker: Installing...');
     self.skipWaiting(); // Activate immediately
});

// Activate Service Worker
self.addEventListener('activate', (event) => {
     console.log('Service Worker: Activated');
     event.waitUntil(self.clients.claim()); // Take control immediately
     startAlarmChecker();
});

// Start checking alarms in background
function startAlarmChecker() {
     console.log('Service Worker: Starting background alarm checker');

     // Check alarms immediately
     checkAlarms();

     // Then check every 30 seconds
     setInterval(() => {
          checkAlarms();
     }, 30000); // Check every 30 seconds
}

// Check for alarms that should ring
async function checkAlarms() {
     try {
          const alarms = await getAlarmsFromDB();
          const now = Date.now();

          console.log(`Service Worker: Checking ${alarms.length} alarms`);

          alarms.forEach(alarm => {
               // Check if alarm should ring now (within 10 minute window)
               if (alarm.isActive && now >= alarm.scheduledTime && now <= alarm.scheduledTime + 600000) {
                    console.log('Service Worker: Triggering alarm:', alarm.label);
                    triggerBackgroundAlarm(alarm);
               }
          });
     } catch (error) {
          console.log('Service Worker: Error checking alarms:', error);
     }
}

// Get alarms from IndexedDB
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
               const request = store.getAll();

               request.onsuccess = () => resolve(request.result || []);
               request.onerror = () => resolve([]);
          };

          request.onerror = () => resolve([]);
     });
}

// Trigger alarm in background
function triggerBackgroundAlarm(alarm) {
     console.log('Service Worker: Showing notification for:', alarm.label);

     // Show persistent notification
     self.registration.showNotification(`🚨 ${alarm.label}`, {
          body: 'Click to solve the question and stop the alarm!',
          icon: '/favicon.ico',
          badge: '/favicon.ico',
          tag: `alarm-${alarm.id}`,
          requireInteraction: true,
          silent: false,
          vibrate: [200, 100, 200, 100, 200],
          actions: [
               { action: 'solve', title: '🔔 Solve Question' },
               { action: 'snooze', title: '⏰ Snooze 5 min' }
          ],
          data: {
               alarmId: alarm.id,
               alarmData: alarm
          }
     });

     // Mark alarm as triggered
     deactivateAlarmInDB(alarm.id);
}

// Deactivate alarm after triggering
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
     console.log('Service Worker: Notification clicked', event.action);
     event.notification.close();

     const alarmData = event.notification.data.alarmData;

     if (event.action === 'snooze') {
          // Snooze for 5 minutes
          event.waitUntil(snoozeAlarm(alarmData));
     } else {
          // Open the app to solve question
          event.waitUntil(
               self.clients.matchAll().then(clients => {
                    // Focus existing tab or open new one
                    if (clients.length > 0) {
                         const client = clients[0];
                         client.focus();
                         client.postMessage({
                              type: 'ALARM_TRIGGERED_BACKGROUND',
                              alarm: alarmData
                         });
                    } else {
                         // Open new tab with alarm data
                         self.clients.openWindow('/?alarm=' + alarmData.id);
                    }
               })
          );
     }
});

// Snooze alarm for 5 minutes
async function snoozeAlarm(alarm) {
     const snoozedAlarm = {
          ...alarm,
          scheduledTime: Date.now() + 300000, // 5 minutes from now
          isActive: true
     };

     const request = indexedDB.open(ALARM_DB_NAME, 1);
     request.onsuccess = (event) => {
          const db = event.target.result;
          if (db.objectStoreNames.contains('alarms')) {
               const transaction = db.transaction(['alarms'], 'readwrite');
               const store = transaction.objectStore('alarms');
               store.put(snoozedAlarm);
          }
     };

     // Show snooze confirmation
     self.registration.showNotification(`⏰ ${alarm.label} Snoozed`, {
          body: 'Alarm will ring again in 5 minutes',
          icon: '/favicon.ico',
          tag: 'snooze'
     });
}

// Handle messages from main app
self.addEventListener('message', (event) => {
     console.log('Service Worker: Received message', event.data);

     if (event.data.type === 'NEW_ALARM') {
          console.log('Service Worker: New alarm registered');
     }

     if (event.data.type === 'CHECK_ALARMS_NOW') {
          // Force immediate alarm check
          checkAlarms();
     }
});

// Handle push events (for future push notification support)
self.addEventListener('push', (event) => {
     console.log('Service Worker: Push event received');
});