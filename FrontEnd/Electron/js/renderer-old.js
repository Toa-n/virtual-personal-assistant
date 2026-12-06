console.log("Is chatAPI available?", typeof window.chatAPI);
if (typeof window !== 'undefined' && window.chatAPI?.test) {
  window.chatAPI.test(); // Test the chatAPI
}
const information = typeof document !== 'undefined' ? document.getElementById('info') : null;
if (information) {
  information.innerText = `Running on Electron`;
}

const messagesContainer = typeof document !== 'undefined' ? document.getElementById('messages') : null;
const userInput = typeof document !== 'undefined' ? document.getElementById('user-input') : null;
const sendButton = typeof document !== 'undefined' ? document.getElementById('send-button') : null;
const connectionStatus = typeof document !== 'undefined' ? document.getElementById('connection-status') : null;
const statusDot = typeof document !== 'undefined' ? document.getElementById('status-dot') : null;
const currentModelSpan = typeof document !== 'undefined' ? document.getElementById('current-model') : null;
const modelSelect = typeof document !== 'undefined' ? document.getElementById('model-select') : null;


let currentModel = 'gemma3:27b';
let isConnected = false;
let streamingText = '';
let lastConnectionStatus = null;
let isMessageProcessing = false;
let isUILoading = true; // Start in loading state

// UI State Management Functions
function setUILoadingState(loading) {
  isUILoading = loading;
  const body = document.body;
  
  if (loading) {
    body.classList.add('ui-loading');
    console.log('[UI] Entering loading state - UI interactions disabled');
  } else {
    body.classList.remove('ui-loading');
    console.log('[UI] Exiting loading state - UI interactions enabled');
  }
  
  // Also update the existing send button state logic
  updateSendButtonState();
}

function isUIDisabled() {
  return isUILoading || isMessageProcessing || !isConnected;
}

function hideWelcomeScreen() {
  const w = document.getElementById('welcome-screen');
  if (w && !w.classList.contains('hidden')) {
    w.classList.add('hidden');
    // Optionally show the original startup system message:
    addMessage("Hello! I'm ready.", false, 'System');
  }
}

function initWelcomeScreen() {
  const w = document.getElementById('welcome-screen');
  if (!w) return;
  // Prevent original immediate system message (remove existing if present)
  // We currently add that in DOMContentLoaded; guard there (see step 4).
  w.addEventListener('click', (e) => {
    const btn = e.target.closest('.suggestion');
    if (!btn) return;
    const query = btn.getAttribute('data-query');
    const input = document.getElementById('user-input');
    if (!input) return;
    input.value = query;
    autoResizeTextarea();
    hideWelcomeScreen();               // remove welcome
    input.focus();
    // Optionally send the message immediately
    sendMessage();
  });
}

// Auto-scroll functionality
function scrollToBottom() {
    const messagesArea = document.getElementById('messages');
    if (messagesArea) {
      messagesArea.scrollTo({
        top: messagesArea.scrollHeight,
        behavior: 'smooth'
      });
    }
}

function loadModels() {
  console.log("[MODELS] Attempting to load model map...");
  return window.chatAPI.getModelMap().then((map) => {
    console.log("[MODELS] Got model map from backend:", map);
    
    // Clear existing options
    if (modelSelect) {
      modelSelect.innerHTML = '';
    }
    
    const modelCount = Object.keys(map).length;
    if (modelCount === 0) {
      console.warn("[MODELS] No models available from backend");
      return;
    }
    
    for (const [key, modelName] of Object.entries(map)) {
      const option = document.createElement('option');
      option.value = modelName;
      option.textContent = modelName;
      if (modelSelect) {
        modelSelect.appendChild(option);
      }
    }
  
    if (modelSelect) {
      currentModel = modelSelect.value;
      if (currentModelSpan) {
        currentModelSpan.textContent = `Model: ${currentModel}`;
      }
      window.chatAPI.setModel(currentModel);
    }
    
    console.log(`[MODELS] Successfully loaded ${modelCount} models`);
  }).catch((error) => {
    console.error("[MODELS] Failed to load models:", error);
    throw error; // Re-throw for caller handling
  });
}

// Update send button and input state based on processing status
function updateSendButtonState() {
  const sendButton = document.getElementById('send-button');
  const userInput = document.getElementById('user-input');
  
  const shouldDisable = isUIDisabled();
  
  if (sendButton) {
    sendButton.disabled = shouldDisable;
    sendButton.style.opacity = shouldDisable ? '0.5' : '1';
    sendButton.style.cursor = shouldDisable ? 'not-allowed' : 'pointer';
  }
  
  if (userInput) {
    userInput.disabled = shouldDisable;
    userInput.style.opacity = shouldDisable ? '0.7' : '1';
    userInput.placeholder = shouldDisable ? 
      (isUILoading ? 'Connecting...' : (isMessageProcessing ? 'Processing...' : 'Not connected')) : 
      'Type a message...';
  }
}

// Text-to-Speech variables
let ttsEnabled = true;
let currentUtterance = null;
const speechSynthesis = window.speechSynthesis;
let typewriterInterval = null;
let voicesLoaded = false;
let preferredVoice = null;

// Voice initialization and preloading
function initializeVoices() {
  return new Promise((resolve) => {
    const loadVoices = () => {
      const voices = speechSynthesis.getVoices();
      if (voices.length > 0) {
        console.log('[TTS] Voices loaded:', voices.length, 'available');
        
        // Cache preferred voice with language preference
        const ttsLanguage = 'en-US';
        
        // Find preferred voice using same logic as speakTextWithTypewriter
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
        
        preferredVoice = languageVoice || fallbackLanguageVoice || femaleVoice || voices[0];
        voicesLoaded = true;
        
        console.log('[TTS] Selected voice:', preferredVoice?.name, preferredVoice?.lang);
        
        // Preload the voice by speaking a silent utterance
        const preloadUtterance = new SpeechSynthesisUtterance(' ');
        preloadUtterance.voice = preferredVoice;
        preloadUtterance.volume = 0;
        preloadUtterance.onend = () => {
          console.log('[TTS] Voice preloaded successfully');
          resolve(true);
        };
        preloadUtterance.onerror = () => {
          console.log('[TTS] Voice preload completed (with minor error, but voice ready)');
          resolve(true);
        };
        
        speechSynthesis.speak(preloadUtterance);
      } else {
        // Voices not loaded yet, try again in a bit
        setTimeout(loadVoices, 100);
      }
    };
    
    // Handle voiceschanged event for better browser compatibility
    speechSynthesis.addEventListener('voiceschanged', loadVoices);
    
    // Try loading immediately
    loadVoices();
  });
}

// Voice Mode / ASR variables
let voiceModeEnabled = false;
let voiceWebSocket = null;
let mediaRecorder = null;
let audioStream = null;
let isRecording = false;
let recordingBuffer = [];
let audioContext = null;
let processor = null;
let currentVoiceLanguage = 'en-us';


const botResponses = [
  "The Server is currently not connected. Please try again when you have a connection.",
  `# Welcome to My Project

This is a **bold statement** about something *really important*.

- First item in a list
- Second item with \`inline code\` example`
];

function addMessage(text, isUser, modelInfo = null, isLoading = false, toolsCalled = null) {
  const messagesContainer = document.getElementById('messages');
  if (!messagesContainer) return;

  const messageDiv = document.createElement('div');
  messageDiv.classList.add('message');
  
  // Check if this is a system message
  const isSystemMessage = !isUser && modelInfo === 'System';
  
  if (isSystemMessage) {
    messageDiv.classList.add('system-message');
  } else {
    messageDiv.classList.add(isUser ? 'user-message' : 'bot-message');
  }

  const messageContent = document.createElement('div');
  messageContent.classList.add('message-content');
  
  // Show loading indicator when message is not loaded yet
  if (isLoading) {
    const typingIndicator = document.createElement('div');
    typingIndicator.classList.add('typing-indicator');
    typingIndicator.innerHTML = '<div class="dot"></div><div class="dot"></div><div class="dot"></div>';
    messageContent.appendChild(typingIndicator);
  } else {
    // Render markdown for bot messages, plain text for user messages
    if (!isUser && text.trim()) {
      // Render the original message text (keep it intact)
      messageContent.innerHTML = renderMarkdown(text);
      
      // Add tool summary UI if tools were called (using backend data)
      if (toolsCalled && toolsCalled.length > 0) {
        const parsedToolCalls = parseToolCalls(toolsCalled.join(', '));
        const toolSummaryUI = createToolSummaryUI(parsedToolCalls);
        if (toolSummaryUI) {
          messageDiv.appendChild(toolSummaryUI);
        }
      }
    } else {
      messageContent.textContent = text;
    }
  }

  if (!isUser && modelInfo && !isSystemMessage) {
    const modelTag = document.createElement('div');
    modelTag.classList.add('model-info');
    modelTag.textContent = modelInfo;
    messageDiv.appendChild(modelTag);
  }

  messageDiv.appendChild(messageContent);
  messagesContainer.appendChild(messageDiv);
  scrollToBottom();
}

function updateLastBotMessage(text, toolsCalled = null) {
  const botMessages = document.querySelectorAll('.bot-message');
  if (botMessages.length > 0) {
    const lastBotMessage = botMessages[botMessages.length - 1];
    const messageContent = lastBotMessage.querySelector('.message-content');
    
    if (!messageContent) return;
    
    const typingIndicator = messageContent.querySelector('.typing-indicator');
    if (typingIndicator) {
      typingIndicator.remove();
    }
    
    // If TTS is enabled, don't show text immediately - let speakTextWithTypewriter handle it
    // If TTS is disabled, show text immediately with markdown
    if (!ttsEnabled) {
      messageContent.innerHTML = renderMarkdown(text);
      
      // Add tool summary UI if tools were called (using backend data)
      if (toolsCalled && toolsCalled.length > 0) {
        // Remove any existing tool summary
        const existingToolSummary = lastBotMessage.querySelector('.tool-summary-container');
        if (existingToolSummary) {
          existingToolSummary.remove();
        }
        
        const parsedToolCalls = parseToolCalls(toolsCalled.join(', '));
        const toolSummaryUI = createToolSummaryUI(parsedToolCalls);
        if (toolSummaryUI) {
          lastBotMessage.appendChild(toolSummaryUI);
        }
      }
      
      scrollToBottom();
    }
  }
}

function getFallbackResponse() {
  return botResponses[Math.floor(Math.random() * botResponses.length)];
}

function updateConnectionStatus(connected) {
  const connectionStatus = document.getElementById('connection-status');
  const statusDot = document.getElementById('status-dot');
  if (!connectionStatus || !statusDot) return;
  
  const wasConnected = isConnected;
  isConnected = connected;
  
  connectionStatus.textContent = connected ? 'Connected' : 'Offline';
  statusDot.classList.toggle('offline', !connected);
  
  // If we just connected, refresh model list and exit loading state
  if (connected && !wasConnected) {
    console.log('[CONNECTION] Connection established - refreshing model list');
    
    // Automatically refresh models when connection is established
    loadModels().then(() => {
      console.log('[CONNECTION] Model list refreshed successfully');
      
      // Exit loading state after models are loaded
      if (isUILoading) {
        setUILoadingState(false);
      }
    }).catch((error) => {
      console.error('[CONNECTION] Failed to refresh models after connection:', error);
      
      // Still exit loading state even if model refresh fails
      if (isUILoading) {
        setUILoadingState(false);
      }
    });
  }
  
  // Update UI state whenever connection changes
  updateSendButtonState();
}

// Tool Summary UI Functions

function parseToolCalls(toolCallsString) {
  if (!toolCallsString) return [];
  
  // Split by comma to get individual tool calls
  const toolCallStrings = toolCallsString.split(', ').filter(call => call.trim());
  
  return toolCallStrings.map(callString => {
    // Parse "function_name(param1=value1, param2=value2)"
    const match = callString.match(/^(\w+)\((.*)\)$/);
    if (!match) {
      return { name: callString.trim(), parameters: {} };
    }
    
    const [, functionName, paramsString] = match;
    const parameters = {};
    
    if (paramsString.trim()) {
      // Split parameters by comma and parse key=value pairs
      const paramPairs = paramsString.split(',').map(p => p.trim());
      paramPairs.forEach(pair => {
        const [key, ...valueParts] = pair.split('=');
        if (key && valueParts.length > 0) {
          const value = valueParts.join('=').trim();
          parameters[key.trim()] = value;
        }
      });
    }
    
    return { name: functionName, parameters };
  });
}

function createToolSummaryUI(toolCalls) {
  if (!toolCalls || toolCalls.length === 0) return null;
  
  const container = document.createElement('div');
  container.className = 'tool-summary-container';
  
  // Create header
  const header = document.createElement('div');
  header.className = 'tool-summary-header';
  
  const title = document.createElement('div');
  title.className = 'tool-summary-title';
  
  const icon = document.createElement('span');
  icon.className = 'tool-summary-icon';
  icon.textContent = '🔧';
  
  const text = document.createElement('span');
  text.textContent = 'Tools Used';
  
  const count = document.createElement('span');
  count.className = 'tool-summary-count';
  count.textContent = toolCalls.length;
  
  const chevron = document.createElement('span');
  chevron.className = 'tool-summary-chevron';
  chevron.textContent = '▼';
  
  title.appendChild(icon);
  title.appendChild(text);
  title.appendChild(count);
  
  header.appendChild(title);
  header.appendChild(chevron);
  
  // Create content
  const content = document.createElement('div');
  content.className = 'tool-summary-content';
  
  toolCalls.forEach(toolCall => {
    const toolDiv = document.createElement('div');
    toolDiv.className = 'tool-call';
    
    // Create formatted tool call display
    const nameSpan = document.createElement('span');
    nameSpan.className = 'tool-name';
    nameSpan.textContent = toolCall.name;
    
    toolDiv.appendChild(nameSpan);
    
    if (Object.keys(toolCall.parameters).length > 0) {
      const paramsSpan = document.createElement('span');
      paramsSpan.className = 'tool-params';
      paramsSpan.textContent = '(';
      
      const paramEntries = Object.entries(toolCall.parameters);
      paramEntries.forEach(([key, value], index) => {
        const keySpan = document.createElement('span');
        keySpan.className = 'tool-param-key';
        keySpan.textContent = key;
        
        const equalSpan = document.createElement('span');
        equalSpan.textContent = '=';
        
        const valueSpan = document.createElement('span');
        valueSpan.className = 'tool-param-value';
        valueSpan.textContent = value;
        
        paramsSpan.appendChild(keySpan);
        paramsSpan.appendChild(equalSpan);
        paramsSpan.appendChild(valueSpan);
        
        if (index < paramEntries.length - 1) {
          const commaSpan = document.createElement('span');
          commaSpan.textContent = ', ';
          paramsSpan.appendChild(commaSpan);
        }
      });
      
      paramsSpan.appendChild(document.createTextNode(')'));
      toolDiv.appendChild(paramsSpan);
    } else {
      const emptyParamsSpan = document.createElement('span');
      emptyParamsSpan.className = 'tool-params';
      emptyParamsSpan.textContent = '()';
      toolDiv.appendChild(emptyParamsSpan);
    }
    
    content.appendChild(toolDiv);
  });
  
  // Add click handler for expand/collapse
  header.addEventListener('click', () => {
    container.classList.toggle('expanded');
  });
  
  container.appendChild(header);
  container.appendChild(content);
  
  return container;
}

// Markdown rendering helper
function renderMarkdown(text) {
  if (typeof marked === 'undefined') {
    console.warn('Marked library not loaded, showing plain text');
    return text;
  }
  
  try {
    // First, process embedded maps
    let processedText = text;
    
    // Replace [EMBED_MAP]URL[/EMBED_MAP] with iframe
    processedText = processedText.replace(
      /\[EMBED_MAP\](https:\/\/www\.google\.com\/maps\/embed\/[^\]]+)\[\/EMBED_MAP\]/g,
      '<div class="embedded-map-container"><iframe class="embedded-map" src="$1" allowfullscreen="" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div>'
    );
    
    const rawHtml = marked.parse(processedText);
    // Use DOMPurify if available for security, otherwise use the HTML directly
    return typeof DOMPurify !== 'undefined' 
      ? DOMPurify.sanitize(rawHtml, {
          ADD_TAGS: ['iframe'], 
          ADD_ATTR: ['allowfullscreen', 'loading', 'referrerpolicy', 'src']
        })
      : rawHtml;
  } catch (error) {
    console.error('Markdown parsing error:', error);
    return text;
  }
}

// Strip markdown for TTS (so it doesn't read markdown syntax)
function stripMarkdownForTTS(text) {
  if (typeof marked === 'undefined') {
    return text;
  }
  
  try {
    // Remove embedded map tags before processing for TTS
    let processedText = text.replace(/\[EMBED_MAP\][^\]]+\[\/EMBED_MAP\]/g, '');
    
    // Convert to HTML first, then extract text content
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = marked.parse(processedText);
    return tempDiv.textContent || tempDiv.innerText || processedText;
  } catch (error) {
    console.error('Markdown stripping error:', error);
    return text;
  }
}

// Text-to-Speech functions with visual typewriter sync
function speakTextWithTypewriter(text, toolsCalled = null) {
  if (!ttsEnabled || !text.trim()) {
    // If TTS is disabled, just show text immediately with markdown
    const lastBotMessages = document.querySelectorAll('.bot-message');
    if (lastBotMessages.length > 0) {
      const lastBotMessage = lastBotMessages[lastBotMessages.length - 1];
      const messageContent = lastBotMessage.querySelector('.message-content');
      
      if (messageContent) {
        messageContent.innerHTML = renderMarkdown(text);
        
        // Add tool summary UI if tools were called (using backend data)
        if (toolsCalled && toolsCalled.length > 0) {
          // Remove any existing tool summary
          const existingToolSummary = lastBotMessage.querySelector('.tool-summary-container');
          if (existingToolSummary) {
            existingToolSummary.remove();
          }
          
          const parsedToolCalls = parseToolCalls(toolsCalled.join(', '));
          const toolSummaryUI = createToolSummaryUI(parsedToolCalls);
          if (toolSummaryUI) {
            lastBotMessage.appendChild(toolSummaryUI);
          }
        }
      }
    }
    // Reset processing state since we're done
    isMessageProcessing = false;
    updateSendButtonState();
    return;
  }
  
  // Stop any current speech and typewriter
  if (currentUtterance) {
    speechSynthesis.cancel();
  }
  if (typewriterInterval) {
    clearTimeout(typewriterInterval);
  }
  
  // Get the last bot message element
  const lastBotMessages = document.querySelectorAll('.bot-message');
  if (lastBotMessages.length === 0) return;
  
  const lastBotMessage = lastBotMessages[lastBotMessages.length - 1];
  const messageContent = lastBotMessage.querySelector('.message-content');
  if (!messageContent) return;
  
  // Clear the message content first
  messageContent.textContent = '';
  
  // Strip markdown for TTS but keep original for display
  const ttsText = stripMarkdownForTTS(text);
  const displayHtml = renderMarkdown(text);
  
  // Split text into characters for smooth typing
  const characters = text.split('');
  let currentCharIndex = 0;
  
  // Create utterance with stripped text
  // TODO: In future, this could be dynamically set based on detected language from LLM
  const ttsLanguage = 'en-US'; // Default to English
  
  currentUtterance = new SpeechSynthesisUtterance(ttsText);
  currentUtterance.rate = 0.9;
  currentUtterance.pitch = 1.0;
  currentUtterance.volume = 0.8;
  currentUtterance.lang = ttsLanguage;
  
  // Use preloaded voice if available, otherwise fallback to voice search
  if (voicesLoaded && preferredVoice) {
    currentUtterance.voice = preferredVoice;
  } else {
    // Fallback for edge cases where voices aren't preloaded
    const voices = speechSynthesis.getVoices();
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
      
      currentUtterance.voice = languageVoice || fallbackLanguageVoice || femaleVoice || voices[0];
    }
  }
  
  const baseCharsPerMinute = 1050;
  const msPerChar = (60 * 1000) / baseCharsPerMinute;
  
  // Estimate speech duration (rough calculation based on text length and speech rate)
  const estimatedDuration = (ttsText.length / (currentUtterance.rate * 12)) * 1000; // Approximate ms
  
  // Start TTS lip sync in Live2D window
  console.log('[TTS] Starting TTS with new lip sync system');
  if (window.chatAPI) {
    window.chatAPI.startTTSLipSync(ttsText, estimatedDuration).then((success) => {
      console.log('[TTS] Live2D lip sync started:', success);
    }).catch((error) => {
      console.error('[TTS] Failed to start Live2D lip sync:', error);
    });
  }

  // Define typewriter function before starting speech
  function typeNextChar() {
    if (currentCharIndex < characters.length) {
      // Add next character and render as markdown
      const currentText = characters.slice(0, currentCharIndex + 1).join('');
      const renderedText = renderMarkdown(currentText);
      
      // Create a wrapper div to properly position the cursor
      const wrapper = document.createElement('div');
      wrapper.innerHTML = renderedText;
      
      // Find the last text node to append cursor after it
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
      
      // Insert cursor after the last text content
      if (lastTextNode) {
        const cursor = document.createElement('span');
        cursor.className = 'typing-cursor';
        cursor.textContent = '|';
        
        // Insert cursor right after the last text node
        const range = document.createRange();
        range.setStartAfter(lastTextNode);
        range.insertNode(cursor);
      } else {
        // Fallback: append cursor to wrapper
        const cursor = document.createElement('span');
        cursor.className = 'typing-cursor';
        cursor.textContent = '|';
        wrapper.appendChild(cursor);
      }
      
      messageContent.innerHTML = wrapper.innerHTML;
      currentCharIndex++;
      scrollToBottom();
      
      // Add extra delay after punctuation for more natural rhythm
      const currentChar = characters[currentCharIndex - 1];
      const isPunctuation = ['.', '!', '?', ',', ';', ':'].includes(currentChar);
      const delay = isPunctuation ? msPerChar * 5 : msPerChar;
      
      typewriterInterval = setTimeout(typeNextChar, delay);
    } else {
      // Finished typing - remove cursor and show final rendered markdown
      typewriterInterval = null;
      messageContent.innerHTML = displayHtml;
      
      // Add tool summary UI if tools were called (using backend data)
      if (toolsCalled && toolsCalled.length > 0) {
        // Remove any existing tool summary
        const existingToolSummary = lastBotMessage.querySelector('.tool-summary-container');
        if (existingToolSummary) {
          existingToolSummary.remove();
        }
        
        const parsedToolCalls = parseToolCalls(toolsCalled.join(', '));
        const toolSummaryUI = createToolSummaryUI(parsedToolCalls);
        if (toolSummaryUI) {
          lastBotMessage.appendChild(toolSummaryUI);
        }
      }
    }
  }
  
  // Handle speech start - this is where we start the typewriter animation
  currentUtterance.onstart = () => {
    console.log('[TTS] Speech started, beginning typewriter animation');
    typeNextChar();
  };
  
  // Handle speech end
  currentUtterance.onend = () => {
    currentUtterance = null;
    // Ensure all text is shown when speech ends
    if (typewriterInterval) {
      clearTimeout(typewriterInterval);
      typewriterInterval = null;
    }
    messageContent.innerHTML = displayHtml;
    
    // Add tool summary UI if tools were called (using backend data)
    if (toolsCalled && toolsCalled.length > 0) {
      // Remove any existing tool summary
      const existingToolSummary = lastBotMessage.querySelector('.tool-summary-container');
      if (existingToolSummary) {
        existingToolSummary.remove();
      }
      
      const parsedToolCalls = parseToolCalls(toolsCalled.join(', '));
      const toolSummaryUI = createToolSummaryUI(parsedToolCalls);
      if (toolSummaryUI) {
        lastBotMessage.appendChild(toolSummaryUI);
      }
    }
    
    // Stop TTS lip sync in Live2D window
    if (window.chatAPI) {
      window.chatAPI.stopTTSLipSync().then((success) => {
        console.log('[TTS] Live2D lip sync stopped:', success);
      }).catch((error) => {
        console.error('[TTS] Failed to stop Live2D lip sync:', error);
      });
    }
    
    // Reset processing state when TTS completes
    isMessageProcessing = false;
    updateSendButtonState();
  };
  
  // Start speech - typewriter animation will start when speech actually begins
  speechSynthesis.speak(currentUtterance);
  
  // Handle speech error
  currentUtterance.onerror = () => {
    currentUtterance = null;
    if (typewriterInterval) {
      clearTimeout(typewriterInterval);
      typewriterInterval = null;
    }
    messageContent.innerHTML = displayHtml;
    
    // Add tool summary UI if tools were called (using backend data)
    if (toolsCalled && toolsCalled.length > 0) {
      // Remove any existing tool summary
      const existingToolSummary = lastBotMessage.querySelector('.tool-summary-container');
      if (existingToolSummary) {
        existingToolSummary.remove();
      }
      
      const parsedToolCalls = parseToolCalls(toolsCalled.join(', '));
      const toolSummaryUI = createToolSummaryUI(parsedToolCalls);
      if (toolSummaryUI) {
        lastBotMessage.appendChild(toolSummaryUI);
      }
    }
    
    // Stop TTS lip sync in Live2D window
    if (window.chatAPI) {
      window.chatAPI.stopTTSLipSync().then((success) => {
        console.log('[TTS] Live2D lip sync stopped after error:', success);
      }).catch((error) => {
        console.error('[TTS] Failed to stop Live2D lip sync after error:', error);
      });
    }
    
    // Reset processing state when TTS errors
    isMessageProcessing = false;
    updateSendButtonState();
  };
}

// Legacy function for backward compatibility
function speakText(text) {
  speakTextWithTypewriter(text);
}

function toggleTTS() {
  ttsEnabled = !ttsEnabled;
  if (!ttsEnabled) {
    // Stop speech and typewriter when disabling
    if (currentUtterance) {
      speechSynthesis.cancel();
      currentUtterance = null;
    }
    if (typewriterInterval) {
      clearTimeout(typewriterInterval);
      typewriterInterval = null;
      // Show complete text immediately when stopping
      const lastBotMessage = document.querySelector('.bot-message:last-child .message-content');
      if (lastBotMessage && lastBotMessage.textContent.trim()) {
        // Keep current partial text visible
      }
    }
    
    // Stop TTS lip sync in Live2D window when TTS is disabled
    if (window.chatAPI) {
      window.chatAPI.stopTTSLipSync().then((success) => {
        console.log('[TTS] Live2D lip sync stopped (TTS disabled):', success);
      }).catch((error) => {
        console.error('[TTS] Failed to stop Live2D lip sync (TTS disabled):', error);
      });
    }
  }
  
  // Update UI button state
  const ttsButton = document.getElementById('tts-button');
  if (ttsButton) {
    ttsButton.classList.toggle('active', ttsEnabled);
    ttsButton.title = ttsEnabled ? 'Disable Voice' : 'Enable Voice';
  }
  
  return ttsEnabled;
}

// Voice Mode / ASR Functions
async function initializeVoiceMode() {
  try {
    // Request microphone access
    audioStream = await navigator.mediaDevices.getUserMedia({ 
      audio: {
        sampleRate: 16000,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true
      } 
    });
    
    // Initialize audio context for processing
    audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
    const source = audioContext.createMediaStreamSource(audioStream);
    
    // Connect to WebSocket with language parameter
    voiceWebSocket = new WebSocket(`ws://localhost:8000/ws?language=${currentVoiceLanguage}`);
    
    voiceWebSocket.onopen = () => {
      console.log('Voice WebSocket connected');
      addMessage('Voice mode connected - speak now!', false, 'System');
    };
    
    voiceWebSocket.onmessage = (event) => {
      try {
        const result = JSON.parse(event.data);
        if (result.text && result.text.trim()) {
          console.log('ASR Result:', result.text);
          handleVoiceInput(result.text);
        }
      } catch (error) {
        console.log('Partial ASR result:', event.data);
      }
    };
    
    voiceWebSocket.onerror = (error) => {
      console.error('Voice WebSocket error:', error);
      addMessage('Voice connection error', false, 'System');
    };
    
    voiceWebSocket.onclose = () => {
      console.log('Voice WebSocket closed');
      if (voiceModeEnabled) {
        addMessage('Voice mode disconnected', false, 'System');
      }
    };
    
    // Start recording
    startAudioRecording();
    
    return true;
  } catch (error) {
    console.error('Failed to initialize voice mode:', error);
    addMessage('Microphone access denied or unavailable', false, 'System');
    return false;
  }
}

function startAudioRecording() {
  if (!audioStream || !voiceWebSocket) return;
  
  // Create a ScriptProcessorNode for audio processing
  processor = audioContext.createScriptProcessor(4096, 1, 1);
  const source = audioContext.createMediaStreamSource(audioStream);
  
  processor.onaudioprocess = (event) => {
    if (voiceWebSocket && voiceWebSocket.readyState === WebSocket.OPEN) {
      const inputBuffer = event.inputBuffer.getChannelData(0);
      
      // Convert float32 to int16 for Vosk
      const int16Buffer = new Int16Array(inputBuffer.length);
      for (let i = 0; i < inputBuffer.length; i++) {
        int16Buffer[i] = Math.max(-32768, Math.min(32767, inputBuffer[i] * 32768));
      }
      
      // Send audio data to WebSocket
      voiceWebSocket.send(int16Buffer.buffer);
    }
  };
  
  source.connect(processor);
  processor.connect(audioContext.destination);
  isRecording = true;
}

function stopAudioRecording() {
  if (processor) {
    processor.disconnect();
    processor = null;
  }
  
  if (audioStream) {
    audioStream.getTracks().forEach(track => track.stop());
    audioStream = null;
  }
  
  if (audioContext && audioContext.state !== 'closed') {
    audioContext.close();
    audioContext = null;
  }
  
  isRecording = false;
}

async function handleVoiceInput(transcribedText) {
  if (!transcribedText.trim()) return;
  
  console.log('Processing voice input:', transcribedText);
  
  // Add the transcribed text as a user message
  addMessage(transcribedText, true);
  
  // Temporarily disable voice mode while processing
  const wasEnabled = voiceModeEnabled;
  if (wasEnabled) {
    toggleVoiceMode(); // This will disable voice mode
  }
  
  // Send to LLM for processing
  try {
    if (window.chatAPI && isConnected) {
      addMessage('', false, currentModel, true);
      const response = await window.chatAPI.sendMessage(transcribedText, currentModel);
      updateLastBotMessage(response.text, response.tools_called);
      
      if (response.text && ttsEnabled) {
        speakTextWithTypewriter(response.text, response.tools_called);
      } else {
        isMessageProcessing = false;
        updateSendButtonState();
      }
    } else {
      const fallbackResponse = getFallbackResponse();
      addMessage('', false, currentModel, true);
      setTimeout(() => {
        updateLastBotMessage(fallbackResponse);
        speakText(fallbackResponse);
      }, 1000);
    }
  } catch (error) {
    console.error('Error processing voice input:', error);
    const errorMsg = "[Error occurred processing voice input]";
    addMessage(errorMsg, false);
    speakText(errorMsg);
  }
}

async function toggleVoiceMode() {
  const voiceModeButton = document.getElementById('voice-mode-button');
  
  if (!voiceModeEnabled) {
    // Enable voice mode
    const success = await initializeVoiceMode();
    if (success) {
      voiceModeEnabled = true;
      if (voiceModeButton) {
        voiceModeButton.classList.add('active', 'recording');
        voiceModeButton.title = 'Disable Voice Mode';
      }
    }
  } else {
    // Disable voice mode
    voiceModeEnabled = false;
    
    if (voiceWebSocket) {
      voiceWebSocket.close();
      voiceWebSocket = null;
    }
    
    stopAudioRecording();
    
    if (voiceModeButton) {
      voiceModeButton.classList.remove('active', 'recording');
      voiceModeButton.title = 'Enable Voice Mode';
    }
    
    addMessage('Voice mode disabled', false, 'System');
  }
  
  return voiceModeEnabled;
}

function changeVoiceLanguage(newLanguage) {
  currentVoiceLanguage = newLanguage;
  console.log('Voice language changed to:', newLanguage);
  
  // If voice mode is active, send language change command to WebSocket
  if (voiceWebSocket && voiceWebSocket.readyState === WebSocket.OPEN) {
    voiceWebSocket.send(`LANG:${newLanguage}`);
  }
  
  // Update UI feedback
  const languageNames = {
    'en-us': 'English (US)',
    'de': 'German'
  };
  
  if (voiceModeEnabled) {
    addMessage(`Voice language changed to ${languageNames[newLanguage] || newLanguage}`, false, 'System');
  }
}

// URL validation helper function
function isValidUrl(string) {
  try {
    new URL(string);
    return true;
  } catch (_) {
    return false;
  }
}

// Function to handle URL command
async function handleUrlCommand(url) {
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

// Function to clear history
async function clearHistory() {
  try {
    const response = await fetch('http://localhost:8000/api/clearhistory', {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      }
    });

    if (response.ok) {
      // Clear local messages
      const messagesContainer = document.getElementById('messages');
      if (messagesContainer) {
        messagesContainer.innerHTML = '';
      }
      
      // Show success message
      addMessage('History cleared successfully', false, 'System');
      return true;
    } else {
      const errorData = await response.json();
      const errorMsg = `Failed to clear history: ${errorData.message || 'Unknown error'}`;
      addMessage(errorMsg, false, 'System');
      return false;
    }
  } catch (error) {
    console.error('Clear history error:', error);
    const errorMsg = `Error clearing history: ${error.message}`;
    addMessage(errorMsg, false, 'System');
    return false;
  }
}

async function sendMessage() {
  const userInput = document.getElementById('user-input');
  if (!userInput) return;
  
  // Prevent sending if UI is disabled
  if (isUIDisabled()) {
    console.log('[SEND] UI disabled, ignoring send request');
    return;
  }
  
  hideWelcomeScreen();
  
  const text = userInput.value.trim();
  if (!text) return;

  // Set processing state at the start
  isMessageProcessing = true;
  updateSendButtonState();

  addMessage(text, true);
  userInput.value = '';
  autoResizeTextarea(); // Reset textarea height after clearing
  streamingText = '';

  // Check if the message is a URL command
  if (text.startsWith('/url ')) {
    const url = text.substring(5).trim(); // Remove '/url ' prefix
    
    if (!url) {
      const errorMsg = 'Please provide a URL after the /url command'
      addMessage(errorMsg, false, 'System');
      speakText(errorMsg);
      return;
    }
    
    if (!isValidUrl(url)) {
      const errorMsg = 'Please provide a valid URL (including http:// or https://)'
      addMessage(errorMsg, false, 'System');
      speakText(errorMsg);
      return;
    }

    // Handle URL command
    addMessage('', false, 'System', true);
    try {
      const result = await handleUrlCommand(url);
      updateLastBotMessage(result);
      speakText(result);
    } catch (error) {
      const errorMsg = `Error processing URL command: ${error.message}`;
      updateLastBotMessage(errorMsg);
      speakText(errorMsg);
    }
    // Note: isMessageProcessing will be reset by TTS completion handlers
    return;
  }

  // Regular message handling
  addMessage('', false, currentModel, true);

  try {
    if (window.chatAPI && isConnected) {
      const response = await window.chatAPI.sendMessage(text, currentModel);
      updateLastBotMessage(response.text, response.tools_called);
      // For non-streaming responses, trigger TTS if enabled
      if (response.text && ttsEnabled) {
        speakTextWithTypewriter(response.text, response.tools_called);
      } else {
        // If TTS is disabled, reset processing state immediately
        isMessageProcessing = false;
        updateSendButtonState();
      }
    } else {
      const fallbackResponse = getFallbackResponse();
      setTimeout(() => {
        updateLastBotMessage(fallbackResponse);
        // Speak fallback response immediately since it's not streaming
        speakText(fallbackResponse);
        // Note: isMessageProcessing will be reset by TTS completion handlers
      }, 1000);
    }
  } catch (error) {
    console.error('Send error:', error);
    const errorMsg = "[Error occurred]";
    addMessage(errorMsg, false);
    speakText(errorMsg);
    // Note: isMessageProcessing will be reset by TTS completion handlers
  }
}

async function checkConnectionStatus() {
  if (window.chatAPI&&!isConnected) {
    try {
      const connected = await window.chatAPI.checkConnection();
      updateConnectionStatus(connected);
    } catch {
      updateConnectionStatus(false);
    }
  }
}


if (window.chatAPI) {
  let streamingComplete = false;
  window.chatAPI.onStreamToken((chunk) => {
    streamingText += chunk;
    streamingComplete = false;
    updateLastBotMessage(streamingText);
    scrollToBottom();
  });
  
  // Handle end of streaming
  window.chatAPI.onStreamComplete?.((finalText) => {
    if (finalText && !streamingComplete) {
      streamingComplete = true;
      speakText(finalText);
      // Note: isMessageProcessing will be reset by TTS completion handlers
    } else {
      // If no TTS, reset processing state immediately
      isMessageProcessing = false;
      updateSendButtonState();
    }
  });
  window.chatAPI.onConnectionStatus((connected) => {
    console.log("✅ [RENDERER] Received connection-status:", connected);
    updateConnectionStatus(connected);
    if (lastConnectionStatus === null || lastConnectionStatus !== connected) {
      const msg = connected
        ? 'Connected to backend'
        : 'Disconnected from backend';
      addMessage(msg, false, 'System');
    }
    lastConnectionStatus = connected;
  });

  // Handle avatar window closed event
  window.chatAPI.onAvatarWindowClosed(() => {
    console.log("✅ [RENDERER] Avatar window closed");
    const avatarToggle = document.getElementById('avatar-toggle');
    if (avatarToggle) {
      avatarToggle.classList.remove('active');
      addMessage('Live2D avatar closed', false, 'System');
    }
  });


  loadModels();
  
  window.chatAPI.onCurrentModel((modelName) => {
    currentModelSpan.textContent = `Model: ${modelName}`;
    currentModel = modelName;
  });
}

// Link click interception for popup windows
function initializeLinkInterception() {
  // Add event listener to intercept all link clicks
  document.addEventListener('click', (event) => {
    const target = event.target.closest('a');
    
    // Only handle actual links with href attributes
    if (target && target.href) {
      // Check if it's an external link (starts with http/https)
      if (target.href.startsWith('http://') || target.href.startsWith('https://')) {
        event.preventDefault(); // Prevent default navigation
        
        console.log('[LINKS] Intercepted external link click:', target.href);
        
        // Open in popup window via IPC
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
      // Internal links (relative URLs, anchors, etc.) will still work normally
    }
  }, true); // Use capture phase to ensure we catch all clicks
}

window.addEventListener('DOMContentLoaded', () => {
  // Initialize UI in loading state
  setUILoadingState(true);
  
  initWelcomeScreen();
  // Do not add initial system message here; it will appear after first interaction (see hideWelcomeScreen)
  initSettingsUI();
  
  // Initialize link interception for popup windows
  initializeLinkInterception();
  
  // Check connection status and this will automatically exit loading state when connected
  checkConnectionStatus();
  setInterval(checkConnectionStatus, 5000);
  
  // Initialize TTS voices early to prevent first-time delays
  initializeVoices().then(() => {
    console.log('[TTS] Voice initialization complete - ready for instant speech');
  }).catch((error) => {
    console.error('[TTS] Voice initialization failed:', error);
  });
});


// Auto-resize textarea function
function autoResizeTextarea() {
  const userInput = document.getElementById('user-input');
  if (!userInput) return;
  userInput.style.height = 'auto';
  userInput.style.height = Math.min(userInput.scrollHeight, 120) + 'px';
}

// Initialize textarea height
{
  const userInput = document.getElementById('user-input');
  if (userInput) autoResizeTextarea();
}

{
  const sendButton = document.getElementById('send-button');
  if (sendButton) {
    sendButton.addEventListener('click', sendMessage);
  }
}

{
  const userInput = document.getElementById('user-input');
  if (userInput) {
    userInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });

    userInput.addEventListener('input', autoResizeTextarea);
    userInput.addEventListener('paste', () => {
      setTimeout(autoResizeTextarea, 0);
    });
  }
}

// TTS button event listener
const ttsButton = document.getElementById('tts-button');
if (ttsButton) {
  ttsButton.addEventListener('click', () => {
    const enabled = toggleTTS();
    console.log('TTS toggled:', enabled ? 'enabled' : 'disabled');
  });
}

// Voice Mode button event listener
const voiceModeButton = document.getElementById('voice-mode-button');
if (voiceModeButton) {
  let isToggling = false;
  
  voiceModeButton.addEventListener('click', async () => {
    if (isToggling) {
      console.log('Voice mode toggle already in progress');
      return;
    }
    
    isToggling = true;
    voiceModeButton.disabled = true;
    
    try {
      const enabled = await toggleVoiceMode();
      console.log('Voice mode toggled:', enabled ? 'enabled' : 'disabled');
    } catch (error) {
      console.error('Error toggling voice mode:', error);
      addMessage('Error toggling voice mode. Please check microphone permissions.', false, 'System');
    } finally {
      isToggling = false;
      voiceModeButton.disabled = false;
    }
  });
}

// Language selector event listener
const languageSelect = document.getElementById('language-select');
if (languageSelect) {
  languageSelect.addEventListener('change', () => {
    const selectedLanguage = languageSelect.value;
    changeVoiceLanguage(selectedLanguage);
  });
}

// Avatar toggle button event listener
const avatarToggle = document.getElementById('avatar-toggle');
if (avatarToggle && window.chatAPI) {
  let isToggling = false;
  
  avatarToggle.addEventListener('click', async () => {
    if (isToggling) {
      console.log('Avatar toggle already in progress');
      return;
    }
    
    isToggling = true;
    avatarToggle.disabled = true;
    
    try {
      const isOpen = await window.chatAPI.toggleAvatar();
      
      if (isOpen !== false) { // Only update if successful
        avatarToggle.classList.toggle('active', isOpen);
        console.log('Avatar toggled:', isOpen ? 'opened' : 'closed');
        
        // Show feedback message
        const message = isOpen ? 'Live2D avatar opened' : 'Live2D avatar closed';
        addMessage(message, false, 'System');
      } else {
        console.log('Avatar toggle was ignored (already in progress)');
      }
    } catch (error) {
      console.error('Error toggling avatar:', error);
      addMessage('Error toggling Live2D avatar. Make sure all dependencies are installed.', false, 'System');
    } finally {
      isToggling = false;
      avatarToggle.disabled = false;
    }
  });
}

// Clear history button event listener
const clearHistoryButton = document.getElementById('clear-history-button');
if (clearHistoryButton) {
  clearHistoryButton.addEventListener('click', async () => {
    // Prevent clearing while a message is being generated
    if (isMessageProcessing) {
      window.Popup.showInAppConfirmation('Cannot clear history while a message is being generated. Please wait for the current response to complete.', false);
      return;
    }
    
    // Show in-app confirmation instead of system popup
    window.Popup.showInAppConfirmation(
      'Are you sure you want to clear the chat history? This action cannot be undone.',
      true,
      async () => {
        clearHistoryButton.disabled = true;
        try {
          await clearHistory();
        } finally {
          clearHistoryButton.disabled = false;
        }
      }
    );
  });
}


// Model select event listener
{
  const modelSelect = document.getElementById('model-select');
  const currentModelSpan = document.getElementById('current-model');
  const refreshButton = document.getElementById('refresh-models');
  
  if (modelSelect) {
    modelSelect.addEventListener('change', () => {
      currentModel = modelSelect.value;
      if (currentModelSpan) currentModelSpan.textContent = `Model: ${currentModel}`;
      window.chatAPI.setModel(currentModel);
    });
  }
  
  if (refreshButton) {
    refreshButton.addEventListener('click', async () => {
      console.log("Refreshing model list...");
      refreshButton.disabled = true;
      refreshButton.textContent = '⟲';
      try {
        await loadModels();
        console.log("Model list refreshed successfully");
      } catch (error) {
        console.error("Failed to refresh models:", error);
      } finally {
        refreshButton.disabled = false;
        refreshButton.textContent = '↻';
      }
    });
  }
}

let currentConfig = null;
const WELCOME_FLAG_KEY = 'vpa_welcome_dismissed';

async function fetchConfig() {
  try {
    const r = await fetch('http://localhost:8000/api/get_config');
    if (!r.ok) throw new Error(await r.text());
    currentConfig = await r.json();
    applyConfigToForm();
  } catch (e) {
    setSettingsStatus('Load failed: ' + e.message, true, 4000);
  }
}

/* ===== MCP Servers List UI (ADD) ===== */
function clearMcpList() {
  const list = document.getElementById('mcp-servers-list');
  if (list) list.innerHTML = '';
}

function escapeHtml(s) {
  return (s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
}

function addMcpRow(name = '', url = '') {
  const list = document.getElementById('mcp-servers-list');
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'mcp-row';
  row.innerHTML = `
    <input type="text" class="mcp-name" placeholder="name" value="${escapeHtml(name)}" title="Server name">
    <input type="text" class="mcp-url" placeholder="https://server.example/api" value="${escapeHtml(url)}" title="Server URL">
    <button type="button" class="mcp-remove-btn" title="Remove">×</button>
  `;
  row.querySelector('.mcp-remove-btn').addEventListener('click', () => row.remove());
  list.appendChild(row);
}

function renderMcpServers(mcpObj) {
  clearMcpList();
  const entries = Object.entries(mcpObj || {});
  if (!entries.length) {
    addMcpRow(); // single empty row
    return;
  }
  entries.forEach(([name, val]) => {
    // Accept string url OR object with url/command
    let url = '';
    if (typeof val === 'string') url = val;
    else if (val && typeof val === 'object') {
      url = val.url || val.command || '';
    }
    addMcpRow(name, url);
  });
}

function collectMcpServers() {
  const list = document.getElementById('mcp-servers-list');
  if (!list) return {};
  const result = {};
  list.querySelectorAll('.mcp-row').forEach(r => {
    const name = (r.querySelector('.mcp-name')?.value || '').trim();
    const url = (r.querySelector('.mcp-url')?.value || '').trim();
    if (!name || !url) return;
    result[name] = url; // simple name:url mapping
  });
  return result;
}

function initMcpAddButton() {
  const addBtn = document.getElementById('mcp-add-btn');
  if (addBtn && !addBtn._bound) {
    addBtn._bound = true;
    addBtn.addEventListener('click', () => addMcpRow());
  }
}

function applyConfigToForm() {
  if (!currentConfig) return;
  const llm = document.getElementById('llm-url');
  if (llm) llm.value = currentConfig.llm_url || '';
  const limit = document.getElementById('tool-call-limit');
  if (limit) limit.value = currentConfig.tool_call_limit ?? 3;
  renderMcpServers(currentConfig.mcp_servers || {});
  setSettingsStatus('');
}

function collectFormConfig() {
  const llmUrl = document.getElementById('llm-url').value.trim();
  const toolLimit = Number(document.getElementById('tool-call-limit').value);
  return {
    llm_url: llmUrl,
    tool_call_limit: isNaN(toolLimit) ? 3 : toolLimit,
    mcp_servers: collectMcpServers()
  };
}

function configsEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function setSettingsStatus(msg, isError = false, timeoutMs) {
  const el = document.getElementById('settings-status');
  if (!el) return;
  el.textContent = msg;
  el.style.color = isError ? '#b91c1c' : '#2563eb';
  if (timeoutMs) setTimeout(() => {
    if (el.textContent === msg) el.textContent = '';
  }, timeoutMs);
}

async function saveSettingsIfChanged() {
  if (!currentConfig) return;
  const newCfg = collectFormConfig();
  if (!newCfg) return;
  if (configsEqual(newCfg, {
    llm_url: currentConfig.llm_url || '',
    tool_call_limit: currentConfig.tool_call_limit,
    mcp_servers: currentConfig.mcp_servers || {}
  })) return;
  setSettingsStatus('Saving...');
  const r = await fetch('http://localhost:8000/api/set_config', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify(newCfg)
  });
  if (!r.ok) throw new Error(await r.text());
  // Backend may return confirmation or modified config; re-fetch for consistency
  await fetchConfig();
  setSettingsStatus('Saved', false, 2000);
  addMessage('Configuration updated.', false, 'System');
}

function openSettings() {
  const modal = document.getElementById('settings-modal');
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden','false');
  document.body.style.overflow = 'hidden';
  fetchConfig(); // fire & forget
}

let settingsSaving = false;
async function closeSettings() {
  const modal = document.getElementById('settings-modal');
  if (!modal || modal.classList.contains('hidden')) return;

  if (settingsSaving) return;
  if (typeof currentConfig === 'object' && currentConfig !== null) {
    try {
      settingsSaving = true;
      await saveSettingsIfChanged();
    } catch (e) {
      console.error('[Settings] Save failed (closing anyway):', e);
      setSettingsStatus('Save failed (closed): ' + e.message, true, 5000);
      addMessage('Settings save failed; changes may not be applied.', false, 'System');
    } finally {
      settingsSaving = false;
    }
  } else {
    addMessage('Settings closed (config not loaded).', false, 'System');
  }

  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden','true');
  document.body.style.overflow = '';
  setTimeout(() => setSettingsStatus(''), 1500);
}


function initSettingsUI() {
  const btn = document.getElementById('settings-btn');
  const closeBtn = document.getElementById('settings-close');
  const saveBtn = document.getElementById('settings-save');
  const modal = document.getElementById('settings-modal');

  if (btn) btn.addEventListener('click', openSettings);
  if (closeBtn) closeBtn.addEventListener('click', closeSettings);
  if (saveBtn) saveBtn.addEventListener('click', closeSettings);
  initMcpAddButton();

  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeSettings();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeSettings();
  });
}

// Extend existing DOMContentLoaded (do NOT remove prior listener)
window.addEventListener('DOMContentLoaded', () => {
  initSettingsUI();
});

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    addMessage,
    updateLastBotMessage,
    getFallbackResponse,
    updateConnectionStatus,
    renderMarkdown,
    stripMarkdownForTTS,
    speakTextWithTypewriter,
    speakText,
    toggleTTS,
    toggleVoiceMode,
    initializeVoiceMode,
    handleVoiceInput,
    autoResizeTextarea,
    sendMessage,
    isValidUrl,
    handleUrlCommand,
    clearHistory,
    scrollToBottom,
    setUILoadingState,
    isUIDisabled,
    parseToolCalls,
    createToolSummaryUI,
    initializeLinkInterception,
    botResponses,
    ttsEnabled,
    voiceModeEnabled,
    isUILoading
  };
}