import React, { useState, useEffect, useRef } from 'react';
import './App.css';

const App = () => {
  const [alarmTime, setAlarmTime] = useState('');
  const [alarmLabel, setAlarmLabel] = useState('');
  const [alarms, setAlarms] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [selectedOption, setSelectedOption] = useState('');
  const [timeLeft, setTimeLeft] = useState(600);
  const [isAlarmRinging, setIsAlarmRinging] = useState(false);
  const [activeAlarmId, setActiveAlarmId] = useState(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [serviceWorkerReady, setServiceWorkerReady] = useState(false);
  const audioRef = useRef(null);

  // Questions with multiple choices
  const questions = [
    {
      id: 1,
      question: "What is 15 + 27?",
      correctAnswer: "42",
      options: ["40", "42", "45", "38"],
      type: "math"
    },
    {
      id: 2,
      question: "What is the capital of France?",
      correctAnswer: "paris",
      options: ["london", "berlin", "paris", "madrid"],
      type: "geography"
    },
    {
      id: 3,
      question: "What color do you get when you mix red and blue?",
      correctAnswer: "purple",
      options: ["green", "orange", "purple", "yellow"],
      type: "general"
    },
    {
      id: 4,
      question: "Solve: 8 × 7 - 3",
      correctAnswer: "53",
      options: ["50", "53", "55", "59"],
      type: "math"
    },
    {
      id: 5,
      question: "How many sides does a hexagon have?",
      correctAnswer: "6",
      options: ["5", "6", "7", "8"],
      type: "math"
    }
  ];

  // Initialize Service Worker and Database
  useEffect(() => {
    initializeServiceWorker();
    initializeDatabase();
    loadAlarms();

    // Check URL for alarm parameters (if opened from notification)
    checkUrlForAlarm();
  });

  // Real-time clock
  useEffect(() => {
    const clockInterval = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => clearInterval(clockInterval);
  }, []);

  // Check alarms every second (for same-tab operation)
  useEffect(() => {
    const interval = setInterval(() => {
      checkAlarms();
    }, 1000);

    return () => clearInterval(interval);
  });

  // Countdown timer
  useEffect(() => {
    let timer;
    if (isAlarmRinging && timeLeft > 0) {
      timer = setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            stopAlarm();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }

    return () => clearInterval(timer);
  }, [isAlarmRinging, timeLeft]);

  const initializeServiceWorker = async () => {
    if ('serviceWorker' in navigator) {
      try {
        console.log('Initializing Service Worker...');

        // Request notification permission first
        if ('Notification' in window) {
          const permission = await Notification.requestPermission();
          console.log('Notification permission:', permission);
        }

        // Register service worker
        const registration = await navigator.serviceWorker.register('/sw.js');
        console.log('Service Worker registered successfully:', registration);

        // Wait for service worker to be ready
        if (registration.installing) {
          registration.installing.addEventListener('statechange', (event) => {
            if (event.target.state === 'activated') {
              setServiceWorkerReady(true);
              console.log('Service Worker is ready!');
            }
          });
        } else if (registration.active) {
          setServiceWorkerReady(true);
          console.log('Service Worker is already active!');
        }

        // Listen for messages from service worker
        navigator.serviceWorker.addEventListener('message', (event) => {
          if (event.data.type === 'ALARM_TRIGGERED_BACKGROUND') {
            console.log('Received alarm from service worker:', event.data.alarm);
            triggerAlarm(event.data.alarm);
          }
        });

      } catch (error) {
        console.error('Service Worker registration failed:', error);
      }
    } else {
      console.log('Service Workers are not supported in this browser');
    }
  };

  const initializeDatabase = () => {
    const request = indexedDB.open('smartAlarmsDB', 1);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('alarms')) {
        const store = db.createObjectStore('alarms', { keyPath: 'id' });
        store.createIndex('scheduledTime', 'scheduledTime', { unique: false });
        console.log('IndexedDB database created');
      }
    };

    request.onsuccess = () => {
      console.log('IndexedDB initialized successfully');
    };

    request.onerror = (error) => {
      console.error('IndexedDB initialization failed:', error);
    };
  };

  const checkUrlForAlarm = () => {
    const urlParams = new URLSearchParams(window.location.search);
    const alarmId = urlParams.get('alarm');
    if (alarmId) {
      console.log('App opened from notification with alarm:', alarmId);
      checkRecentAlarms();
    }
  };

  const checkRecentAlarms = async () => {
    const alarms = await getAlarmsFromDB();
    const now = Date.now();

    // Check for alarms that should have rung in the last 10 minutes
    alarms.forEach(alarm => {
      if (now >= alarm.scheduledTime && now <= alarm.scheduledTime + 600000) {
        console.log('Found recent alarm to trigger:', alarm.label);
        triggerAlarm(alarm);
      }
    });
  };

  const getAlarmsFromDB = () => {
    return new Promise((resolve) => {
      const request = indexedDB.open('smartAlarmsDB', 1);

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
  };

  const saveAlarmToDB = (alarm) => {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('smartAlarmsDB', 1);

      request.onsuccess = (event) => {
        const db = event.target.result;
        const transaction = db.transaction(['alarms'], 'readwrite');
        const store = transaction.objectStore('alarms');
        const putRequest = store.put(alarm);

        putRequest.onsuccess = () => resolve();
        putRequest.onerror = () => reject(putRequest.error);
      };

      request.onerror = () => reject(request.error);
    });
  };

  const deleteAlarmFromDB = (alarmId) => {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('smartAlarmsDB', 1);

      request.onsuccess = (event) => {
        const db = event.target.result;
        const transaction = db.transaction(['alarms'], 'readwrite');
        const store = transaction.objectStore('alarms');
        const deleteRequest = store.delete(alarmId);

        deleteRequest.onsuccess = () => resolve();
        deleteRequest.onerror = () => reject(deleteRequest.error);
      };

      request.onerror = () => reject(request.error);
    });
  };

  const loadAlarms = () => {
    getAlarmsFromDB().then(alarms => {
      setAlarms(alarms);
      console.log('Loaded alarms from database:', alarms.length);
    });
  };

  const checkAlarms = () => {
    const now = Date.now();
    const activeAlarms = alarms.filter(alarm => alarm.isActive);

    activeAlarms.forEach(alarm => {
      if (now >= alarm.scheduledTime) {
        console.log('Alarm triggered in main app:', alarm.label);
        triggerAlarm(alarm);

        // Deactivate this alarm
        setAlarms(prev => prev.map(a =>
          a.id === alarm.id ? { ...a, isActive: false } : a
        ));

        // Update in DB
        saveAlarmToDB({ ...alarm, isActive: false });
      }
    });
  };

  const setNewAlarm = async () => {
    if (!alarmTime) {
      alert('Please set a valid alarm time');
      return;
    }

    const now = new Date();
    const [hours, minutes] = alarmTime.split(':');
    const alarmDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);

    if (alarmDate < now) {
      alarmDate.setDate(alarmDate.getDate() + 1);
    }

    const newAlarm = {
      id: `alarm_${Date.now()}`,
      time: alarmTime,
      label: alarmLabel || `Alarm ${alarms.length + 1}`,
      scheduledTime: alarmDate.getTime(),
      isActive: true,
    };

    // Save to database (for background access)
    await saveAlarmToDB(newAlarm);
    setAlarms(prev => [...prev, newAlarm]);
    setAlarmTime('');
    setAlarmLabel('');

    console.log('Alarm saved to database:', newAlarm);

    // Notify service worker about new alarm
    if (serviceWorkerReady && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'NEW_ALARM',
        alarm: newAlarm
      });
    }

    alert(`✅ Alarm "${newAlarm.label}" set for ${alarmDate.toLocaleTimeString()}\n\n🔔 Will ring even if you close the tab!`);
  };

  const cancelAlarm = async (alarmId) => {
    await deleteAlarmFromDB(alarmId);
    setAlarms(prev => prev.filter(alarm => alarm.id !== alarmId));
    if (activeAlarmId === alarmId && isAlarmRinging) {
      stopAlarm();
    }
  };

  const toggleAlarm = async (alarmId) => {
    const updatedAlarms = alarms.map(alarm =>
      alarm.id === alarmId ? { ...alarm, isActive: !alarm.isActive } : alarm
    );

    setAlarms(updatedAlarms);

    const alarmToUpdate = updatedAlarms.find(a => a.id === alarmId);
    if (alarmToUpdate) {
      await saveAlarmToDB(alarmToUpdate);
    }
  };

  const triggerAlarm = (alarm) => {
    console.log('🚨 ALARM TRIGGERED!', alarm.label);

    setIsAlarmRinging(true);
    setTimeLeft(600);
    setActiveAlarmId(alarm.id);
    setSelectedOption('');

    const randomQuestion = questions[Math.floor(Math.random() * questions.length)];
    setCurrentQuestion(randomQuestion);

    // Play alarm sound
    playAlarmSound();

    // Visual alerts
    document.title = `🚨 ${alarm.label} - ALARM RINGING!`;
    window.focus();
  };

  const playAlarmSound = () => {
    if (audioRef.current) {
      audioRef.current.volume = 0.7;
      audioRef.current.loop = true;
      audioRef.current.play().catch(error => {
        console.log('Audio play failed:', error);
      });
    }
  };

  const stopAlarm = () => {
    console.log('Alarm stopped');
    setIsAlarmRinging(false);
    setCurrentQuestion(null);
    setSelectedOption('');
    setTimeLeft(600);
    setActiveAlarmId(null);
    document.title = 'Smart Alarm';

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const checkAnswer = () => {
    if (!currentQuestion || !selectedOption) return;

    if (selectedOption.toLowerCase() === currentQuestion.correctAnswer.toLowerCase()) {
      stopAlarm();
      alert('✅ Correct! Alarm turned off.');
    } else {
      alert('❌ Wrong answer! The alarm continues...');
      setSelectedOption('');
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const formatAlarmTime = (timeString) => {
    const [hours, minutes] = timeString.split(':');
    const date = new Date();
    date.setHours(parseInt(hours), parseInt(minutes));
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const getNextRingTime = (scheduledTime) => {
    const now = new Date();
    const alarmDate = new Date(scheduledTime);

    if (alarmDate < now) {
      alarmDate.setDate(alarmDate.getDate() + 1);
    }

    return alarmDate.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const activeAlarmsCount = alarms.filter(alarm => alarm.isActive).length;

  // Test function to verify service worker is working
  const testBackgroundAlarm = () => {
    const testAlarm = {
      id: `test_${Date.now()}`,
      time: '00:00',
      label: 'Background Test Alarm',
      scheduledTime: Date.now() + 10000, // 10 seconds
      isActive: true,
    };

    saveAlarmToDB(testAlarm).then(() => {
      setAlarms(prev => [...prev, testAlarm]);
      alert('🧪 Background test alarm set! Close the tab and wait 10 seconds - you should get a notification!');
    });
  };

  return (
    <div className="app">
      {/* Audio element for your custom alarm sound */}
      <audio
        ref={audioRef}
        src="/alarm-sound.mp3"
        preload="auto"
      />

      <div className="container">
        <div className="header">
          <div className="current-time">
            <div className="time-display-large">
              {currentTime.toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: true
              })}
            </div>
            <div className="date-display">
              {currentTime.toLocaleDateString([], {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric'
              })}
            </div>
          </div>
          <h1>⏰ Smart Alarm</h1>
          <p>Works even when tab is closed! 🔔</p>

          {/* Service Worker Status */}
          <div className={`service-worker-status ${serviceWorkerReady ? 'ready' : 'loading'}`}>
            {serviceWorkerReady ? '✅ Background alarms enabled' : '⏳ Loading background service...'}
          </div>

          {/* Test Background Alarm Button */}
          <button
            onClick={testBackgroundAlarm}
            className="test-background-btn"
          >
            🧪 Test Background Alarm (10s)
          </button>
        </div>

        {!isAlarmRinging ? (
          <div className="alarm-setter">
            {/* Set New Alarm Form */}
            <div className="set-alarm-form glass">
              <h3>➕ Set New Alarm</h3>
              <div className="form-group">
                <label>Alarm Time:</label>
                <input
                  type="time"
                  value={alarmTime}
                  onChange={(e) => setAlarmTime(e.target.value)}
                  className="time-input"
                />
              </div>

              <div className="form-group">
                <label>Alarm Label (optional):</label>
                <input
                  type="text"
                  value={alarmLabel}
                  onChange={(e) => setAlarmLabel(e.target.value)}
                  placeholder="Wake up, Study time, etc."
                  maxLength={20}
                  className="label-input"
                />
              </div>

              <button
                onClick={setNewAlarm}
                disabled={!alarmTime}
                className="set-alarm-btn primary"
              >
                💾 Save Alarm
              </button>
            </div>

            {/* Alarms List */}
            {alarms.length > 0 && (
              <div className="alarms-list">
                <div className="section-header">
                  <h3>📋 Your Alarms</h3>
                  <span className="badge">{activeAlarmsCount} active</span>
                </div>

                <div className="alarms-container">
                  {alarms.map(alarm => (
                    <div key={alarm.id} className={`alarm-item glass ${!alarm.isActive ? 'inactive' : ''}`}>
                      <div className="alarm-info">
                        <div className="alarm-time">{formatAlarmTime(alarm.time)}</div>
                        <div className="alarm-label">{alarm.label}</div>
                        <div className="alarm-meta">
                          <span className={`status ${alarm.isActive ? 'active' : 'inactive'}`}>
                            {alarm.isActive ? '🟢 Active' : '🔴 Inactive'}
                          </span>
                          <span className="next-ring">
                            Next: {getNextRingTime(alarm.scheduledTime)}
                          </span>
                        </div>
                      </div>

                      <div className="alarm-actions">
                        <button
                          onClick={() => toggleAlarm(alarm.id)}
                          className={`btn ${alarm.isActive ? 'warning' : 'success'}`}
                        >
                          {alarm.isActive ? '⏸️' : '▶️'}
                        </button>
                        <button
                          onClick={() => cancelAlarm(alarm.id)}
                          className="btn danger"
                          title="Delete alarm"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="alarms-summary">
                  <p>💡 Alarms work in background! Close tab - Service Worker will show notifications!</p>
                </div>
              </div>
            )}

            {/* Empty State */}
            {alarms.length === 0 && (
              <div className="empty-state glass">
                <div className="empty-icon">⏰</div>
                <h3>No Alarms Set</h3>
                <p>Set your first alarm above to get started!</p>
                <div className="features">
                  <div className="feature">🔔 Service Worker background alarms</div>
                  <div className="feature">📱 Notifications when tab closed</div>
                  <div className="feature">🎯 Multiple choice questions</div>
                  <div className="feature">⏰ Real-time clock</div>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* 🚨 ALARM RINGING INTERFACE */
          <div className="alarm-ringing">
            <div className="alarm-header danger">
              <div className="ringing-indicator">🔔 ALARM RINGING!</div>
              <div className="active-alarm-label">
                {alarms.find(a => a.id === activeAlarmId)?.label}
              </div>
              <div className="timer">
                Auto-stop in: <span className="time-display">{formatTime(timeLeft)}</span>
              </div>
            </div>

            <div className="question-section">
              <h3>Solve this question to stop the alarm:</h3>
              <div className="question">
                {currentQuestion?.question}
              </div>

              <div className="options-container">
                {currentQuestion?.options.map((option, index) => (
                  <button
                    key={index}
                    onClick={() => setSelectedOption(option)}
                    className={`option-btn ${selectedOption === option ? 'selected' : ''}`}
                  >
                    {option}
                  </button>
                ))}
              </div>

              <div className="answer-actions">
                <button
                  onClick={checkAnswer}
                  disabled={!selectedOption}
                  className="submit-btn success"
                >
                  ✅ Submit Answer
                </button>
              </div>
            </div>

            <div className="alarm-note">
              <p>📝 You must answer correctly to stop the alarm!</p>
              <p>⏰ Alarm will auto-stop in {formatTime(timeLeft)}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default App;