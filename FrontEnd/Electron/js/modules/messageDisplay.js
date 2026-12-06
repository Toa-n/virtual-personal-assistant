// Message Display Module
export class MessageDisplay {
  constructor() {
    this.botResponses = [
      "The Server is currently not connected. Please try again when you have a connection.",
      `# Welcome to My Project

This is a **bold statement** about something *really important*.

- First item in a list
- Second item with \`inline code\` example`
    ];
  }

  addMessage(text, isUser, modelInfo = null, isLoading = false, toolsCalled = null) {
    const messagesContainer = document.getElementById('messages');
    if (!messagesContainer) return;

    const messageDiv = document.createElement('div');
    messageDiv.classList.add('message');
    
    const isSystemMessage = !isUser && modelInfo === 'System';
    
    if (isSystemMessage) {
      messageDiv.classList.add('system-message');
    } else {
      messageDiv.classList.add(isUser ? 'user-message' : 'bot-message');
    }

    const messageContent = document.createElement('div');
    messageContent.classList.add('message-content');
    
    if (isLoading) {
      const typingIndicator = document.createElement('div');
      typingIndicator.classList.add('typing-indicator');
      typingIndicator.innerHTML = '<div class="dot"></div><div class="dot"></div><div class="dot"></div>';
      messageContent.appendChild(typingIndicator);
    } else {
      if (!isUser && text.trim()) {
        messageContent.innerHTML = this.renderMarkdown(text);
        
        if (toolsCalled && toolsCalled.length > 0) {
          const toolSummaryUI = this.createToolSummaryUI(toolsCalled);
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
    this.scrollToBottom();
  }

  updateLastBotMessage(text, toolsCalled = null) {
    const botMessages = document.querySelectorAll('.bot-message');
    if (botMessages.length > 0) {
      const lastBotMessage = botMessages[botMessages.length - 1];
      const messageContent = lastBotMessage.querySelector('.message-content');
      
      if (!messageContent) return;
      
      const typingIndicator = messageContent.querySelector('.typing-indicator');
      if (typingIndicator) {
        typingIndicator.remove();
      }
      
      messageContent.innerHTML = this.renderMarkdown(text);
      
      if (toolsCalled && toolsCalled.length > 0) {
        const existingToolSummary = lastBotMessage.querySelector('.tool-summary-container');
        if (existingToolSummary) {
          existingToolSummary.remove();
        }
        
        const toolSummaryUI = this.createToolSummaryUI(toolsCalled);
        if (toolSummaryUI) {
          lastBotMessage.appendChild(toolSummaryUI);
        }
      }
      
      this.scrollToBottom();
    }
  }

  scrollToBottom() {
    const messagesArea = document.getElementById('messages');
    if (messagesArea) {
      messagesArea.scrollTo({
        top: messagesArea.scrollHeight,
        behavior: 'smooth'
      });
    }
  }

  getFallbackResponse() {
    return this.botResponses[Math.floor(Math.random() * this.botResponses.length)];
  }

  renderMarkdown(text) {
    if (typeof marked === 'undefined') {
      console.warn('Marked library not loaded, showing plain text');
      return text;
    }
    
    try {
      const rawHtml = marked.parse(text);
      return typeof DOMPurify !== 'undefined' 
        ? DOMPurify.sanitize(rawHtml)
        : rawHtml;
    } catch (error) {
      console.error('Markdown parsing error:', error);
      return text;
    }
  }

  stripMarkdownForTTS(text) {
    if (typeof marked === 'undefined') {
      return text;
    }
    
    try {
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = marked.parse(text);
      return tempDiv.textContent || tempDiv.innerText || text;
    } catch (error) {
      console.error('Markdown stripping error:', error);
      return text;
    }
  }


  createToolSummaryUI(toolCalls) {
    if (!toolCalls || toolCalls.length === 0) return null;
    
    const container = document.createElement('div');
    container.className = 'tool-summary-container';
    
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
    
    const content = document.createElement('div');
    content.className = 'tool-summary-content';
    
    toolCalls.forEach(toolCall => {
      const toolDiv = document.createElement('div');
      toolDiv.className = 'tool-call';
      
      const nameSpan = document.createElement('span');
      nameSpan.className = 'tool-name';
      
      // Handle different possible formats of tool call data
      let toolName, toolParams;
      if (typeof toolCall === 'string') {
        // If it's a string, treat it as just the tool name
        toolName = toolCall;
        toolParams = {};
      } else if (toolCall && typeof toolCall === 'object') {
        // If it's an object, extract name and parameters
        toolName = toolCall.name || toolCall.tool_name || toolCall.function || String(toolCall);
        toolParams = toolCall.parameters || toolCall.params || toolCall.arguments || {};
      } else {
        // Fallback
        toolName = String(toolCall);
        toolParams = {};
      }
      
      nameSpan.textContent = toolName;
      toolDiv.appendChild(nameSpan);
      
      if (toolParams && Object.keys(toolParams).length > 0) {
        const paramsSpan = document.createElement('span');
        paramsSpan.className = 'tool-params';
        paramsSpan.textContent = '(';
        
        const paramEntries = Object.entries(toolParams);
        paramEntries.forEach(([key, value], index) => {
          const keySpan = document.createElement('span');
          keySpan.className = 'tool-param-key';
          keySpan.textContent = key;
          
          const equalSpan = document.createElement('span');
          equalSpan.textContent = '=';
          
          const valueSpan = document.createElement('span');
          valueSpan.className = 'tool-param-value';
          valueSpan.textContent = typeof value === 'object' ? JSON.stringify(value) : String(value);
          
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
    
    header.addEventListener('click', () => {
      container.classList.toggle('expanded');
    });
    
    container.appendChild(header);
    container.appendChild(content);
    
    return container;
  }
}