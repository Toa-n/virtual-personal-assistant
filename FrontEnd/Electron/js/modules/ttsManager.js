// Text-to-Speech Manager Module
export class TTSManager {
  constructor(messageDisplay, uiStateManager) {
    this.messageDisplay = messageDisplay;
    this.uiStateManager = uiStateManager;
    
    this.ttsEnabled = true;
    this.currentUtterance = null;
    this.speechSynthesis = window.speechSynthesis;
    this.typewriterInterval = null;
    this.voicesLoaded = false;
    this.preferredVoice = null;
  }

  async initializeVoices() {
    return new Promise((resolve) => {
      const loadVoices = () => {
        const voices = this.speechSynthesis.getVoices();
        // Find Jenny specifically
        const jennyVoice = voices.find(voice => 
          voice.name === "Microsoft Susan - English (United Kingdom)" ||
          voice.name === "Microsoft Jenny (Natural) - English (United States)");
        
        if (jennyVoice) {
          this.preferredVoice = jennyVoice;
          console.log("Jenny voice found:", jennyVoice.name); // Debug log
        } else {
          console.warn("Jenny voice not found. Available voices:", voices.map(v => v.name));
          this.preferredVoice = voices[0]; // Fallback to the first available voice
        }
        this.voicesLoaded = true;
        
        console.log('[TTS] Selected voice:', this.preferredVoice?.name, this.preferredVoice?.lang);
        
        const preloadUtterance = new SpeechSynthesisUtterance(' ');
        preloadUtterance.voice = this.preferredVoice;
        preloadUtterance.volume = 0;
        preloadUtterance.onend = () => {
          console.log('[TTS] Voice preloaded successfully');
          resolve(true);
        };
        preloadUtterance.onerror = () => {
          console.log('[TTS] Voice preload completed (with minor error, but voice ready)');
          resolve(true);
        };
        
        this.speechSynthesis.speak(preloadUtterance);
      };
      
      this.speechSynthesis.addEventListener('voiceschanged', loadVoices);
      loadVoices();
    });
  }

  speakTextWithTypewriter(text, toolsCalled = null) {
    if (!this.ttsEnabled || !text.trim()) {
      this._showTextImmediately(text, toolsCalled);
      this.uiStateManager.setMessageProcessingState(false);
      return;
    }
    
    if (this.currentUtterance) {
      this.speechSynthesis.cancel();
    }
    if (this.typewriterInterval) {
      clearTimeout(this.typewriterInterval);
    }
    
    const lastBotMessages = document.querySelectorAll('.bot-message');
    if (lastBotMessages.length === 0) return;
    
    const lastBotMessage = lastBotMessages[lastBotMessages.length - 1];
    const messageContent = lastBotMessage.querySelector('.message-content');
    if (!messageContent) return;
    
    messageContent.textContent = '';
    
    const ttsText = this.messageDisplay.stripMarkdownForTTS(text);
    const displayHtml = this.messageDisplay.renderMarkdown(text);
    
    const characters = text.split('');
    let currentCharIndex = 0;
    
    const ttsLanguage = 'en-US';
    
    this.currentUtterance = new SpeechSynthesisUtterance(ttsText);
    this.currentUtterance.rate = 0.9;
    this.currentUtterance.pitch = 1.0;
    this.currentUtterance.volume = 0.8;
    this.currentUtterance.lang = ttsLanguage;
    
    if (this.voicesLoaded && this.preferredVoice) {
      this.currentUtterance.voice = this.preferredVoice;
    } else {
      this._setFallbackVoice(ttsLanguage);
    }
    
    const baseCharsPerMinute = 1050;
    const msPerChar = (60 * 1000) / baseCharsPerMinute;
    
    const estimatedDuration = (ttsText.length / (this.currentUtterance.rate * 12)) * 1000;
    
    console.log('[TTS] Starting TTS with new lip sync system');
    if (window.chatAPI) {
      window.chatAPI.startTTSLipSync(ttsText, estimatedDuration).then((success) => {
        console.log('[TTS] Live2D lip sync started:', success);
      }).catch((error) => {
        console.error('[TTS] Failed to start Live2D lip sync:', error);
      });
    }

    const typeNextChar = () => {
      if (currentCharIndex < characters.length) {
        const currentText = characters.slice(0, currentCharIndex + 1).join('');
        const renderedText = this.messageDisplay.renderMarkdown(currentText);
        
        const wrapper = document.createElement('div');
        wrapper.innerHTML = renderedText;
        
        const walker = document.createTreeWalker(
          wrapper,
          NodeFilter.SHOW_TEXT,
          null,
          false
        );
        
        let lastTextNode = null;
        let node;
        while (node = walker.nextNode()) {
          if (node.textContent.trim()) {
            lastTextNode = node;
          }
        }
        
        if (lastTextNode) {
          const cursor = document.createElement('span');
          cursor.className = 'typing-cursor';
          cursor.textContent = '|';
          
          const range = document.createRange();
          range.setStartAfter(lastTextNode);
          range.insertNode(cursor);
        } else {
          const cursor = document.createElement('span');
          cursor.className = 'typing-cursor';
          cursor.textContent = '|';
          wrapper.appendChild(cursor);
        }
        
        messageContent.innerHTML = wrapper.innerHTML;
        currentCharIndex++;
        this.messageDisplay.scrollToBottom();
        
        const currentChar = characters[currentCharIndex - 1];
        const isPunctuation = ['.', '!', '?', ',', ';', ':'].includes(currentChar);
        const delay = isPunctuation ? msPerChar * 5 : msPerChar;
        
        this.typewriterInterval = setTimeout(typeNextChar, delay);
      } else {
        this.typewriterInterval = null;
        messageContent.innerHTML = displayHtml;
        this._addToolSummaryIfNeeded(lastBotMessage, toolsCalled);
      }
    };
    
    this.currentUtterance.onstart = () => {
      console.log('[TTS] Speech started, beginning typewriter animation');
      typeNextChar();
    };
    
    this.currentUtterance.onend = () => {
      this._handleTTSComplete(messageContent, displayHtml, lastBotMessage, toolsCalled);
    };
    
    this.currentUtterance.onerror = () => {
      this._handleTTSError(messageContent, displayHtml, lastBotMessage, toolsCalled);
    };
    
    this.speechSynthesis.speak(this.currentUtterance);
  }

  speakText(text) {
    this.speakTextWithTypewriter(text);
  }

  toggle() {
    this.ttsEnabled = !this.ttsEnabled;
    if (!this.ttsEnabled) {
      if (this.currentUtterance) {
        this.speechSynthesis.cancel();
        this.currentUtterance = null;
      }
      if (this.typewriterInterval) {
        clearTimeout(this.typewriterInterval);
        this.typewriterInterval = null;
      }
      
      if (window.chatAPI) {
        window.chatAPI.stopTTSLipSync().then((success) => {
          console.log('[TTS] Live2D lip sync stopped (TTS disabled):', success);
        }).catch((error) => {
          console.error('[TTS] Failed to stop Live2D lip sync (TTS disabled):', error);
        });
      }
    }
    
    const ttsButton = document.getElementById('tts-button');
    if (ttsButton) {
      ttsButton.classList.toggle('active', this.ttsEnabled);
      ttsButton.title = this.ttsEnabled ? 'Disable Voice' : 'Enable Voice';
    }
    
    return this.ttsEnabled;
  }

  _setFallbackVoice(ttsLanguage) {
    const voices = this.speechSynthesis.getVoices();
    if (voices.length > 0) {
      const languageVoice = voices.find(voice => 
        voice.lang.startsWith(ttsLanguage.split('-')[0]) && 
        (voice.name.toLowerCase().includes('female') || 
         voice.name.toLowerCase().includes('zira') ||
         voice.name.toLowerCase().includes('samantha'))
      );
      
      const fallbackLanguageVoice = voices.find(voice => 
        voice.lang.startsWith(ttsLanguage.split('-')[0])
      );
      
      const femaleVoice = voices.find(voice => 
        voice.name.toLowerCase().includes('female') || 
        voice.name.toLowerCase().includes('zira') ||
        voice.name.toLowerCase().includes('samantha')
      );
      
      this.currentUtterance.voice = languageVoice || fallbackLanguageVoice || femaleVoice || voices[0];
    }
  }

  _showTextImmediately(text, toolsCalled) {
    const lastBotMessages = document.querySelectorAll('.bot-message');
    if (lastBotMessages.length > 0) {
      const lastBotMessage = lastBotMessages[lastBotMessages.length - 1];
      const messageContent = lastBotMessage.querySelector('.message-content');
      
      if (messageContent) {
        messageContent.innerHTML = this.messageDisplay.renderMarkdown(text);
        this._addToolSummaryIfNeeded(lastBotMessage, toolsCalled);
      }
    }
  }

  _addToolSummaryIfNeeded(lastBotMessage, toolsCalled) {
    if (toolsCalled && toolsCalled.length > 0) {
      const existingToolSummary = lastBotMessage.querySelector('.tool-summary-container');
      if (existingToolSummary) {
        existingToolSummary.remove();
      }
      
      const toolSummaryUI = this.messageDisplay.createToolSummaryUI(toolsCalled);
      if (toolSummaryUI) {
        lastBotMessage.appendChild(toolSummaryUI);
      }
    }
  }

  _stopLipSync() {
    if (window.chatAPI) {
      window.chatAPI.stopTTSLipSync().then((success) => {
        console.log('[TTS] Live2D lip sync stopped:', success);
      }).catch((error) => {
        console.error('[TTS] Failed to stop Live2D lip sync:', error);
      });
    }
  }

  _handleTTSComplete(messageContent, displayHtml, lastBotMessage, toolsCalled) {
    this.currentUtterance = null;
    if (this.typewriterInterval) {
      clearTimeout(this.typewriterInterval);
      this.typewriterInterval = null;
    }
    messageContent.innerHTML = displayHtml;
    this._addToolSummaryIfNeeded(lastBotMessage, toolsCalled);
    this._stopLipSync();
    this.uiStateManager.setMessageProcessingState(false);
  }

  _handleTTSError(messageContent, displayHtml, lastBotMessage, toolsCalled) {
    this.currentUtterance = null;
    if (this.typewriterInterval) {
      clearTimeout(this.typewriterInterval);
      this.typewriterInterval = null;
    }
    messageContent.innerHTML = displayHtml;
    this._addToolSummaryIfNeeded(lastBotMessage, toolsCalled);
    this._stopLipSync();
    this.uiStateManager.setMessageProcessingState(false);
  }
}