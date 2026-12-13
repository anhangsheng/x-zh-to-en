const PRESETS = {
  deepseek: {
    apiBaseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat'
  },
  openai: {
    apiBaseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini'
  },
  gemini: {
    apiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash'
  }
};

const DEFAULT_CONFIG = {
  preset: 'deepseek',
  apiBaseUrl: PRESETS.deepseek.apiBaseUrl,
  apiKey: '',
  model: PRESETS.deepseek.model,
  tone: 'casual',
  customInstruction: '',
  enableShortcut: true
};

const els = {
  form: document.getElementById('settings-form'),
  preset: document.getElementById('preset'),
  apiBaseUrl: document.getElementById('apiBaseUrl'),
  apiKey: document.getElementById('apiKey'),
  toggleKey: document.getElementById('toggleKey'),
  model: document.getElementById('model'),
  tone: document.getElementById('tone'),
  customInstruction: document.getElementById('customInstruction'),
  enableShortcut: document.getElementById('enableShortcut'),
  status: document.getElementById('status'),
  testBtn: document.getElementById('testBtn'),
  saveBtn: document.getElementById('saveBtn')
};

function setStatus(message, type = 'info') {
  els.status.textContent = message;
  els.status.className = 'status';
  if (message) {
    els.status.classList.add(`is-${type}`);
  }
}

function readFormConfig() {
  return {
    preset: els.preset.value,
    apiBaseUrl: els.apiBaseUrl.value.trim(),
    apiKey: els.apiKey.value.trim(),
    model: els.model.value.trim(),
    tone: els.tone.value,
    customInstruction: els.customInstruction.value.trim(),
    enableShortcut: els.enableShortcut.checked
  };
}

function applyConfigToForm(config) {
  els.preset.value = config.preset || 'deepseek';
  els.apiBaseUrl.value = config.apiBaseUrl || '';
  els.apiKey.value = config.apiKey || '';
  els.model.value = config.model || '';
  els.tone.value = config.tone || 'casual';
  els.customInstruction.value = config.customInstruction || '';
  els.enableShortcut.checked = config.enableShortcut !== false;
}

document.addEventListener('DOMContentLoaded', async () => {
  const res = await chrome.storage.local.get('xZh2EnConfig');
  const config = { ...DEFAULT_CONFIG, ...(res.xZh2EnConfig || {}) };
  applyConfigToForm(config);
});

els.preset.addEventListener('change', () => {
  const preset = PRESETS[els.preset.value];
  if (preset) {
    els.apiBaseUrl.value = preset.apiBaseUrl;
    els.model.value = preset.model;
  }
  setStatus('');
});

els.toggleKey.addEventListener('click', () => {
  const isPassword = els.apiKey.type === 'password';
  els.apiKey.type = isPassword ? 'text' : 'password';
  els.toggleKey.textContent = isPassword ? '隐藏' : '显示';
});

els.form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const config = readFormConfig();

  await chrome.storage.local.set({ xZh2EnConfig: config });
  setStatus('设置已保存！现在可以在 X 发帖框中使用了。', 'success');
});

els.testBtn.addEventListener('click', async () => {
  const config = readFormConfig();
  if (!config.apiKey) {
    setStatus('请先填写 API Key 再测试连接。', 'error');
    return;
  }

  els.testBtn.disabled = true;
  els.saveBtn.disabled = true;
  setStatus('正在测试连接并试译示例句子...', 'info');

  try {
    const response = await chrome.runtime.sendMessage({
      type: 'TEST_CONNECTION',
      config
    });

    if (!response?.ok) {
      throw new Error(response?.error || '连接失败');
    }

    setStatus(`连接成功！示例译文：${response.translatedText}`, 'success');
  } catch (err) {
    setStatus(err.message || '连接失败，请检查配置。', 'error');
  } finally {
    els.testBtn.disabled = false;
    els.saveBtn.disabled = false;
  }
});
