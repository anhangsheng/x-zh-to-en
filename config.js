(function (root) {
  const PROVIDER_PRESETS = [
    {
      id: 'qwen',
      label: '通义千问',
      fullLabel: '通义千问 (Qwen)',
      badge: 'Q',
      color: '#7c5cff',
      apiBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      defaultModel: 'qwen-plus',
      suggestedModels: ['qwen-plus', 'qwen-turbo', 'qwen-max', 'qwen3-235b-a22b'],
      keyPlaceholder: 'sk-...',
      hint: '阿里云百炼 OpenAI 兼容接口'
    },
    {
      id: 'deepseek',
      label: 'DeepSeek',
      fullLabel: 'DeepSeek',
      badge: 'D',
      color: '#4d6bfe',
      apiBaseUrl: 'https://api.deepseek.com/v1',
      defaultModel: 'deepseek-chat',
      suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
      keyPlaceholder: 'sk-...',
      hint: '官方高性价比接口'
    },
    {
      id: 'openai',
      label: 'OpenAI',
      fullLabel: 'OpenAI',
      badge: 'O',
      color: '#10a37f',
      apiBaseUrl: 'https://api.openai.com/v1',
      defaultModel: 'gpt-4o-mini',
      suggestedModels: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'],
      keyPlaceholder: 'sk-...',
      hint: 'OpenAI 官方接口'
    },
    {
      id: 'gemini',
      label: 'Gemini',
      fullLabel: 'Google Gemini',
      badge: 'G',
      color: '#4285f4',
      apiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      defaultModel: 'gemini-2.5-flash',
      suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
      keyPlaceholder: 'AIza...',
      hint: 'Google AI Studio 兼容端点'
    },
    {
      id: 'moonshot',
      label: 'Kimi',
      fullLabel: 'Kimi (Moonshot)',
      badge: 'K',
      color: '#0ea5e9',
      apiBaseUrl: 'https://api.moonshot.cn/v1',
      defaultModel: 'moonshot-v1-8k',
      suggestedModels: ['moonshot-v1-8k', 'kimi-latest'],
      keyPlaceholder: 'sk-...',
      hint: '月之暗面开放平台'
    },
    {
      id: 'zhipu',
      label: '智谱 GLM',
      fullLabel: '智谱 GLM',
      badge: 'Z',
      color: '#6366f1',
      apiBaseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      defaultModel: 'glm-4-flash',
      suggestedModels: ['glm-4-flash', 'glm-4-plus', 'glm-4-air'],
      keyPlaceholder: '输入智谱 API Key',
      hint: '智谱 AI 开放平台'
    },
    {
      id: 'custom',
      label: '自定义',
      fullLabel: '自定义兼容接口',
      badge: 'C',
      color: '#f59e0b',
      apiBaseUrl: '',
      defaultModel: '',
      suggestedModels: [],
      keyPlaceholder: '输入 API Key',
      hint: '支持硅基流动、OneAPI、NewAPI 等兼容端点'
    }
  ];

  const PRESET_MAP = Object.fromEntries(PROVIDER_PRESETS.map((item) => [item.id, item]));

  const TONE_OPTIONS = [
    {
      id: 'casual',
      label: '地道口语',
      desc: '自然真实，适合日常发推'
    },
    {
      id: 'professional',
      label: '专业简洁',
      desc: '适合观点输出与产品发布'
    },
    {
      id: 'tech',
      label: '极客技术',
      desc: 'Tech / Builder 社区风格'
    },
    {
      id: 'witty',
      label: '幽默风趣',
      desc: '轻松俏皮，更有网感'
    }
  ];

  function getPreset(providerId) {
    return PRESET_MAP[providerId] || PRESET_MAP.custom;
  }

  function createProfileId() {
    return `profile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function createProfileFromPreset(providerId = 'deepseek', overrides = {}) {
    const preset = getPreset(providerId);
    return {
      id: overrides.id || createProfileId(),
      name: (overrides.name || preset.label).trim(),
      provider: preset.id,
      apiBaseUrl: (overrides.apiBaseUrl ?? preset.apiBaseUrl).trim(),
      apiKey: (overrides.apiKey || '').trim(),
      model: (overrides.model ?? preset.defaultModel).trim()
    };
  }

  function sanitizeProfile(profile, index = 0) {
    const providerId = PRESET_MAP[profile?.provider] ? profile.provider : 'custom';
    const preset = getPreset(providerId);
    const model = (profile?.model || '').trim();
    const fallbackName = model ? `${preset.label} · ${model}` : preset.label;
    return {
      id: (profile?.id || '').trim() || `profile-${index + 1}`,
      name: (profile?.name || '').trim() || fallbackName,
      provider: providerId,
      apiBaseUrl: (profile?.apiBaseUrl || '').trim(),
      apiKey: (profile?.apiKey || '').trim(),
      model
    };
  }

  function normalizeConfig(raw) {
    const base = raw && typeof raw === 'object' ? raw : {};

    let profiles = [];
    if (Array.isArray(base.profiles) && base.profiles.length > 0) {
      profiles = base.profiles.map((item, idx) => sanitizeProfile(item, idx));
    } else if (base.apiBaseUrl || base.apiKey || base.model || base.preset) {
      const legacyProvider = PRESET_MAP[base.preset] ? base.preset : 'custom';
      const preset = getPreset(legacyProvider);
      profiles = [
        sanitizeProfile(
          {
            id: 'profile-default',
            name: preset.label,
            provider: legacyProvider,
            apiBaseUrl: base.apiBaseUrl || preset.apiBaseUrl,
            apiKey: base.apiKey || '',
            model: base.model || preset.defaultModel
          },
          0
        )
      ];
    } else {
      profiles = [createProfileFromPreset('deepseek', { id: 'profile-default' })];
    }

    const activeExists = profiles.some((p) => p.id === base.activeProfileId);
    const activeProfileId = activeExists ? base.activeProfileId : profiles[0].id;

    return {
      version: 2,
      activeProfileId,
      profiles,
      tone: TONE_OPTIONS.some((t) => t.id === base.tone) ? base.tone : 'casual',
      customInstruction: typeof base.customInstruction === 'string' ? base.customInstruction : '',
      enableShortcut: base.enableShortcut !== false
    };
  }

  // 扩展自身的 IndexedDB 只保留最近一次保存的配置，不同步到浏览器账号。
  function accessBackup(config) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('xZh2En', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('settings');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('settings', config ? 'readwrite' : 'readonly');
        const store = tx.objectStore('settings');
        const request = config ? store.put(config, 'latest') : store.get('latest');
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
        db.close();
      };
    });
  }

  async function loadConfig() {
    const { xZh2EnConfig: stored } = await chrome.storage.local.get('xZh2EnConfig');
    if (stored) return stored;

    const backup = await accessBackup();
    if (!backup) return null;

    // 读取备份期间其他窗口可能刚保存过配置。
    const latest = await chrome.storage.local.get('xZh2EnConfig');
    if (latest.xZh2EnConfig) return latest.xZh2EnConfig;
    await chrome.storage.local.set({ xZh2EnConfig: backup });
    return backup;
  }

  function getActiveProfile(config) {
    const normalized = normalizeConfig(config);
    return (
      normalized.profiles.find((p) => p.id === normalized.activeProfileId) ||
      normalized.profiles[0]
    );
  }

  root.XZh2EnConfig = {
    PROVIDER_PRESETS,
    TONE_OPTIONS,
    getPreset,
    createProfileId,
    createProfileFromPreset,
    loadConfig,
    saveBackup: accessBackup,
    normalizeConfig,
    getActiveProfile
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
