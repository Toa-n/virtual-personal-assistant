// Connection Manager Module
export class ConnectionManager {
  constructor(messageDisplay, uiStateManager) {
    this.messageDisplay = messageDisplay;
    this.uiStateManager = uiStateManager;
    
    this.currentModel = 'gemma3:27b';
    this.lastConnectionStatus = null;
  }

  async loadModels() {
    console.log("[MODELS] Attempting to load model map...");
    return window.chatAPI.getModelMap().then((map) => {
      console.log("[MODELS] Got model map from backend:", map);
      
      const modelSelect = document.getElementById('model-select');
      const currentModelSpan = document.getElementById('current-model');
      
      if (modelSelect) {
        modelSelect.innerHTML = '';
      }
      
      const modelCount = Object.keys(map).length;
      if (modelCount === 0) {
        console.warn("[MODELS] No models available from backend");
        return;
      }
      
      for (const [key, modelName] of Object.entries(map)) {
        const option = document.createElement('option');
        option.value = modelName;
        option.textContent = modelName;
        if (modelSelect) {
          modelSelect.appendChild(option);
        }
      }
    
      if (modelSelect) {
        this.currentModel = modelSelect.value;
        if (currentModelSpan) {
          currentModelSpan.textContent = `Model: ${this.currentModel}`;
        }
        window.chatAPI.setModel(this.currentModel);
      }
      
      console.log(`[MODELS] Successfully loaded ${modelCount} models`);
    }).catch((error) => {
      console.error("[MODELS] Failed to load models:", error);
      throw error;
    });
  }

  updateConnectionStatus(connected) {
    const connectionStatus = document.getElementById('connection-status');
    const statusDot = document.getElementById('status-dot');
    if (!connectionStatus || !statusDot) return;
    
    const wasConnected = this.uiStateManager.isConnected;
    this.uiStateManager.setConnectedState(connected);
    
    connectionStatus.textContent = connected ? 'Connected' : 'Offline';
    statusDot.classList.toggle('offline', !connected);
    
    if (connected && !wasConnected) {
      console.log('[CONNECTION] Connection established - refreshing model list');
      
      this.loadModels().then(() => {
        console.log('[CONNECTION] Model list refreshed successfully');
        
        if (this.uiStateManager.isUILoading) {
          this.uiStateManager.setUILoadingState(false);
        }
      }).catch((error) => {
        console.error('[CONNECTION] Failed to refresh models after connection:', error);
        
        if (this.uiStateManager.isUILoading) {
          this.uiStateManager.setUILoadingState(false);
        }
      });
    }
  }

  async checkConnectionStatus() {
    if (window.chatAPI && !this.uiStateManager.isConnected) {
      try {
        const connected = await window.chatAPI.checkConnection();
        this.updateConnectionStatus(connected);
      } catch {
        this.updateConnectionStatus(false);
      }
    }
  }

  setupConnectionStatusListener() {
    if (window.chatAPI) {
      window.chatAPI.onConnectionStatus((connected) => {
        console.log("✅ [RENDERER] Received connection-status:", connected);
        this.updateConnectionStatus(connected);
        if (this.lastConnectionStatus === null || this.lastConnectionStatus !== connected) {
          const msg = connected
            ? 'Connected to backend'
            : 'Disconnected from backend';
          this.messageDisplay.addMessage(msg, false, 'System');
        }
        this.lastConnectionStatus = connected;
      });
    }
  }

  setupModelListener() {
    if (window.chatAPI) {
      window.chatAPI.onCurrentModel((modelName) => {
        const currentModelSpan = document.getElementById('current-model');
        if (currentModelSpan) {
          currentModelSpan.textContent = `Model: ${modelName}`;
        }
        this.currentModel = modelName;
      });
    }
  }

  setupModelSelectListener() {
    const modelSelect = document.getElementById('model-select');
    const currentModelSpan = document.getElementById('current-model');
    const refreshButton = document.getElementById('refresh-models');
    
    if (modelSelect) {
      modelSelect.addEventListener('change', () => {
        this.currentModel = modelSelect.value;
        if (currentModelSpan) currentModelSpan.textContent = `Model: ${this.currentModel}`;
        window.chatAPI.setModel(this.currentModel);
      });
    }
    
    if (refreshButton) {
      refreshButton.addEventListener('click', async () => {
        console.log("Refreshing model list...");
        refreshButton.disabled = true;
        refreshButton.textContent = '⟲';
        try {
          await this.loadModels();
          console.log("Model list refreshed successfully");
        } catch (error) {
          console.error("Failed to refresh models:", error);
        } finally {
          refreshButton.disabled = false;
          refreshButton.textContent = '↻';
        }
      });
    }
  }

  getCurrentModel() {
    return this.currentModel;
  }

  setCurrentModel(model) {
    this.currentModel = model;
  }
}