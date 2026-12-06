// Refactored Renderer - Main Application Controller
import { UIStateManager } from './modules/uiStateManager.js';
import { MessageDisplay } from './modules/messageDisplay.js';
import { TTSManager } from './modules/ttsManager.js';
import { VoiceModeManager } from './modules/voiceModeManager.js';
import { ConnectionManager } from './modules/connectionManager.js';
import { SettingsManager } from './modules/settingsManager.js';
import { Utilities } from './modules/utilities.js';

class RendererApp {
  constructor() {
    console.log("Is chatAPI available?", typeof window.chatAPI);
    if (typeof window !== 'undefined' && window.chatAPI?.test) {
      window.chatAPI.test();
    }

    this.setupElementReferences();
    this.initializeManagers();
    this.setupGlobalVariables();
    this.setupChatAPIHandlers();
    this.setupEventListeners();
  }

  setupElementReferences() {
    this.information = typeof document !== 'undefined' ? document.getElementById('info') : null;
    if (this.information) {
      this.information.innerText = `Running on Electron`;
    }
  }

  initializeManagers() {
    this.uiStateManager = new UIStateManager();
    this.messageDisplay = new MessageDisplay();
    this.ttsManager = new TTSManager(this.messageDisplay, this.uiStateManager);
    this.connectionManager = new ConnectionManager(this.messageDisplay, this.uiStateManager);
    this.voiceModeManager = new VoiceModeManager(this.messageDisplay, this.uiStateManager, this.ttsManager, this.connectionManager);
    this.settingsManager = new SettingsManager(this.messageDisplay);
  }

  setupGlobalVariables() {
    this.streamingText = '';
  }

  setupChatAPIHandlers() {
    if (window.chatAPI) {
      this.setupStreamHandlers();
      this.connectionManager.setupConnectionStatusListener();
      this.connectionManager.setupModelListener();
      Utilities.setupAvatarWindowClosedListener(this.messageDisplay);
      this.connectionManager.loadModels();
    }
  }

  setupStreamHandlers() {
    let streamingComplete = false;
    
    window.chatAPI.onStreamToken((chunk) => {
      this.streamingText += chunk;
      streamingComplete = false;
      this.messageDisplay.updateLastBotMessage(this.streamingText);
      this.messageDisplay.scrollToBottom();
    });
    
    window.chatAPI.onStreamComplete?.((finalText) => {
      if (finalText && !streamingComplete) {
        streamingComplete = true;
        this.ttsManager.speakText(finalText);
      } else {
        this.uiStateManager.setMessageProcessingState(false);
      }
    });
  }

  setupEventListeners() {
    this.setupSendButtonListener();
    this.setupInputListeners();
    this.setupTTSButtonListener();
    this.setupVoiceModeButtonListener();
    this.setupLanguageSelectListener();
    this.setupAvatarToggleListener();
    this.setupClearHistoryListener();
    this.connectionManager.setupModelSelectListener();
    this.settingsManager.initSettingsUI();
  }

  setupSendButtonListener() {
    const sendButton = document.getElementById('send-button');
    if (sendButton) {
      sendButton.addEventListener('click', () => this.sendMessage());
    }
  }

  setupInputListeners() {
    const userInput = document.getElementById('user-input');
    if (userInput) {
      userInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          this.sendMessage();
        }
      });
      Utilities.setupTextareaListeners();
    }
  }

  setupTTSButtonListener() {
    const ttsButton = document.getElementById('tts-button');
    if (ttsButton) {
      ttsButton.addEventListener('click', () => {
        const enabled = this.ttsManager.toggle();
        console.log('TTS toggled:', enabled ? 'enabled' : 'disabled');
      });
    }
  }

  setupVoiceModeButtonListener() {
    const voiceModeButton = document.getElementById('voice-mode-button');
    if (voiceModeButton) {
      let isToggling = false;
      
      voiceModeButton.addEventListener('click', async () => {
        if (isToggling) {
          console.log('Voice mode toggle already in progress');
          return;
        }
        
        isToggling = true;
        voiceModeButton.disabled = true;
        
        try {
          const enabled = await this.voiceModeManager.toggle();
          console.log('Voice mode toggled:', enabled ? 'enabled' : 'disabled');
        } catch (error) {
          console.error('Error toggling voice mode:', error);
          this.messageDisplay.addMessage('Error toggling voice mode. Please check microphone permissions.', false, 'System');
        } finally {
          isToggling = false;
          voiceModeButton.disabled = false;
        }
      });
    }
  }

  setupLanguageSelectListener() {
    const languageSelect = document.getElementById('language-select');
    if (languageSelect) {
      languageSelect.addEventListener('change', () => {
        const selectedLanguage = languageSelect.value;
        this.voiceModeManager.changeVoiceLanguage(selectedLanguage);
      });
    }
  }

  setupAvatarToggleListener() {
    const avatarToggle = document.getElementById('avatar-toggle');
    if (avatarToggle && window.chatAPI) {
      let isToggling = false;
      
      avatarToggle.addEventListener('click', async () => {
        if (isToggling) {
          console.log('Avatar toggle already in progress');
          return;
        }
        
        isToggling = true;
        avatarToggle.disabled = true;
        
        try {
          const isOpen = await window.chatAPI.toggleAvatar();
          
          if (isOpen !== false) {
            avatarToggle.classList.toggle('active', isOpen);
            console.log('Avatar toggled:', isOpen ? 'opened' : 'closed');
            
            const message = isOpen ? 'Live2D avatar opened' : 'Live2D avatar closed';
            this.messageDisplay.addMessage(message, false, 'System');
          } else {
            console.log('Avatar toggle was ignored (already in progress)');
          }
        } catch (error) {
          console.error('Error toggling avatar:', error);
          this.messageDisplay.addMessage('Error toggling Live2D avatar. Make sure all dependencies are installed.', false, 'System');
        } finally {
          isToggling = false;
          avatarToggle.disabled = false;
        }
      });
    }
  }

  setupClearHistoryListener() {
    const clearHistoryButton = document.getElementById('clear-history-button');
    if (clearHistoryButton) {
      clearHistoryButton.addEventListener('click', async () => {
        if (this.uiStateManager.isMessageProcessing) {
          window.Popup.showInAppConfirmation('Cannot clear history while a message is being generated. Please wait for the current response to complete.', false);
          return;
        }
        
        window.Popup.showInAppConfirmation(
          'Are you sure you want to clear the chat history? This action cannot be undone.',
          true,
          async () => {
            clearHistoryButton.disabled = true;
            try {
              await this.settingsManager.clearHistory();
            } finally {
              clearHistoryButton.disabled = false;
            }
          }
        );
      });
    }
  }

  async sendMessage() {
    const userInput = document.getElementById('user-input');
    if (!userInput) return;
    
    if (this.uiStateManager.isUIDisabled()) {
      console.log('[SEND] UI disabled, ignoring send request');
      return;
    }
    
    this.uiStateManager.hideWelcomeScreen();
    
    const text = userInput.value.trim();
    if (!text) return;

    this.uiStateManager.setMessageProcessingState(true);

    this.messageDisplay.addMessage(text, true);
    userInput.value = '';
    Utilities.autoResizeTextarea();
    this.streamingText = '';

    if (text.startsWith('/url ')) {
      await this.handleUrlCommand(text);
      return;
    }

    this.messageDisplay.addMessage('', false, this.connectionManager.getCurrentModel(), true);

    try {
      if (window.chatAPI && this.uiStateManager.isConnected) {
        const response = await window.chatAPI.sendMessage(text, this.connectionManager.getCurrentModel());
        this.messageDisplay.updateLastBotMessage(response.text, response.tools_called);
        
        // Send gesture to Live2D character if available
        if (response.gesture && window.chatAPI && window.chatAPI.setLive2DGesture) {
          window.chatAPI.setLive2DGesture(response.gesture);
        }
        
        if (response.text && this.ttsManager.ttsEnabled) {
          this.ttsManager.speakTextWithTypewriter(response.text, response.tools_called);
        } else {
          this.uiStateManager.setMessageProcessingState(false);
        }
      } else {
        const fallbackResponse = this.messageDisplay.getFallbackResponse();
        setTimeout(() => {
          this.messageDisplay.updateLastBotMessage(fallbackResponse);
          this.ttsManager.speakText(fallbackResponse);
        }, 1000);
      }
    } catch (error) {
      console.error('Send error:', error);
      const errorMsg = "[Error occurred]";
      this.messageDisplay.addMessage(errorMsg, false);
      this.ttsManager.speakText(errorMsg);
    }
  }

  async handleUrlCommand(text) {
    const url = text.substring(5).trim();
    
    if (!url) {
      const errorMsg = 'Please provide a URL after the /url command'
      this.messageDisplay.addMessage(errorMsg, false, 'System');
      this.ttsManager.speakText(errorMsg);
      return;
    }
    
    if (!Utilities.isValidUrl(url)) {
      const errorMsg = 'Please provide a valid URL (including http:// or https://)'
      this.messageDisplay.addMessage(errorMsg, false, 'System');
      this.ttsManager.speakText(errorMsg);
      return;
    }

    this.messageDisplay.addMessage('', false, 'System', true);
    try {
      const result = await Utilities.handleUrlCommand(url);
      this.messageDisplay.updateLastBotMessage(result);
      this.ttsManager.speakText(result);
    } catch (error) {
      const errorMsg = `Error processing URL command: ${error.message}`;
      this.messageDisplay.updateLastBotMessage(errorMsg);
      this.ttsManager.speakText(errorMsg);
    }
  }

  async checkConnectionStatus() {
    await this.connectionManager.checkConnectionStatus();
  }

  setPredefinedSentences(sentences) {
    if (this.arrowKeyNavigation) {
      this.arrowKeyNavigation.setPredefinedSentences(sentences);
    } else {
      console.warn('[RendererApp] Arrow key navigation not initialized yet');
    }
  }

  initWelcomeScreen() {
    this.uiStateManager.initWelcomeScreen((query) => {
      Utilities.autoResizeTextarea();
      this.uiStateManager.hideWelcomeScreen();
      const input = document.getElementById('user-input');
      if (input) input.focus();
      this.sendMessage();
    });
  }

  async initialize() {
    this.uiStateManager.setUILoadingState(true);
    
    this.initWelcomeScreen();
    this.settingsManager.initSettingsUI();
    Utilities.initializeLinkInterception();
    
    // Initialize arrow key navigation
    if (typeof window.ArrowKeyNavigation !== 'undefined') {
      this.arrowKeyNavigation = new window.ArrowKeyNavigation();
      this.arrowKeyNavigation.init();
    } else {
      console.error('[RendererApp] ArrowKeyNavigation class not found on window object');
    }
    
    await this.checkConnectionStatus();
    setInterval(() => this.checkConnectionStatus(), 5000);
    
    try {
      await this.ttsManager.initializeVoices();
      console.log('[TTS] Voice initialization complete - ready for instant speech');
    } catch (error) {
      console.error('[TTS] Voice initialization failed:', error);
    }
  }
}

// Initialize the application when DOM is loaded
window.addEventListener('DOMContentLoaded', async () => {
  const app = new RendererApp();
  await app.initialize();
  
  // Make app instance globally accessible for predefined sentences
  window.vpaApp = app;
  
  // Simple global function to set predefined sentences
  window.setPredefinedSentences = function(sentences) {
    if (app && app.setPredefinedSentences) {
      app.setPredefinedSentences(sentences);
    } else {
      console.warn('VPA app not ready yet');
    }
  };
  
  // Auto-load default sentences
  setTimeout(() => {
    setPredefinedSentences([
      "Hi, Im having a presentation at the informatikzentrum in aachen. What time is it right now?",
      "Can you check my schedule?",
      "How crowded is the gym right now?",
      "Please reschedule the gym session to the same time tomorrow",
      "Can you tell me how to get to my friends birthday from here?",
      "Whats on the mensa menu today?",
      "Summarize three scientific papers about MCP servers",
      "What is the jlowin/fastmcp repository about?",

    ]);
  }, 100);
});

// Export for testing
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    RendererApp,
    UIStateManager,
    MessageDisplay,
    TTSManager,
    VoiceModeManager,
    ConnectionManager,
    SettingsManager,
    Utilities
  };
}