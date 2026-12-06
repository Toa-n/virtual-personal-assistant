// Mock scrollTo for jsdom
window.HTMLElement.prototype.scrollTo = function() {};
beforeEach(() => {
    document.body.innerHTML = `
      <div id="info"></div>
      <div id="messages"></div>
      <input id="user-input" />
      <button id="send-button"></button>
      <div id="connection-status"></div>
      <div id="status-dot"></div>
      <span id="current-model"></span>
      <select id="model-select"></select>
    `;
});
//avoid console.error output in test results
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterAll(() => {
  console.error.mockRestore();
});  
const { ttsEnabled,botResponses,addMessage, updateLastBotMessage, getFallbackResponse } = require('../js/renderer-old.js'); 

describe('getFallbackResponse', () => {
  it('should return one of the bot responses', () => {
    const result = getFallbackResponse();
    expect(botResponses).toContain(result);
  });
});

describe('addMessage', () => {
  it('should add a user message to the container', () => {
    addMessage('hello', true);
    expect(document.getElementById('messages').innerHTML).toContain('hello');
  });

  it('should add a bot message with model info', () => {
    addMessage('hi', false, 'test-model');
    expect(document.getElementById('messages').innerHTML).toContain('hi');
    expect(document.querySelector('.bot-message')).not.toBeNull();
    expect(document.querySelector('.model-info').textContent).toBe('test-model');  
  });
});

describe('updateLastBotMessage', () => {
  it('should update the last bot message', () => {
    addMessage('first', false);
    addMessage('second', false);
    updateLastBotMessage('updated');
    const botMessages = document.querySelectorAll('.bot-message .message-content');
    if(!ttsEnabled)
      {expect(botMessages[botMessages.length - 1].textContent).toBe('updated');}
  });
});