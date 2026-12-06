// index.js
const { fetch } = require('undici');
const path = require('path');

// backEnd configuration
const BACKEND_CONFIG = {
  url: 'http://localhost:8000/',
  apiKey: process.env.API_KEY || '',
  connected: false,
};

let currentModel = null;
let modelSwitchPending = false;
let dynamicModels = [];
const fallbackModels = {
  '1': 'gemma3:27b',
  '2': 'llama4:scout',
  '3': 'qwen3:30b-a3b',
  '4': 'deepseek-r1:32b',
};

// function needed to implement unit test
async function checkBackendConnection() {
  try {
    const response = await fetch(`${BACKEND_CONFIG.url}api/health`);
    const data = await response.json();
    return data.status === 'healthy';
  } catch (err) {
    console.error("Backend connection error:", err);
    return false;
  }
}

async function fetchAvailableModels() {
  try {
    const response = await fetch(`${BACKEND_CONFIG.url}api/listmodels`);
    if (response.ok) {
      const models = await response.json();
      dynamicModels = models;
      console.log("Fetched models from API:", models);
      return models;
    } else {
      console.warn("Failed to fetch models from API, using fallback models");
      return Object.values(fallbackModels);
    }
  } catch (err) {
    console.error("Error fetching models:", err);
    return Object.values(fallbackModels);
  }
}

// function needed to implement unit test
async function sendMessageToBackend(message, model, event) {
  console.log("[MAIN] Preparing to query backend with:", message);
  console.log("[MAIN] Current model:", model);

  const modelName = model;

  try {
    const response = await fetch(`${BACKEND_CONFIG.url}api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelName,
        prompt: message,
        stream: false,
        think: false,
      }),
    });

    const data = await response.json();
    console.log("[MAIN] Non-stream response from backend:", data);

    if (data.response) {
      event.sender.send('stream-token', data.response);
    }

    return {
      text: data.response || '',
      model: modelName,
      tools_called: data.tools_called || null,
      gesture: data.gesture || null,
    };
  } catch (err) {
    console.error("Backend error in sendMessageToBackend:", err);
    throw err;
  }
}

// initialize Electron app, not needed for unit test
function initializeElectronApp() {
  const { app, BrowserWindow, ipcMain } = require('electron/main');
  const { spawn } = require('child_process');

  let mainWindow;
  let live2dWindow = null;
  let viteProcess = null;
  let isCreatingWindow = false;

  const createWindow = () => {
    mainWindow = new BrowserWindow({
      width: 800,
      height: 700,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        nodeIntegration: false,
        contextIsolation: true,
      },
    });

    mainWindow.loadFile('./index.html');

    mainWindow.webContents.on('did-finish-load', async () => {
      console.log("[MAIN] Sent initial model and connection status to frontend");
      const models = await fetchAvailableModels();
      const initialModel = currentModel || models[0] || 'gemma3:27b';
      mainWindow.webContents.send('current-model', initialModel);
      mainWindow.webContents.send('connection-status', BACKEND_CONFIG.connected);
    });

    // Close Live2D window when main window closes
    mainWindow.on('closed', () => {
      console.log("[MAIN] Main window closed, closing Live2D window");
      closeLive2DWindow();
      mainWindow = null;
    });
  };

  const startViteServer = () => {
    return new Promise((resolve, reject) => {
      if (viteProcess) {
        resolve(true);
        return;
      }

      console.log("[MAIN] Starting Vite server for Live2D...");
      // viteProcess = spawn('npx.cmd', ['vite', '--port', '5001'], {
      //   cwd: path.join(__dirname, '..'),
      //   stdio: 'pipe'
      // });
      const isWindows = process.platform === 'win32';
      
      if (isWindows) {
        viteProcess = spawn('cmd', ['/c', 'npx', 'vite', '--port', '5001'], {
          cwd: path.join(__dirname, '..'),
          stdio: 'pipe'
        });
      } else {
        viteProcess = spawn('npx', ['vite', '--port', '5001'], {
          cwd: path.join(__dirname, '..'),
          stdio: 'pipe'
        });
      }

      viteProcess.stdout.on('data', (data) => {
        const output = data.toString();
        console.log(`[VITE] ${output}`);
        if (output.includes('Local:') && output.includes('5001')) {
          resolve(true);
        }
      });

      viteProcess.stderr.on('data', (data) => {
        console.error(`[VITE ERROR] ${data}`);
      });

      viteProcess.on('close', (code) => {
        console.log(`[VITE] Process exited with code ${code}`);
        viteProcess = null;
      });

      // Timeout after 15 seconds
      setTimeout(() => {
        if (viteProcess) {
          console.log("[MAIN] Vite server started (timeout reached)");
          resolve(true);
        }
      }, 15000);
    });
  };

  const createLive2DWindow = async () => {
    if (live2dWindow) {
      live2dWindow.focus();
      return true;
    }

    if (isCreatingWindow) {
      console.log("[MAIN] Live2D window creation already in progress");
      return false;
    }

    isCreatingWindow = true;

    try {
      const isDev = !app.isPackaged;

      if (isDev) {
        await startViteServer();
        // Give server a moment to fully initialize
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
      
      live2dWindow = new BrowserWindow({
        width: 400,
        height: 600,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: true,
        webPreferences: {
          nodeIntegration: true,
          contextIsolation: false,
          webSecurity: false
        }
      });

      if (isDev) {
        live2dWindow.loadURL('http://localhost:5001/live2d.html');
      } else {
        live2dWindow.loadFile(path.join(__dirname, '..', 'Live2D', 'dist', 'live2d.html'));
      }

      live2dWindow.on('closed', () => {
        live2dWindow = null;
        isCreatingWindow = false;
        // Notify frontend that window was closed
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('avatar-window-closed');
        }
      });

      console.log("[MAIN] Live2D window created");
      isCreatingWindow = false;
      return true;
    } catch (error) {
      console.error("[MAIN] Error creating Live2D window:", error);
      isCreatingWindow = false;
      return false;
    }
  };

  const closeLive2DWindow = () => {
    if (live2dWindow) {
      live2dWindow.close();
      live2dWindow = null;
    }
    if (viteProcess) {
      viteProcess.kill();
      viteProcess = null;
    }
    isCreatingWindow = false;
    // Notify frontend that window was closed
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('avatar-window-closed');
    }
  };

  app.whenReady().then(async () => {
    ipcMain.handle('check-connection', async () => {
      const connected = await checkBackendConnection();
      BACKEND_CONFIG.connected = connected;
      mainWindow.webContents.send('connection-status', connected);
      console.log("Sent connection status to frontend:", connected);
      return connected;
    });

    ipcMain.handle('send-message', async (event, { message, model }) => {
      console.log("[MAIN] Received message from frontend:", message);
      modelSwitchPending = false;
      try {
        return await sendMessageToBackend(message, model, event);
      } catch (err) {
        console.error("[MAIN] Error talking to backend:", err);
        const models = await fetchAvailableModels();
        const fallbackModel = models[0] || 'gemma3:27b';
        return { text: "Backend error", model: fallbackModel };
      }
    });

    ipcMain.handle('get-model-map', async () => {
      const models = await fetchAvailableModels();
      const modelMap = {};
      models.forEach((model, index) => {
        modelMap[(index + 1).toString()] = model;
      });
      return modelMap;
    });

    ipcMain.handle('set-model', async (event, modelName) => {
      const models = await fetchAvailableModels();
      if (models.includes(modelName)) {
        currentModel = modelName;
        console.log("Model set to:", modelName);
      } else {
        console.warn("Unknown model name received:", modelName);
      }
      return true;
    });

    ipcMain.handle('toggle-avatar', async () => {
      if (live2dWindow) {
        closeLive2DWindow();
        return false;
      } else {
        const success = await createLive2DWindow();
        return success;
      }
    });


    ipcMain.handle('start-tts-lip-sync', async (event, text, duration) => {
      console.log('[MAIN PROCESS] Starting TTS lip sync:', text, 'duration:', duration);
      if (live2dWindow && !live2dWindow.isDestroyed()) {
        live2dWindow.webContents.send('start-tts-lip-sync', text, duration);
        console.log('[MAIN PROCESS] Sent TTS lip sync start to Live2D window');
        return true;
      } else {
        console.warn('[MAIN PROCESS] Live2D window not available for TTS lip sync');
        return false;
      }
    });

    ipcMain.handle('stop-tts-lip-sync', async (event) => {
      console.log('[MAIN PROCESS] Stopping TTS lip sync');
      if (live2dWindow && !live2dWindow.isDestroyed()) {
        live2dWindow.webContents.send('stop-tts-lip-sync');
        console.log('[MAIN PROCESS] Sent TTS lip sync stop to Live2D window');
        return true;
      } else {
        console.warn('[MAIN PROCESS] Live2D window not available for TTS lip sync stop');
        return false;
      }
    });

    ipcMain.handle('set-live2d-gesture', async (event, gesture) => {
      console.log('[MAIN PROCESS] Setting Live2D gesture:', gesture);
      if (live2dWindow && !live2dWindow.isDestroyed()) {
        live2dWindow.webContents.send('set-gesture', gesture);
        console.log('[MAIN PROCESS] Sent gesture to Live2D window:', gesture);
        return true;
      } else {
        console.warn('[MAIN PROCESS] Live2D window not available for gesture');
        return false;
      }
    });

    // Handle opening links in popup windows
    ipcMain.handle('open-link-popup', async (event, url) => {
      console.log('[MAIN PROCESS] Opening link in popup:', url);
      
      try {
        // Create a new popup window for the link
        const popupWindow = new BrowserWindow({
          width: 1000,
          height: 700,
          frame: true,
          resizable: true,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            webSecurity: true
          },
          parent: mainWindow, // Set main window as parent
          modal: false
        });

        // Load the URL
        popupWindow.loadURL(url);
        
        // Handle popup window events
        popupWindow.on('closed', () => {
          console.log('[MAIN PROCESS] Popup window closed');
        });

        // Optional: Focus the popup window
        popupWindow.focus();
        
        return true;
      } catch (error) {
        console.error('[MAIN PROCESS] Error opening popup window:', error);
        return false;
      }
    });



    createWindow();
    BACKEND_CONFIG.connected = await checkBackendConnection();
  });

  app.on('window-all-closed', () => {
    closeLive2DWindow();
    app.quit();
  });

  app.on('before-quit', () => {
    closeLive2DWindow();
  });
}

// not needed for unit test, but required for Electron app
if (process.env.NODE_ENV !== 'test') {
  initializeElectronApp();
}


// export functions and constants for unit testing
module.exports = {
  checkBackendConnection,
  sendMessageToBackend,
  fetchAvailableModels,
  BACKEND_CONFIG,
};
