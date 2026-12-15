importScripts('config.js');

const { normalizeConfig, getActiveProfile, loadConfig, saveBackup } = globalThis.XZh2EnConfig;

// 在后台更新备份，关闭弹窗不会中断写入。首次升级时也要备份已有配置。
chrome.storage.onChanged.addListener((changes, area) => {
  const config = changes.xZh2EnConfig?.newValue;
  if (area === 'local' && config) {
    saveBackup(config).catch(() => console.warn('本地配置备份失败'));
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const config = await loadConfig();
    if (config) await saveBackup(config);
  } catch {
    console.warn('无法初始化本地配置备份');
  }
});

const TONE_INSTRUCTIONS = {
  casual: 'Use a natural, conversational, and idiomatic tone that sounds like a real person posting on X (Twitter). Keep it engaging and concise.',
  professional: 'Use a clear, polished, and professional tone suitable for thought leadership or business updates on X (Twitter).',
  tech: 'Use a crisp, builder/developer-friendly tone common in tech Twitter (X). Keep technical terms accurate and concise.',
  witty: 'Use a clever, slightly witty, and engaging social-media tone while staying faithful to the original meaning.'
};

function normalizeChatCompletionsUrl(baseUrl) {
  const trimmed = (baseUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return 'https://api.openai.com/v1/chat/completions';
  }
  if (trimmed.endsWith('/chat/completions')) {
    return trimmed;
  }
  return `${trimmed}/chat/completions`;
}

function buildSystemPrompt(config, fieldType = 'post') {
  const toneGuide = TONE_INSTRUCTIONS[config.tone] || TONE_INSTRUCTIONS.casual;
  const extra = (config.customInstruction || '').trim();

  if (fieldType === 'displayName') {
    return [
      'You are translating a user display name for an X (Twitter) profile into English.',
      'Rules:',
      '1. Output ONLY the translated/romanized English display name. No quotes, no explanations.',
      '2. If it is a Chinese personal name, romanize it naturally (e.g. "安汉生" -> "Hansheng An" or "An Hansheng"); if it contains descriptive words or nicknames, translate them naturally and concisely.',
      extra ? `3. Additional user preference: ${extra}` : ''
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (fieldType === 'bio') {
    return [
      'You are translating an X (Twitter) profile bio into natural, concise English.',
      toneGuide,
      'Rules:',
      '1. Output ONLY the translated English bio. No quotes, no explanations.',
      '2. Keep it punchy and idiomatic for a Twitter/X bio (e.g. "普通程序员，AI使用者。" -> "Just a regular programmer & AI user.").',
      '3. Preserve all @mentions, #hashtags, URLs, emojis, and line breaks.',
      extra ? `4. Additional user preference: ${extra}` : ''
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (fieldType === 'location') {
    return [
      'You are translating a location field for an X (Twitter) profile into standard English.',
      'Output ONLY the English location name (e.g. "北京" -> "Beijing", "中国上海" -> "Shanghai, China"). No quotes or explanations.'
    ].join('\n');
  }

  return [
    'You are an expert translator specializing in translating Chinese social media posts into natural English for X (Twitter).',
    toneGuide,
    'Rules:',
    '1. Output ONLY the translated English text. Do not include explanations, quotation marks around the whole post, or prefixes like "Translation:".',
    '2. Preserve all @mentions, #hashtags, URLs, cashtags ($TICKER), emojis, and intentional line breaks/paragraph structure.',
    '3. Keep the post concise and punchy so it fits naturally on X.',
    extra ? `4. Additional user preference: ${extra}` : ''
  ]
    .filter(Boolean)
    .join('\n');
}

async function getConfig() {
  return normalizeConfig(await loadConfig());
}

async function resolveRuntimeConfig(overrideConfig = null) {
  const storedConfig = await getConfig();
  if (!overrideConfig || typeof overrideConfig !== 'object') {
    const active = getActiveProfile(storedConfig);
    return {
      apiBaseUrl: active.apiBaseUrl,
      apiKey: active.apiKey,
      model: active.model,
      tone: storedConfig.tone,
      customInstruction: storedConfig.customInstruction
    };
  }

  if (Array.isArray(overrideConfig.profiles)) {
    const normalized = normalizeConfig(overrideConfig);
    const active = getActiveProfile(normalized);
    return {
      apiBaseUrl: active.apiBaseUrl,
      apiKey: active.apiKey,
      model: active.model,
      tone: normalized.tone,
      customInstruction: normalized.customInstruction
    };
  }

  return {
    apiBaseUrl: (overrideConfig.apiBaseUrl || '').trim(),
    apiKey: (overrideConfig.apiKey || '').trim(),
    model: (overrideConfig.model || '').trim(),
    tone: overrideConfig.tone || storedConfig.tone,
    customInstruction:
      typeof overrideConfig.customInstruction === 'string'
        ? overrideConfig.customInstruction
        : storedConfig.customInstruction
  };
}

async function callLlmTranslate(text, overrideConfig = null, fieldType = 'post') {
  const config = await resolveRuntimeConfig(overrideConfig);

  if (!config.apiKey) {
    throw new Error('请先点击浏览器右上角的插件图标，为当前模型配置 API Key。');
  }

  if (!config.apiBaseUrl) {
    throw new Error('当前模型未配置 API Base URL，请检查模型配置。');
  }

  const endpoint = normalizeChatCompletionsUrl(config.apiBaseUrl);
  const model = config.model || 'gpt-4o-mini';

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: buildSystemPrompt(config, fieldType) },
        { role: 'user', content: text }
      ]
    })
  });

  let data = null;
  try {
    data = await response.json();
  } catch {
    // 忽略非 JSON 响应体，下面统一按状态码报错
  }

  if (!response.ok) {
    const apiMsg = data?.error?.message || data?.message || `HTTP ${response.status}`;
    throw new Error(`翻译请求失败：${apiMsg}`);
  }

  const translated = data?.choices?.[0]?.message?.content?.trim();
  if (!translated) {
    throw new Error('大模型未返回有效翻译内容，请检查模型名称或接口返回格式。');
  }

  return translated;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'TRANSLATE') {
    callLlmTranslate(message.text, null, message.fieldType || 'post')
      .then((translatedText) => {
        sendResponse({ ok: true, translatedText });
      })
      .catch((error) => {
        sendResponse({ ok: false, error: error.message || '未知错误' });
      });
    return true;
  }

  if (message?.type === 'TEST_CONNECTION') {
    callLlmTranslate('今天天气不错，准备写点新代码。', message.config)
      .then((translatedText) => {
        sendResponse({ ok: true, translatedText });
      })
      .catch((error) => {
        sendResponse({ ok: false, error: error.message || '连接测试失败' });
      });
    return true;
  }

  return false;
});
