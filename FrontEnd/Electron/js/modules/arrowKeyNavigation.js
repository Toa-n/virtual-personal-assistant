class ArrowKeyNavigation {
  constructor() {
    this.sentences = [];
    this.currentIndex = -1;
    this.inputElement = null;
    this.originalValue = '';
    this.initialized = false;
  }

  init() {
    this.inputElement = document.getElementById('user-input');
    
    if (!this.inputElement) {
      console.warn('[ArrowKeyNavigation] Input element not found');
      return;
    }

    this.setupEventListeners();
    this.initialized = true;
  }

  setupEventListeners() {
    this.inputElement.addEventListener('keydown', (e) => {
      // Only handle arrow keys when sentences are available
      if (this.sentences.length === 0) return;

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.navigateUp();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.navigateDown();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.resetToOriginal();
      } else if (e.key === 'Enter' && !e.shiftKey) {
        this.currentIndex = -1;
        this.originalValue = '';
      } else {
        // Reset navigation when user types
        if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift', 'Ctrl', 'Alt', 'Meta'].includes(e.key)) {
          this.currentIndex = -1;
          this.originalValue = '';
        }
      }
    });

    // Reset navigation when input loses focus
    this.inputElement.addEventListener('blur', () => {
      this.currentIndex = -1;
      this.originalValue = '';
    });

    // Store original value when starting navigation
    this.inputElement.addEventListener('focus', () => {
      this.originalValue = this.inputElement.value;
    });
  }

  navigateUp() {
    if (this.sentences.length === 0) return;

    // Store original value when starting navigation
    if (this.currentIndex === -1 && this.originalValue === '') {
      this.originalValue = this.inputElement.value;
    }

    // Move to previous sentence (or wrap to last)
    if (this.currentIndex <= 0) {
      this.currentIndex = this.sentences.length - 1;
    } else {
      this.currentIndex--;
    }

    this.updateInput();
  }

  navigateDown() {
    if (this.sentences.length === 0) return;

    // Store original value when starting navigation
    if (this.currentIndex === -1 && this.originalValue === '') {
      this.originalValue = this.inputElement.value;
    }

    // Move to next sentence (or wrap to first)
    if (this.currentIndex >= this.sentences.length - 1) {
      this.currentIndex = 0;
    } else {
      this.currentIndex++;
    }

    this.updateInput();
  }

  updateInput() {
    if (this.currentIndex >= 0 && this.currentIndex < this.sentences.length) {
      this.inputElement.value = this.sentences[this.currentIndex];
      
      // Trigger auto-resize if available
      if (window.Utilities && typeof window.Utilities.autoResizeTextarea === 'function') {
        window.Utilities.autoResizeTextarea();
      }
      
      // Dispatch input event to notify other listeners
      const inputEvent = new Event('input', { bubbles: true });
      this.inputElement.dispatchEvent(inputEvent);
    }
  }

  resetToOriginal() {
    this.inputElement.value = this.originalValue;
    this.currentIndex = -1;
    
    // Trigger auto-resize if available
    if (window.Utilities && typeof window.Utilities.autoResizeTextarea === 'function') {
      window.Utilities.autoResizeTextarea();
    }
    
    // Dispatch input event
    const inputEvent = new Event('input', { bubbles: true });
    this.inputElement.dispatchEvent(inputEvent);
  }

  setPredefinedSentences(sentences) {
    if (!Array.isArray(sentences)) {
      console.warn('[ArrowKeyNavigation] Expected array of strings, got:', typeof sentences);
      return;
    }

    this.sentences = sentences.filter(s => typeof s === 'string' && s.trim().length > 0);
    this.currentIndex = -1;
    this.originalValue = '';
  }

  addSentence(sentence) {
    if (typeof sentence === 'string' && sentence.trim().length > 0) {
      this.sentences.push(sentence.trim());
    }
  }

  removeSentence(sentence) {
    const index = this.sentences.indexOf(sentence);
    if (index > -1) {
      this.sentences.splice(index, 1);
      // Reset navigation if we removed the current sentence
      if (this.currentIndex >= this.sentences.length) {
        this.currentIndex = -1;
      }
    }
  }

  clearSentences() {
    this.sentences = [];
    this.currentIndex = -1;
    this.originalValue = '';
  }

  getSentences() {
    return [...this.sentences];
  }

  getCurrentIndex() {
    return this.currentIndex;
  }

  getCurrentSentence() {
    if (this.currentIndex >= 0 && this.currentIndex < this.sentences.length) {
      return this.sentences[this.currentIndex];
    }
    return null;
  }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ArrowKeyNavigation;
} else {
  window.ArrowKeyNavigation = ArrowKeyNavigation;
}