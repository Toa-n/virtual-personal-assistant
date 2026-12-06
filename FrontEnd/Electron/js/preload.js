const { contextBridge, ipcRenderer } = require('electron');

const chatAPI = {
  test() {
    console.log("[PRELOAD] chatAPI.test() called");
  },
  onStreamToken(callback) {
    ipcRenderer.on('stream-token', (_, token) => callback(token));
  },
  onCurrentModel(callback) {
    ipcRenderer.on('current-model', (_, name) => callback(name));
  },
  sendMessage: (message, model) =>
    ipcRenderer.invoke('send-message', { message, model }),
  setModel: (model) => ipcRenderer.invoke('set-model', model),
  checkConnection: () => ipcRenderer.invoke('check-connection'),
  onConnectionStatus: (callback) => ipcRenderer.on('connection-status', (event, status) => callback(status)),
  getModelMap: () => ipcRenderer.invoke('get-model-map'),
  toggleAvatar: () => ipcRenderer.invoke('toggle-avatar'),
  onAvatarWindowClosed: (callback) => ipcRenderer.on('avatar-window-closed', () => callback()),
  startTTSLipSync: (text, duration) => ipcRenderer.invoke('start-tts-lip-sync', text, duration),
  stopTTSLipSync: () => ipcRenderer.invoke('stop-tts-lip-sync'),
  setLive2DGesture: (gesture) => ipcRenderer.invoke('set-live2d-gesture', gesture),
  openLinkPopup: (url) => ipcRenderer.invoke('open-link-popup', url),
};

contextBridge.exposeInMainWorld('chatAPI', chatAPI);

module.exports = { chatAPI };