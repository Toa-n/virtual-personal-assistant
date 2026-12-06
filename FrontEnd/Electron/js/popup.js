/**
 * Popup utilities for in-app confirmations and notifications
 */

/**
 * Shows an in-app confirmation dialog
 * @param {string} message - The message to display
 * @param {boolean} showConfirmButton - Whether to show the confirm button (true) or just OK (false)
 * @param {Function} onConfirm - Callback function when confirm is clicked
 */
function showInAppConfirmation(message, showConfirmButton = true, onConfirm = null) {
  // Create overlay
  const overlay = document.createElement('div');
  overlay.className = 'confirmation-overlay';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-color: rgba(0, 0, 0, 0.3);
    display: flex;
    justify-content: center;
    align-items: center;
    z-index: 1000;
    backdrop-filter: blur(2px);
  `;

  // Create dialog
  const dialog = document.createElement('div');
  dialog.className = 'confirmation-dialog';
  dialog.style.cssText = `
    background: white;
    border: 1px solid var(--border-color);
    border-radius: 18px;
    padding: 32px;
    max-width: 380px;
    width: 90%;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
    color: var(--text-color);
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
    animation: slideIn 0.2s ease-out;
  `;

  // Add animation keyframes
  const style = document.createElement('style');
  style.textContent = `
    @keyframes slideIn {
      from {
        opacity: 0;
        transform: translateY(-20px) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }
  `;
  document.head.appendChild(style);

  // Create icon (warning or info)
  const iconDiv = document.createElement('div');
  iconDiv.style.cssText = `
    display: flex;
    justify-content: center;
    margin-bottom: 16px;
  `;
  
  const icon = document.createElement('div');
  icon.style.cssText = `
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background-color: ${showConfirmButton ? '#fef3cd' : 'var(--bg-color)'};
    display: flex;
    align-items: center;
    justify-content: center;
    color: ${showConfirmButton ? '#856404' : 'var(--primary-color)'};
  `;
  
  icon.innerHTML = showConfirmButton ? 
    `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="24" height="24">
       <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z" />
     </svg>` :
    `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" width="24" height="24">
       <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
     </svg>`;
  
  iconDiv.appendChild(icon);

  // Create message
  const messageDiv = document.createElement('div');
  messageDiv.textContent = message;
  messageDiv.style.cssText = `
    margin-bottom: 24px;
    font-size: 16px;
    line-height: 1.5;
    text-align: center;
    color: var(--text-color);
  `;

  // Create button container
  const buttonContainer = document.createElement('div');
  buttonContainer.style.cssText = `
    display: flex;
    gap: 12px;
    justify-content: center;
  `;

  // Create buttons with improved styling
  if (showConfirmButton) {
    const confirmButton = document.createElement('button');
    confirmButton.textContent = 'Clear History';
    confirmButton.style.cssText = `
      background: #ef4444;
      color: white;
      border: none;
      padding: 12px 24px;
      border-radius: 24px;
      cursor: pointer;
      font-size: 14px;
      font-weight: 500;
      transition: all 0.2s ease;
      min-width: 120px;
    `;
    confirmButton.addEventListener('mouseenter', () => {
      confirmButton.style.background = '#dc2626';
      confirmButton.style.transform = 'translateY(-1px)';
    });
    confirmButton.addEventListener('mouseleave', () => {
      confirmButton.style.background = '#ef4444';
      confirmButton.style.transform = 'translateY(0)';
    });
    confirmButton.addEventListener('click', () => {
      closePopup(overlay, style);
      if (onConfirm) onConfirm();
    });
    buttonContainer.appendChild(confirmButton);
  }

  const cancelButton = document.createElement('button');
  cancelButton.textContent = showConfirmButton ? 'Cancel' : 'OK';
  cancelButton.style.cssText = `
    background: var(--bg-color);
    color: var(--text-color);
    border: 1px solid var(--border-color);
    padding: 12px 24px;
    border-radius: 24px;
    cursor: pointer;
    font-size: 14px;
    font-weight: 500;
    transition: all 0.2s ease;
    min-width: 120px;
  `;
  cancelButton.addEventListener('mouseenter', () => {
    cancelButton.style.background = '#e5e7eb';
    cancelButton.style.transform = 'translateY(-1px)';
  });
  cancelButton.addEventListener('mouseleave', () => {
    cancelButton.style.background = 'var(--bg-color)';
    cancelButton.style.transform = 'translateY(0)';
  });
  cancelButton.addEventListener('click', () => {
    closePopup(overlay, style);
  });
  buttonContainer.appendChild(cancelButton);

  // Assemble dialog
  dialog.appendChild(iconDiv);
  dialog.appendChild(messageDiv);
  dialog.appendChild(buttonContainer);
  overlay.appendChild(dialog);

  // Add to page
  document.body.appendChild(overlay);

  // Close on overlay click
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) {
      closePopup(overlay, style);
    }
  });
}

/**
 * Helper function to close popup and clean up
 */
function closePopup(overlay, style) {
  if (overlay && overlay.parentNode) {
    document.body.removeChild(overlay);
  }
  if (style && style.parentNode) {
    document.head.removeChild(style);
  }
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    showInAppConfirmation
  };
}

// Global availability for browser environment
if (typeof window !== 'undefined') {
  window.Popup = {
    showInAppConfirmation
  };
}