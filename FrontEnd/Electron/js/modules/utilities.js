// Utilities Module
export class Utilities {
  static autoResizeTextarea() {
    const userInput = document.getElementById('user-input');
    if (!userInput) return;
    userInput.style.height = 'auto';
    userInput.style.height = Math.min(userInput.scrollHeight, 120) + 'px';
  }

  static isValidUrl(string) {
    try {
      new URL(string);
      return true;
    } catch (_) {
      return false;
    }
  }

  static async handleUrlCommand(url) {
    try {
      const response = await fetch('http://localhost:8000/api/llmurl', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: url })
      });

      if (response.ok) {
        const result = await response.json();
        return `URL updated successfully to: ${url}`;
      } else {
        const errorData = await response.json();
        return `Failed to update URL: ${errorData.message || 'Unknown error'}`;
      }
    } catch (error) {
      console.error('URL command error:', error);
      return `Error updating URL: ${error.message}`;
    }
  }

  static initializeLinkInterception() {
    document.addEventListener('click', (event) => {
      const target = event.target.closest('a');
      
      if (target && target.href) {
        if (target.href.startsWith('http://') || target.href.startsWith('https://')) {
          event.preventDefault();
          
          console.log('[LINKS] Intercepted external link click:', target.href);
          
          if (window.chatAPI && window.chatAPI.openLinkPopup) {
            window.chatAPI.openLinkPopup(target.href).then((success) => {
              if (success) {
                console.log('[LINKS] Successfully opened popup for:', target.href);
              } else {
                console.error('[LINKS] Failed to open popup for:', target.href);
              }
            }).catch((error) => {
              console.error('[LINKS] Error opening popup:', error);
            });
          } else {
            console.error('[LINKS] chatAPI.openLinkPopup not available');
          }
        }
      }
    }, true);
  }

  static setupTextareaListeners() {
    const userInput = document.getElementById('user-input');
    if (userInput) {
      userInput.addEventListener('input', this.autoResizeTextarea);
      userInput.addEventListener('paste', () => {
        setTimeout(this.autoResizeTextarea, 0);
      });
      
      this.autoResizeTextarea();
    }
  }

  static setupAvatarWindowClosedListener(messageDisplay) {
    if (window.chatAPI) {
      window.chatAPI.onAvatarWindowClosed(() => {
        console.log("✅ [RENDERER] Avatar window closed");
        const avatarToggle = document.getElementById('avatar-toggle');
        if (avatarToggle) {
          avatarToggle.classList.remove('active');
          messageDisplay.addMessage('Live2D avatar closed', false, 'System');
        }
      });
    }
  }
}