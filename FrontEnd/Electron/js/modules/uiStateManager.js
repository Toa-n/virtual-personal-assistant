// UI State Management Module
export class UIStateManager {
  constructor() {
    this.isUILoading = true;
    this.isMessageProcessing = false;
    this.isConnected = false;
  }

  setUILoadingState(loading) {
    this.isUILoading = loading;
    const body = document.body;
    
    if (loading) {
      body.classList.add('ui-loading');
      console.log('[UI] Entering loading state - UI interactions disabled');
    } else {
      body.classList.remove('ui-loading');
      console.log('[UI] Exiting loading state - UI interactions enabled');
    }
    
    this.updateSendButtonState();
  }

  setMessageProcessingState(processing) {
    this.isMessageProcessing = processing;
    this.updateSendButtonState();
  }

  setConnectedState(connected) {
    this.isConnected = connected;
    this.updateSendButtonState();
  }

  isUIDisabled() {
    return this.isUILoading || this.isMessageProcessing || !this.isConnected;
  }

  updateSendButtonState() {
    const sendButton = document.getElementById('send-button');
    const userInput = document.getElementById('user-input');
    
    const shouldDisable = this.isUIDisabled();
    
    if (sendButton) {
      sendButton.disabled = shouldDisable;
      sendButton.style.opacity = shouldDisable ? '0.5' : '1';
      sendButton.style.cursor = shouldDisable ? 'not-allowed' : 'pointer';
    }
    
    if (userInput) {
      userInput.disabled = shouldDisable;
      userInput.style.opacity = shouldDisable ? '0.7' : '1';
      userInput.placeholder = shouldDisable ? 
        (this.isUILoading ? 'Connecting...' : (this.isMessageProcessing ? 'Processing...' : 'Not connected')) : 
        'Type a message...';
    }
  }

  hideWelcomeScreen() {
    const w = document.getElementById('welcome-screen');
    if (w && !w.classList.contains('hidden')) {
      w.classList.add('hidden');
      return true;
    }
    return false;
  }

  initWelcomeScreen(onSuggestionClick) {
    const w = document.getElementById('welcome-screen');
    if (!w) return;
    
    w.addEventListener('click', (e) => {
      const btn = e.target.closest('.suggestion');
      if (!btn) return;
      const query = btn.getAttribute('data-query');
      const input = document.getElementById('user-input');
      if (!input) return;
      input.value = query;
      
      if (onSuggestionClick) {
        onSuggestionClick(query);
      }
    });
  }
}