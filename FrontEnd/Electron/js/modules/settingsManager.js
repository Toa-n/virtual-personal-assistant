// Settings Manager Module
export class SettingsManager {
  constructor(messageDisplay) {
    this.messageDisplay = messageDisplay;
    this.currentConfig = null;
    this.settingsSaving = false;
    this.WELCOME_FLAG_KEY = 'vpa_welcome_dismissed';
  }

  async fetchConfig() {
    try {
      const r = await fetch('http://localhost:8000/api/get_config');
      if (!r.ok) throw new Error(await r.text());
      this.currentConfig = await r.json();
      this.applyConfigToForm();
    } catch (e) {
      this.setSettingsStatus('Load failed: ' + e.message, true, 4000);
    }
  }

  clearMcpList() {
    const list = document.getElementById('mcp-servers-list');
    if (list) list.innerHTML = '';
  }

  escapeHtml(s) {
    return (s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
  }

  addMcpRow(name = '', url = '') {
    const list = document.getElementById('mcp-servers-list');
    if (!list) return;
    const row = document.createElement('div');
    row.className = 'mcp-row';
    row.innerHTML = `
      <input type="text" class="mcp-name" placeholder="name" value="${this.escapeHtml(name)}" title="Server name">
      <input type="text" class="mcp-url" placeholder="https://server.example/api" value="${this.escapeHtml(url)}" title="Server URL">
      <button type="button" class="mcp-remove-btn" title="Remove">×</button>
    `;
    row.querySelector('.mcp-remove-btn').addEventListener('click', () => row.remove());
    list.appendChild(row);
  }

  renderMcpServers(mcpObj) {
    this.clearMcpList();
    const entries = Object.entries(mcpObj || {});
    if (!entries.length) {
      this.addMcpRow();
      return;
    }
    entries.forEach(([name, val]) => {
      let url = '';
      if (typeof val === 'string') url = val;
      else if (val && typeof val === 'object') {
        url = val.url || val.command || '';
      }
      this.addMcpRow(name, url);
    });
  }

  collectMcpServers() {
    const list = document.getElementById('mcp-servers-list');
    if (!list) return {};
    const result = {};
    list.querySelectorAll('.mcp-row').forEach(r => {
      const name = (r.querySelector('.mcp-name')?.value || '').trim();
      const url = (r.querySelector('.mcp-url')?.value || '').trim();
      if (!name || !url) return;
      result[name] = url;
    });
    return result;
  }

  initMcpAddButton() {
    const addBtn = document.getElementById('mcp-add-btn');
    if (addBtn && !addBtn._bound) {
      addBtn._bound = true;
      addBtn.addEventListener('click', () => this.addMcpRow());
    }
  }

  applyConfigToForm() {
    if (!this.currentConfig) return;
    const llm = document.getElementById('llm-url');
    if (llm) llm.value = this.currentConfig.llm_url || '';
    const apiKey = document.getElementById('api-key');
    if (apiKey) apiKey.value = this.currentConfig.api_key || '';
    const limit = document.getElementById('tool-call-limit');
    if (limit) limit.value = this.currentConfig.tool_call_limit ?? 3;
    this.renderMcpServers(this.currentConfig.mcp_servers || {});
    this.setSettingsStatus('');
  }

  collectFormConfig() {
    const llmUrl = document.getElementById('llm-url').value.trim();
    const apiKey = document.getElementById('api-key').value.trim();
    const toolLimit = Number(document.getElementById('tool-call-limit').value);
    return {
      llm_url: llmUrl,
      api_key: apiKey,
      tool_call_limit: isNaN(toolLimit) ? 3 : toolLimit,
      mcp_servers: this.collectMcpServers()
    };
  }

  configsEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  setSettingsStatus(msg, isError = false, timeoutMs) {
    const el = document.getElementById('settings-status');
    if (!el) return;
    el.textContent = msg;
    el.style.color = isError ? '#b91c1c' : '#2563eb';
    if (timeoutMs) setTimeout(() => {
      if (el.textContent === msg) el.textContent = '';
    }, timeoutMs);
  }

  async saveSettingsIfChanged() {
    if (!this.currentConfig) return;
    const newCfg = this.collectFormConfig();
    if (!newCfg) return;
    if (this.configsEqual(newCfg, {
      llm_url: this.currentConfig.llm_url || '',
      api_key: this.currentConfig.api_key || '',
      tool_call_limit: this.currentConfig.tool_call_limit,
      mcp_servers: this.currentConfig.mcp_servers || {}
    })) return;
    this.setSettingsStatus('Saving...');
    const r = await fetch('http://localhost:8000/api/set_config', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify(newCfg)
    });
    if (!r.ok) throw new Error(await r.text());
    await this.fetchConfig();
    this.setSettingsStatus('Saved', false, 2000);
    this.messageDisplay.addMessage('Configuration updated.', false, 'System');
  }

  openSettings() {
    const modal = document.getElementById('settings-modal');
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden','false');
    document.body.style.overflow = 'hidden';
    this.fetchConfig();
  }

  async closeSettings() {
    const modal = document.getElementById('settings-modal');
    if (!modal || modal.classList.contains('hidden')) return;

    if (this.settingsSaving) return;
    if (typeof this.currentConfig === 'object' && this.currentConfig !== null) {
      try {
        this.settingsSaving = true;
        await this.saveSettingsIfChanged();
      } catch (e) {
        console.error('[Settings] Save failed (closing anyway):', e);
        this.setSettingsStatus('Save failed (closed): ' + e.message, true, 5000);
        this.messageDisplay.addMessage('Settings save failed; changes may not be applied.', false, 'System');
      } finally {
        this.settingsSaving = false;
      }
    } else {
      this.messageDisplay.addMessage('Settings closed (config not loaded).', false, 'System');
    }

    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden','true');
    document.body.style.overflow = '';
    setTimeout(() => this.setSettingsStatus(''), 1500);
  }

  initSettingsUI() {
    const btn = document.getElementById('settings-btn');
    const closeBtn = document.getElementById('settings-close');
    const saveBtn = document.getElementById('settings-save');
    const modal = document.getElementById('settings-modal');

    if (btn) btn.addEventListener('click', () => this.openSettings());
    if (closeBtn) closeBtn.addEventListener('click', () => this.closeSettings());
    if (saveBtn) saveBtn.addEventListener('click', () => this.closeSettings());
    this.initMcpAddButton();

    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this.closeSettings();
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.classList.contains('hidden')) this.closeSettings();
    });
  }

  async clearHistory() {
    try {
      const response = await fetch('http://localhost:8000/api/clearhistory', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        }
      });

      if (response.ok) {
        const messagesContainer = document.getElementById('messages');
        if (messagesContainer) {
          messagesContainer.innerHTML = '';
        }
        
        this.messageDisplay.addMessage('History cleared successfully', false, 'System');
        return true;
      } else {
        const errorData = await response.json();
        const errorMsg = `Failed to clear history: ${errorData.message || 'Unknown error'}`;
        this.messageDisplay.addMessage(errorMsg, false, 'System');
        return false;
      }
    } catch (error) {
      console.error('Clear history error:', error);
      const errorMsg = `Error clearing history: ${error.message}`;
      this.messageDisplay.addMessage(errorMsg, false, 'System');
      return false;
    }
  }
}
