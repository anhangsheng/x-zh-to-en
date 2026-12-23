const {
  PROVIDER_PRESETS,
  TONE_OPTIONS,
  getPreset,
  createProfileId,
  loadConfig,
  normalizeConfig,
  getActiveProfile
} = globalThis.XZh2EnConfig;

let appConfig = null;
let editingProfileId = null;
let selectedProviderId = 'qwen';
let lastAutoName = '';
let instructionSaveTimer = null;
let statusClearTimer = null;

const els = {
  activePill: document.getElementById('activePill'),
  activePillText: document.getElementById('activePillText'),
  homeView: document.getElementById('homeView'),
  editorView: document.getElementById('editorView'),
  profileCount: document.getElementById('profileCount'),
  profileList: document.getElementById('profileList'),
  addProfileBtn: document.getElementById('addProfileBtn'),
  toneGrid: document.getElementById('toneGrid'),
  customInstruction: document.getElementById('customInstruction'),
  instructionSavedTag: document.getElementById('instructionSavedTag'),
  enableShortcut: document.getElementById('enableShortcut'),
  homeStatus: document.getElementById('homeStatus'),

  backBtn: document.getElementById('backBtn'),
  editorTitle: document.getElementById('editorTitle'),
  deleteProfileBtn: document.getElementById('deleteProfileBtn'),
  editorForm: document.getElementById('editorForm'),
  presetHint: document.getElementById('presetHint'),
  presetChips: document.getElementById('presetChips'),
  profileName: document.getElementById('profileName'),
  apiBaseUrl: document.getElementById('apiBaseUrl'),
  apiKey: document.getElementById('apiKey'),
  toggleKeyBtn: document.getElementById('toggleKeyBtn'),
  modelInput: document.getElementById('modelInput'),
  suggestedModels: document.getElementById('suggestedModels'),
  setAsActive: document.getElementById('setAsActive'),
  editorStatus: document.getElementById('editorStatus'),
  testBtn: document.getElementById('testBtn'),
  saveProfileBtn: document.getElementById('saveProfileBtn')
};

function setStatus(targetEl, message, type = 'info', autoClearMs = 0) {
  if (targetEl === els.homeStatus && statusClearTimer) {
    clearTimeout(statusClearTimer);
    statusClearTimer = null;
  }

  targetEl.textContent = message || '';
  targetEl.className = 'status';
  if (message) {
    targetEl.classList.add(`is-${type}`);
    if (targetEl === els.homeStatus && autoClearMs > 0) {
      statusClearTimer = setTimeout(() => {
        targetEl.textContent = '';
        targetEl.className = 'status';
      }, autoClearMs);
    }
  }
}

async function persistConfig() {
  await chrome.storage.local.set({ xZh2EnConfig: appConfig });
}

function updateActivePill() {
  const active = getActiveProfile(appConfig);
  const preset = getPreset(active.provider);
  const hasKey = Boolean(active.apiKey && active.apiKey.trim());

  els.activePill.classList.toggle('is-ready', hasKey);
  els.activePill.classList.toggle('is-missing', !hasKey);
  els.activePillText.textContent = hasKey ? active.name : `${active.name} · 缺 Key`;
  els.activePill.title = hasKey
    ? `当前使用：${active.name} (${active.model || preset.defaultModel || '未填模型'})`
    : `当前选中「${active.name}」，但尚未配置 API Key`;
}

function createSvgIcon(pathD) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '13');
  svg.setAttribute('height', '13');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', pathD);
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.6');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);
  return svg;
}

function renderProfileList() {
  els.profileList.textContent = '';
  els.profileCount.textContent = String(appConfig.profiles.length);

  appConfig.profiles.forEach((profile) => {
    const preset = getPreset(profile.provider);
    const isActive = profile.id === appConfig.activeProfileId;
    const hasKey = Boolean(profile.apiKey && profile.apiKey.trim());

    const card = document.createElement('div');
    card.className = `profile-card${isActive ? ' is-active' : ''}`;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(isActive));
    card.tabIndex = 0;

    const badge = document.createElement('div');
    badge.className = 'provider-badge';
    badge.style.setProperty('--provider-color', preset.color);
    badge.textContent = preset.badge;

    const info = document.createElement('div');
    info.className = 'profile-info';

    const topRow = document.createElement('div');
    topRow.className = 'profile-top';

    const nameEl = document.createElement('span');
    nameEl.className = 'profile-name';
    nameEl.textContent = profile.name;
    topRow.appendChild(nameEl);

    if (isActive) {
      const activeTag = document.createElement('span');
      activeTag.className = 'active-tag';
      activeTag.textContent = '使用中';
      topRow.appendChild(activeTag);
    }

    const metaRow = document.createElement('div');
    metaRow.className = 'profile-meta';

    const modelTag = document.createElement('span');
    modelTag.className = 'model-tag';
    modelTag.textContent = profile.model || '未指定模型';

    const keyTag = document.createElement('span');
    keyTag.className = `key-tag ${hasKey ? 'is-ok' : 'is-warn'}`;
    keyTag.textContent = hasKey ? '已就绪' : '待填 Key';

    metaRow.appendChild(modelTag);
    metaRow.appendChild(keyTag);

    info.appendChild(topRow);
    info.appendChild(metaRow);

    const ops = document.createElement('div');
    ops.className = 'profile-ops';

    const quickTestBtn = document.createElement('button');
    quickTestBtn.type = 'button';
    quickTestBtn.className = 'card-op-btn';
    quickTestBtn.title = '测试连接';
    quickTestBtn.setAttribute('aria-label', `测试 ${profile.name} 连接`);
    quickTestBtn.appendChild(createSvgIcon('M9.2 1.8L3.8 8.8H8L6.8 14.2L12.2 7.2H8L9.2 1.8Z'));
    quickTestBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      testProfileFromHome(profile, quickTestBtn);
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'card-op-btn';
    editBtn.title = '编辑配置';
    editBtn.setAttribute('aria-label', `编辑 ${profile.name}`);
    editBtn.appendChild(
      createSvgIcon('M11.4 2.4L13.6 4.6L5.2 13H3V10.8L11.4 2.4Z')
    );
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditor(profile.id);
    });

    ops.appendChild(quickTestBtn);
    ops.appendChild(editBtn);

    card.appendChild(badge);
    card.appendChild(info);
    card.appendChild(ops);

    const activate = async () => {
      if (appConfig.activeProfileId === profile.id) {
        return;
      }
      appConfig.activeProfileId = profile.id;
      await persistConfig();
      renderHome();
      const warning = hasKey ? '' : '（请记得先补全 API Key）';
      setStatus(
        els.homeStatus,
        `已切换翻译模型为「${profile.name}」${warning}`,
        hasKey ? 'success' : 'info',
        3200
      );
    };

    card.addEventListener('click', activate);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    });

    els.profileList.appendChild(card);
  });
}

function renderToneGrid() {
  els.toneGrid.textContent = '';

  TONE_OPTIONS.forEach((tone) => {
    const isSelected = appConfig.tone === tone.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tone-card${isSelected ? ' is-selected' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isSelected));

    const head = document.createElement('div');
    head.className = 'tone-card-head';

    const title = document.createElement('span');
    title.className = 'tone-name';
    title.textContent = tone.label;

    const check = document.createElement('span');
    check.className = 'tone-check';

    head.appendChild(title);
    head.appendChild(check);

    const desc = document.createElement('div');
    desc.className = 'tone-desc';
    desc.textContent = tone.desc;

    btn.appendChild(head);
    btn.appendChild(desc);

    btn.addEventListener('click', async () => {
      if (appConfig.tone === tone.id) {
        return;
      }
      appConfig.tone = tone.id;
      await persistConfig();
      renderToneGrid();
      setStatus(els.homeStatus, `已切换语气为「${tone.label}」`, 'success', 2400);
    });

    els.toneGrid.appendChild(btn);
  });
}

function renderHome() {
  updateActivePill();
  renderProfileList();
  renderToneGrid();
  els.customInstruction.value = appConfig.customInstruction || '';
  els.enableShortcut.checked = appConfig.enableShortcut !== false;
}

async function testProfileFromHome(profile, btnEl) {
  if (!profile.apiKey || !profile.apiKey.trim()) {
    setStatus(
      els.homeStatus,
      `「${profile.name}」还没有填写 API Key，请点右侧编辑图标填写。`,
      'error',
      4500
    );
    return;
  }

  btnEl.disabled = true;
  btnEl.classList.add('is-loading');
  setStatus(els.homeStatus, `正在测试「${profile.name}」连接...`, 'info');

  try {
    const response = await chrome.runtime.sendMessage({
      type: 'TEST_CONNECTION',
      config: {
        apiBaseUrl: profile.apiBaseUrl,
        apiKey: profile.apiKey,
        model: profile.model,
        tone: appConfig.tone,
        customInstruction: appConfig.customInstruction
      }
    });

    if (!response?.ok) {
      throw new Error(response?.error || '连接失败');
    }

    setStatus(
      els.homeStatus,
      `「${profile.name}」连接成功！示例译文：${response.translatedText}`,
      'success',
      6000
    );
  } catch (err) {
    setStatus(els.homeStatus, err.message || '连接失败，请检查配置。', 'error', 6000);
  } finally {
    btnEl.disabled = false;
    btnEl.classList.remove('is-loading');
  }
}

function showView(viewName) {
  const isEditor = viewName === 'editor';
  els.homeView.classList.toggle('is-hidden', isEditor);
  els.homeView.setAttribute('aria-hidden', String(isEditor));
  els.editorView.classList.toggle('is-hidden', !isEditor);
  els.editorView.setAttribute('aria-hidden', String(!isEditor));
}

function renderPresetChips() {
  els.presetChips.textContent = '';

  PROVIDER_PRESETS.forEach((preset) => {
    const isSelected = selectedProviderId === preset.id;
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `preset-chip${isSelected ? ' is-selected' : ''}`;

    const dot = document.createElement('span');
    dot.className = 'preset-dot';
    dot.style.backgroundColor = preset.color;

    const label = document.createElement('span');
    label.textContent = preset.label;

    chip.appendChild(dot);
    chip.appendChild(label);

    chip.addEventListener('click', () => {
      applyPresetSelection(preset.id);
    });

    els.presetChips.appendChild(chip);
  });

  const activePreset = getPreset(selectedProviderId);
  els.presetHint.textContent = activePreset.hint || '';
  els.apiKey.placeholder = activePreset.keyPlaceholder || 'sk-...';
  els.apiBaseUrl.placeholder = activePreset.apiBaseUrl || 'https://your-api.example.com/v1';
  els.modelInput.placeholder = activePreset.defaultModel || '输入模型名称';
}

function renderSuggestedModels() {
  els.suggestedModels.textContent = '';
  const preset = getPreset(selectedProviderId);
  const models = preset.suggestedModels || [];

  if (models.length === 0) {
    els.suggestedModels.classList.add('is-empty');
    return;
  }

  els.suggestedModels.classList.remove('is-empty');
  const currentModel = els.modelInput.value.trim();

  models.forEach((modelName) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `model-chip${currentModel === modelName ? ' is-selected' : ''}`;
    chip.textContent = modelName;
    chip.addEventListener('click', () => {
      els.modelInput.value = modelName;
      renderSuggestedModels();
    });
    els.suggestedModels.appendChild(chip);
  });
}

function applyPresetSelection(providerId) {
  const previousPreset = getPreset(selectedProviderId);
  selectedProviderId = providerId;
  const nextPreset = getPreset(providerId);

  const currentName = els.profileName.value.trim();
  if (!currentName || currentName === lastAutoName || currentName === previousPreset.label) {
    els.profileName.value = nextPreset.label;
    lastAutoName = nextPreset.label;
  }

  if (nextPreset.apiBaseUrl) {
    els.apiBaseUrl.value = nextPreset.apiBaseUrl;
  } else if (!editingProfileId) {
    els.apiBaseUrl.value = '';
  }

  if (nextPreset.defaultModel) {
    els.modelInput.value = nextPreset.defaultModel;
  } else if (!editingProfileId) {
    els.modelInput.value = '';
  }

  renderPresetChips();
  renderSuggestedModels();
  setStatus(els.editorStatus, '');
}

function updateKeyVisibilityUI(visible) {
  els.apiKey.type = visible ? 'text' : 'password';
  els.toggleKeyBtn.classList.toggle('is-visible', visible);
  els.toggleKeyBtn.setAttribute('aria-pressed', String(visible));
  const label = visible ? '隐藏 API Key' : '显示 API Key';
  els.toggleKeyBtn.title = label;
  els.toggleKeyBtn.setAttribute('aria-label', label);
}

function openEditor(profileId = null) {
  editingProfileId = profileId;
  setStatus(els.editorStatus, '');
  updateKeyVisibilityUI(false);

  if (profileId) {
    const target = appConfig.profiles.find((p) => p.id === profileId);
    if (!target) {
      return;
    }
    const preset = getPreset(target.provider);
    selectedProviderId = preset.id;
    lastAutoName = preset.label;

    els.editorTitle.textContent = '编辑模型配置';
    els.profileName.value = target.name;
    els.apiBaseUrl.value = target.apiBaseUrl;
    els.apiKey.value = target.apiKey;
    els.modelInput.value = target.model;
    els.setAsActive.checked = appConfig.activeProfileId === target.id;
    els.deleteProfileBtn.classList.toggle('is-hidden', appConfig.profiles.length <= 1);
  } else {
    const hasQwen = appConfig.profiles.some((p) => p.provider === 'qwen');
    const defaultProvider = hasQwen ? 'openai' : 'qwen';
    const preset = getPreset(defaultProvider);
    selectedProviderId = preset.id;
    lastAutoName = preset.label;

    els.editorTitle.textContent = '新增模型配置';
    els.profileName.value = preset.label;
    els.apiBaseUrl.value = preset.apiBaseUrl;
    els.apiKey.value = '';
    els.modelInput.value = preset.defaultModel;
    els.setAsActive.checked = true;
    els.deleteProfileBtn.classList.add('is-hidden');
  }

  renderPresetChips();
  renderSuggestedModels();
  showView('editor');
}

function closeEditor() {
  editingProfileId = null;
  showView('home');
  renderHome();
}

els.homeView.inert = true;
document.addEventListener('DOMContentLoaded', async () => {
  try {
    const stored = await loadConfig();
    appConfig = normalizeConfig(stored);
    if (stored && stored.version !== 2) {
      await persistConfig();
    }
    renderHome();
    els.homeView.inert = false;
  } catch {
    els.activePillText.textContent = '读取失败';
    setStatus(els.homeStatus, '暂时无法读取配置，请重新打开插件。原配置未被覆盖。', 'error');
  }
});

els.addProfileBtn.addEventListener('click', () => {
  openEditor(null);
});

els.backBtn.addEventListener('click', () => {
  closeEditor();
});

els.toggleKeyBtn.addEventListener('click', () => {
  updateKeyVisibilityUI(els.apiKey.type === 'password');
});

els.modelInput.addEventListener('input', () => {
  renderSuggestedModels();
});

els.customInstruction.addEventListener('input', () => {
  els.instructionSavedTag.textContent = '输入中...';
  els.instructionSavedTag.classList.remove('is-saved');
  if (instructionSaveTimer) {
    clearTimeout(instructionSaveTimer);
  }
  instructionSaveTimer = setTimeout(async () => {
    appConfig.customInstruction = els.customInstruction.value.trim();
    await persistConfig();
    els.instructionSavedTag.textContent = '已自动保存';
    els.instructionSavedTag.classList.add('is-saved');
  }, 450);
});

els.customInstruction.addEventListener('blur', async () => {
  if (instructionSaveTimer) {
    clearTimeout(instructionSaveTimer);
    instructionSaveTimer = null;
  }
  const nextVal = els.customInstruction.value.trim();
  if (nextVal !== appConfig.customInstruction) {
    appConfig.customInstruction = nextVal;
    await persistConfig();
    els.instructionSavedTag.textContent = '已自动保存';
    els.instructionSavedTag.classList.add('is-saved');
  }
});

els.enableShortcut.addEventListener('change', async () => {
  appConfig.enableShortcut = els.enableShortcut.checked;
  await persistConfig();
  setStatus(
    els.homeStatus,
    appConfig.enableShortcut ? '已开启快捷键翻译' : '已关闭快捷键翻译',
    'info',
    2200
  );
});

els.deleteProfileBtn.addEventListener('click', async () => {
  if (!editingProfileId || appConfig.profiles.length <= 1) {
    return;
  }

  const target = appConfig.profiles.find((p) => p.id === editingProfileId);
  appConfig.profiles = appConfig.profiles.filter((p) => p.id !== editingProfileId);

  if (appConfig.activeProfileId === editingProfileId) {
    appConfig.activeProfileId = appConfig.profiles[0].id;
  }

  await persistConfig();
  closeEditor();
  setStatus(
    els.homeStatus,
    `已删除配置「${target?.name || '模型'}」`,
    'info',
    2800
  );
});

els.testBtn.addEventListener('click', async () => {
  const apiBaseUrl = els.apiBaseUrl.value.trim();
  const apiKey = els.apiKey.value.trim();
  const model = els.modelInput.value.trim();

  if (!apiBaseUrl) {
    setStatus(els.editorStatus, '请先填写 API Base URL。', 'error');
    return;
  }

  if (!apiKey) {
    setStatus(els.editorStatus, '请先填写 API Key 再测试连接。', 'error');
    return;
  }

  if (!model) {
    setStatus(els.editorStatus, '请先填写模型名称 (Model)。', 'error');
    return;
  }

  els.testBtn.disabled = true;
  els.saveProfileBtn.disabled = true;
  setStatus(els.editorStatus, '正在测试连接并试译示例句子...', 'info');

  try {
    const response = await chrome.runtime.sendMessage({
      type: 'TEST_CONNECTION',
      config: {
        apiBaseUrl,
        apiKey,
        model,
        tone: appConfig.tone,
        customInstruction: appConfig.customInstruction
      }
    });

    if (!response?.ok) {
      throw new Error(response?.error || '连接失败');
    }

    setStatus(els.editorStatus, `连接成功！示例译文：${response.translatedText}`, 'success');
  } catch (err) {
    setStatus(els.editorStatus, err.message || '连接失败，请检查配置。', 'error');
  } finally {
    els.testBtn.disabled = false;
    els.saveProfileBtn.disabled = false;
  }
});

els.editorForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const preset = getPreset(selectedProviderId);
  const name = els.profileName.value.trim() || preset.label;
  const apiBaseUrl = els.apiBaseUrl.value.trim();
  const apiKey = els.apiKey.value.trim();
  const model = els.modelInput.value.trim();

  if (!apiBaseUrl || !model) {
    setStatus(els.editorStatus, '请填写完整的 API Base URL 和模型名称。', 'error');
    return;
  }

  let savedId = editingProfileId;
  if (editingProfileId) {
    appConfig.profiles = appConfig.profiles.map((p) =>
      p.id === editingProfileId
        ? {
            ...p,
            name,
            provider: selectedProviderId,
            apiBaseUrl,
            apiKey,
            model
          }
        : p
    );
  } else {
    savedId = createProfileId();
    appConfig.profiles.push({
      id: savedId,
      name,
      provider: selectedProviderId,
      apiBaseUrl,
      apiKey,
      model
    });
  }

  if (els.setAsActive.checked) {
    appConfig.activeProfileId = savedId;
  }

  await persistConfig();
  closeEditor();
  setStatus(
    els.homeStatus,
    els.setAsActive.checked ? `已保存并启用「${name}」` : `已保存配置「${name}」`,
    'success',
    3200
  );
});
