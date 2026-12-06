let ipcRendererMock;
let chatAPI;

describe('test if functions are defined and correctly call ipcRenderer method', () => {
  beforeEach(() => {
    ipcRendererMock = {
      on: jest.fn(),
      invoke: jest.fn(),
    };
    jest.resetModules();
    jest.doMock('electron', () => ({
      ipcRenderer: ipcRendererMock,
      contextBridge: { exposeInMainWorld: jest.fn() },
    }));
    chatAPI = require('../js/preload.js').chatAPI;
  });
  // test if all functions are defined
  it('chatAPI function', () => {
    [
      'onStreamToken',
      'onCurrentModel',
      'sendMessage',
      'setModel',
      'checkConnection',
      'onConnectionStatus',
      'getModelMap'
    ].forEach(fn => {
      expect(typeof chatAPI[fn]).toBe('function');
    });
  });

// test if all functions call ipcRenderer methods  
  it('should call ipcRenderer.on for onStreamToken', () => {
    const { chatAPI } = require('../js/preload.js');
    const callback = jest.fn();
    chatAPI.onStreamToken(callback);
    expect(ipcRendererMock.on).toHaveBeenCalledWith('stream-token', expect.any(Function));
  });

  it('should call ipcRenderer.on for onCurrentModel', () => {
    const { chatAPI } = require('../js/preload.js');
    const callback = jest.fn();
    chatAPI.onCurrentModel(callback);
    expect(ipcRendererMock.on).toHaveBeenCalledWith('current-model', expect.any(Function));
  });

  it('should call ipcRenderer.invoke for sendMessage', async () => {
    ipcRendererMock.invoke.mockResolvedValueOnce('response');
    const { chatAPI } = require('../js/preload.js');
    const result = await chatAPI.sendMessage('hello', 'model1');
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('send-message', { message: 'hello', model: 'model1' });
    expect(result).toBe('response');
  });

  it('should call ipcRenderer.invoke for setModel', async () => {
    ipcRendererMock.invoke.mockResolvedValueOnce('ok');
    const { chatAPI } = require('../js/preload.js');
    const result = await chatAPI.setModel('model2');
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('set-model', 'model2');
    expect(result).toBe('ok');
  });

  it('should call ipcRenderer.invoke for checkConnection', async () => {
    ipcRendererMock.invoke.mockResolvedValueOnce(true);
    const { chatAPI } = require('../js/preload.js');
    const result = await chatAPI.checkConnection();
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('check-connection');
    expect(result).toBe(true);
  });

  it('should call ipcRenderer.on for onConnectionStatus', () => {
    const { chatAPI } = require('../js/preload.js');
    const callback = jest.fn();
    chatAPI.onConnectionStatus(callback);
    expect(ipcRendererMock.on).toHaveBeenCalledWith('connection-status', expect.any(Function));
  });

  it('should call ipcRenderer.invoke for getModelMap', async () => {
    ipcRendererMock.invoke.mockResolvedValueOnce({ a: 1 });
    const { chatAPI } = require('../js/preload.js');
    const result = await chatAPI.getModelMap();
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('get-model-map');
    expect(result).toEqual({ a: 1 });
  });

  // test if onStreamToken calls callback with correct token
  it('test if callback has correct token in onStreamToken', () => {
    const { chatAPI } = require('../js/preload.js');
    const callback = jest.fn();
    chatAPI.onStreamToken(callback);
  
    const registered = ipcRendererMock.on.mock.calls[0][1];
    registered(null, 'test-token');
    expect(callback).toHaveBeenCalledWith('test-token');
  });

  it('test if callback has correct token in onCurrentModel', () => {
    const { chatAPI } = require('../js/preload.js');
    const callback = jest.fn();
    chatAPI.onCurrentModel(callback);
  
    const registered = ipcRendererMock.on.mock.calls[0][1];
    registered(null, 'test-token');
    expect(callback).toHaveBeenCalledWith('test-token');
  });
});

describe('test if return correctly', () => {
    let ipcRendererMock;
    beforeEach(() => {
      ipcRendererMock = {
        on: jest.fn(),
        invoke: jest.fn(),
      };
      jest.resetModules();
      jest.doMock('electron', () => ({
        ipcRenderer: ipcRendererMock,
        contextBridge: { exposeInMainWorld: jest.fn() },
      }));
      chatAPI = require('../js/preload.js').chatAPI;
    });
    it('should call ipcRenderer.invoke for sendMessage and return result', async () => {
        ipcRendererMock.invoke.mockResolvedValueOnce('response');
        const result = await chatAPI.sendMessage('hello', 'model1');
        expect(ipcRendererMock.invoke).toHaveBeenCalledWith('send-message', { message: 'hello', model: 'model1' });
        expect(result).toBe('response');
      });
      
      it('should call ipcRenderer.invoke for setModel and return result', async () => {
        ipcRendererMock.invoke.mockResolvedValueOnce('ok');
        const result = await chatAPI.setModel('model2');
        expect(ipcRendererMock.invoke).toHaveBeenCalledWith('set-model', 'model2');
        expect(result).toBe('ok');
      });
      
      it('should call ipcRenderer.invoke for checkConnection and return result', async () => {
        ipcRendererMock.invoke.mockResolvedValueOnce(true);
        const result = await chatAPI.checkConnection();
        expect(ipcRendererMock.invoke).toHaveBeenCalledWith('check-connection');
        expect(result).toBe(true);
      });
      
      it('should call ipcRenderer.invoke for getModelMap and return result', async () => {
        ipcRendererMock.invoke.mockResolvedValueOnce({ a: 1 });
        const result = await chatAPI.getModelMap();
        expect(ipcRendererMock.invoke).toHaveBeenCalledWith('get-model-map');
        expect(result).toEqual({ a: 1 });
      });    
  });

  describe('test if callback function receive correct parameters', () => {
    let ipcRendererMock;
    beforeEach(() => {
      ipcRendererMock = {
        on: jest.fn(),
        invoke: jest.fn(),
      };
      jest.resetModules();
      jest.doMock('electron', () => ({
        ipcRenderer: ipcRendererMock,
        contextBridge: { exposeInMainWorld: jest.fn() },
      }));
      chatAPI = require('../js/preload.js').chatAPI;
    });
    it('onStreamToken callback test', () => {
        const callback = jest.fn();
        chatAPI.onStreamToken(callback);
        const registered = ipcRendererMock.on.mock.calls.find(call => call[0] === 'stream-token')[1];
        registered(null, 'test-token');
        expect(callback).toHaveBeenCalledWith('test-token');
      });
      
      it('onCurrentModel callback test', () => {
        const callback = jest.fn();
        chatAPI.onCurrentModel(callback);
        const registered = ipcRendererMock.on.mock.calls.find(call => call[0] === 'current-model')[1];
        registered(null, 'test-model');
        expect(callback).toHaveBeenCalledWith('test-model');
      });
      
      it('onConnectionStatus callback test', () => {
        const callback = jest.fn();
        chatAPI.onConnectionStatus(callback);
        const registered = ipcRendererMock.on.mock.calls.find(call => call[0] === 'connection-status')[1];
        registered(null, 'online');
        expect(callback).toHaveBeenCalledWith('online');
      });
  });