jest.mock('undici', () => ({
  fetch: jest.fn(),
}));

const { fetch } = require('undici');
const { checkBackendConnection, sendMessageToBackend, BACKEND_CONFIG } = require('../js/index.js');

//avoid console.error output in test results
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterAll(() => {
  console.error.mockRestore();
});
// overwrite BACKEND_CONFIG.url
BACKEND_CONFIG.url = 'http://mock-backend/';

describe('Backend Connection', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should return true if backend is healthy', async () => {
    fetch.mockResolvedValueOnce({
      json: () => Promise.resolve({ status: 'healthy' }),
    });

    const result = await checkBackendConnection();
    expect(result).toBe(true);
  });

  it('should return false if backend is unhealthy', async () => {
    fetch.mockResolvedValueOnce({
      json: () => Promise.resolve({ status: 'unhealthy' }),
    });

    const result = await checkBackendConnection();
    expect(result).toBe(false);
  });

  it('should handle fetch failure gracefully', async () => {
    fetch.mockRejectedValueOnce(new Error('Network error'));

    const result = await checkBackendConnection();
    expect(result).toBe(false);
  });
});

describe('Send Message to Backend', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should send a message and return a response', async () => {
    fetch.mockResolvedValueOnce({
      json: () => Promise.resolve({ response: 'Hello, world!' }),
    });

    const event = { sender: { send: jest.fn() } };
    const result = await sendMessageToBackend('Hello', '1', event);

    expect(result.text).toBe('Hello, world!');
    expect(event.sender.send).toHaveBeenCalledWith('stream-token', 'Hello, world!');
  });
});