// Voice Mode/ASR Manager Module
export class VoiceModeManager {
  constructor(messageDisplay, uiStateManager, ttsManager, connectionManager) {
    this.messageDisplay = messageDisplay;
    this.uiStateManager = uiStateManager;
    this.ttsManager = ttsManager;
    this.connectionManager = connectionManager;
    
    this.voiceModeEnabled = false;
    this.voiceWebSocket = null;
    this.mediaRecorder = null;
    this.audioStream = null;
    this.isRecording = false;
    this.recordingBuffer = [];
    this.audioContext = null;
    this.processor = null;
    this.currentVoiceLanguage = 'en-us';
  }

  async initializeVoiceMode() {
    try {
      this.audioStream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true
        } 
      });
      
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
      const source = this.audioContext.createMediaStreamSource(this.audioStream);
      
      this.voiceWebSocket = new WebSocket(`ws://localhost:8000/ws?language=${this.currentVoiceLanguage}`);
      
      this.voiceWebSocket.onopen = () => {
        console.log('Voice WebSocket connected');
        this.messageDisplay.addMessage('Voice mode connected - speak now!', false, 'System');
      };
      
      this.voiceWebSocket.onmessage = (event) => {
        try {
          const result = JSON.parse(event.data);
          if (result.text && result.text.trim()) {
            console.log('ASR Result:', result.text);
            this.handleVoiceInput(result.text);
          }
        } catch (error) {
          console.log('Partial ASR result:', event.data);
        }
      };
      
      this.voiceWebSocket.onerror = (error) => {
        console.error('Voice WebSocket error:', error);
        this.messageDisplay.addMessage('Voice connection error', false, 'System');
      };
      
      this.voiceWebSocket.onclose = () => {
        console.log('Voice WebSocket closed');
        if (this.voiceModeEnabled) {
          this.messageDisplay.addMessage('Voice mode disconnected', false, 'System');
        }
      };
      
      this.startAudioRecording();
      
      return true;
    } catch (error) {
      console.error('Failed to initialize voice mode:', error);
      this.messageDisplay.addMessage('Microphone access denied or unavailable', false, 'System');
      return false;
    }
  }

  startAudioRecording() {
    if (!this.audioStream || !this.voiceWebSocket) return;
    
    this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);
    const source = this.audioContext.createMediaStreamSource(this.audioStream);
    
    this.processor.onaudioprocess = (event) => {
      if (this.voiceWebSocket && this.voiceWebSocket.readyState === WebSocket.OPEN) {
        const inputBuffer = event.inputBuffer.getChannelData(0);
        
        const int16Buffer = new Int16Array(inputBuffer.length);
        for (let i = 0; i < inputBuffer.length; i++) {
          int16Buffer[i] = Math.max(-32768, Math.min(32767, inputBuffer[i] * 32768));
        }
        
        this.voiceWebSocket.send(int16Buffer.buffer);
      }
    };
    
    source.connect(this.processor);
    this.processor.connect(this.audioContext.destination);
    this.isRecording = true;
  }

  stopAudioRecording() {
    if (this.processor) {
      this.processor.disconnect();
      this.processor = null;
    }
    
    if (this.audioStream) {
      this.audioStream.getTracks().forEach(track => track.stop());
      this.audioStream = null;
    }
    
    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
      this.audioContext = null;
    }
    
    this.isRecording = false;
  }

  async handleVoiceInput(transcribedText) {
    if (!transcribedText.trim()) return;
    
    console.log('Processing voice input:', transcribedText);
    
    this.messageDisplay.addMessage(transcribedText, true);
    
    const wasEnabled = this.voiceModeEnabled;
    if (wasEnabled) {
      this.toggle();
    }
    
    try {
      if (window.chatAPI && this.uiStateManager.isConnected) {
        const currentModel = this.connectionManager.getCurrentModel();
        this.messageDisplay.addMessage('', false, currentModel, true);
        const response = await window.chatAPI.sendMessage(transcribedText, currentModel);
        this.messageDisplay.updateLastBotMessage(response.text, response.tools_called);
        
        // Set Live2D gesture if available
        if (response.gesture) {
          await window.chatAPI.setLive2DGesture(response.gesture);
        }
        
        if (response.text && this.ttsManager.ttsEnabled) {
          this.ttsManager.speakTextWithTypewriter(response.text, response.tools_called);
        } else {
          this.uiStateManager.setMessageProcessingState(false);
        }
      } else {
        const currentModel = this.connectionManager.getCurrentModel();
        const fallbackResponse = this.messageDisplay.getFallbackResponse();
        this.messageDisplay.addMessage('', false, currentModel, true);
        setTimeout(() => {
          this.messageDisplay.updateLastBotMessage(fallbackResponse);
          this.ttsManager.speakText(fallbackResponse);
        }, 1000);
      }
    } catch (error) {
      console.error('Error processing voice input:', error);
      const errorMsg = "[Error occurred processing voice input]";
      this.messageDisplay.addMessage(errorMsg, false);
      this.ttsManager.speakText(errorMsg);
    }
  }

  async toggle() {
    const voiceModeButton = document.getElementById('voice-mode-button');
    
    if (!this.voiceModeEnabled) {
      const success = await this.initializeVoiceMode();
      if (success) {
        this.voiceModeEnabled = true;
        if (voiceModeButton) {
          voiceModeButton.classList.add('active', 'recording');
          voiceModeButton.title = 'Disable Voice Mode';
        }
      }
    } else {
      this.voiceModeEnabled = false;
      
      if (this.voiceWebSocket) {
        this.voiceWebSocket.close();
        this.voiceWebSocket = null;
      }
      
      this.stopAudioRecording();
      
      if (voiceModeButton) {
        voiceModeButton.classList.remove('active', 'recording');
        voiceModeButton.title = 'Enable Voice Mode';
      }
      
      this.messageDisplay.addMessage('Voice mode disabled', false, 'System');
    }
    
    return this.voiceModeEnabled;
  }

  changeVoiceLanguage(newLanguage) {
    this.currentVoiceLanguage = newLanguage;
    console.log('Voice language changed to:', newLanguage);
    
    if (this.voiceWebSocket && this.voiceWebSocket.readyState === WebSocket.OPEN) {
      this.voiceWebSocket.send(`LANG:${newLanguage}`);
    }
    
    const languageNames = {
      'en-us': 'English (US)',
      'de': 'German'
    };
    
    if (this.voiceModeEnabled) {
      this.messageDisplay.addMessage(`Voice language changed to ${languageNames[newLanguage] || newLanguage}`, false, 'System');
    }
  }
}