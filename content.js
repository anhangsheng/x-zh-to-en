(() => {
  const POST_EDITOR_SELECTOR = 'div[data-testid^="tweetTextarea_"][contenteditable="true"]';
  const PROFILE_FIELD_SELECTOR = 'input[name="displayName"], textarea[name="description"], input[name="location"]';
  const TOOLBAR_SELECTOR = '[data-testid="toolBar"]';
  const ALLOWED_INPUT_TYPES = new Set(['', 'text', 'search']);

  const editorStateMap = new WeakMap();
  let enableShortcut = true;
  let toastTimer = null;

  // 通用输入框使用的全局浮动翻译条
  let floatingBar = null;
  let floatingTranslateBtn = null;
  let floatingUndoBtn = null;
  let activeFloatingTarget = null;
  let hideFloatingTimer = null;

  // 同步快捷键开关配置
  chrome.storage.local.get('xZh2EnConfig', (res) => {
    if (res?.xZh2EnConfig && typeof res.xZh2EnConfig.enableShortcut === 'boolean') {
      enableShortcut = res.xZh2EnConfig.enableShortcut;
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.xZh2EnConfig?.newValue) {
      const next = changes.xZh2EnConfig.newValue;
      if (typeof next.enableShortcut === 'boolean') {
        enableShortcut = next.enableShortcut;
      }
    }
  });

  function showToast(message, isError = false) {
    let toast = document.getElementById('x-zh2en-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'x-zh2en-toast';
      toast.className = 'x-zh2en-toast';
      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.classList.toggle('is-error', isError);
    toast.classList.add('is-visible');

    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(() => {
      toast.classList.remove('is-visible');
    }, isError ? 3600 : 2200);
  }

  function isInputOrTextarea(el) {
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';
  }

  function isSupportedGenericEditable(el) {
    if (!el || !(el instanceof HTMLElement)) {
      return false;
    }
    if (el.closest('#x-zh2en-floating-bar')) {
      return false;
    }
    if (el.matches(POST_EDITOR_SELECTOR) || el.matches(PROFILE_FIELD_SELECTOR)) {
      return false;
    }
    if (el.tagName === 'TEXTAREA') {
      return !el.readOnly && !el.disabled;
    }
    if (el.tagName === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      return ALLOWED_INPUT_TYPES.has(type) && !el.readOnly && !el.disabled;
    }
    if (el.isContentEditable) {
      return true;
    }
    return false;
  }

  function findEditableFromElement(el) {
    if (!el || !(el instanceof HTMLElement)) {
      return null;
    }
    const postOrProfile = el.closest(`${POST_EDITOR_SELECTOR}, ${PROFILE_FIELD_SELECTOR}`);
    if (postOrProfile) {
      return postOrProfile;
    }
    if (isSupportedGenericEditable(el)) {
      return el;
    }
    const ce = el.closest('[contenteditable="true"], [contenteditable=""]');
    if (ce && isSupportedGenericEditable(ce)) {
      return ce;
    }
    return null;
  }

  function getFieldType(el) {
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      if (el.name === 'displayName') {
        return 'displayName';
      }
      if (el.name === 'description') {
        return 'bio';
      }
      if (el.name === 'location') {
        return 'location';
      }
    }
    return 'post';
  }

  function getEditorText(editor) {
    if (isInputOrTextarea(editor)) {
      return (editor.value || '').trim();
    }
    return (editor.innerText || '')
      .replace(/\u200B/g, '')
      .replace(/\uFEFF/g, '')
      .trim();
  }

  function replaceInputOrTextareaText(field, newText) {
    field.focus();
    const proto = field.tagName === 'TEXTAREA'
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (nativeSetter) {
      nativeSetter.call(field, newText);
    } else {
      field.value = newText;
    }
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function waitMs(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isDraftJsEditor(editor) {
    return Boolean(
      editor.matches(POST_EDITOR_SELECTOR) ||
      editor.querySelector('[data-contents="true"], [data-offset-key], [data-text="true"]')
    );
  }

  function selectAllInsideDraftEditor(editor) {
    // 查找所有 Draft.js 叶子内容节点（文本、空行 br 或 emoji img）
    const leafNodes = editor.querySelectorAll('[data-text="true"], [data-offset-key] img');
    const selection = window.getSelection();
    const range = document.createRange();

    if (leafNodes.length > 0) {
      const firstEl = leafNodes[0];
      const lastEl = leafNodes[leafNodes.length - 1];

      if (firstEl.firstChild && firstEl.firstChild.nodeType === Node.TEXT_NODE) {
        range.setStart(firstEl.firstChild, 0);
      } else {
        const parent = firstEl.parentNode || editor;
        const idx = Array.prototype.indexOf.call(parent.childNodes, firstEl);
        range.setStart(parent, Math.max(0, idx));
      }

      if (lastEl.lastChild && lastEl.lastChild.nodeType === Node.TEXT_NODE) {
        range.setEnd(lastEl.lastChild, lastEl.lastChild.textContent.length);
      } else {
        const parent = lastEl.parentNode || editor;
        const idx = Array.prototype.indexOf.call(parent.childNodes, lastEl);
        range.setEnd(parent, idx >= 0 ? idx + 1 : parent.childNodes.length);
      }
    } else {
      range.selectNodeContents(editor);
    }

    selection.removeAllRanges();
    selection.addRange(range);
    editor.dispatchEvent(new Event('select', { bubbles: true }));
    document.dispatchEvent(new Event('selectionchange'));
  }

  function selectAllGeneric(editor) {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    selection.removeAllRanges();
    selection.addRange(range);
    try {
      document.execCommand('selectAll', false, null);
    } catch {
      // 忽略部分环境下的 execCommand 异常
    }
    editor.dispatchEvent(new Event('select', { bubbles: true }));
    document.dispatchEvent(new Event('selectionchange'));
  }

  async function replaceEditorText(editor, newText) {
    if (isInputOrTextarea(editor)) {
      replaceInputOrTextareaText(editor, newText);
      return;
    }

    editor.focus();
    // 等待编辑器 onFocus 处理完，避免焦点回调覆盖后续选区
    await waitMs(40);

    const draftMode = isDraftJsEditor(editor);

    if (draftMode) {
      // 仅精确选中 Draft.js 内部的 [data-text="true"] 节点，绝不用 execCommand('delete') 破坏 React DOM
      selectAllInsideDraftEditor(editor);
      await waitMs(50);

      const dataTransfer = new DataTransfer();
      dataTransfer.setData('text/plain', newText);
      const pasteEvent = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dataTransfer
      });

      const notCancelled = editor.dispatchEvent(pasteEvent);
      if (notCancelled) {
        // 若未被 paste 监听拦截，尝试 beforeinput insertFromPaste
        editor.dispatchEvent(
          new InputEvent('beforeinput', {
            inputType: 'insertFromPaste',
            data: newText,
            dataTransfer,
            bubbles: true,
            cancelable: true
          })
        );
      }

      await waitMs(40);
      editor.focus();
      return;
    }

    // 非 Draft.js 的普通 contenteditable 元素
    selectAllGeneric(editor);
    await waitMs(30);

    const dataTransfer = new DataTransfer();
    dataTransfer.setData('text/plain', newText);
    const pasteEvent = new ClipboardEvent('paste', {
      bubbles: true,
      cancelable: true,
      clipboardData: dataTransfer
    });

    const beforeText = getEditorText(editor);
    editor.dispatchEvent(pasteEvent);
    await waitMs(50);

    if (getEditorText(editor) === beforeText && beforeText !== newText.trim()) {
      selectAllGeneric(editor);
      await waitMs(20);
      try {
        document.execCommand('insertText', false, newText);
      } catch {
        // 忽略
      }
    }
  }

  function findToolbarForEditor(editor) {
    let node = editor.parentElement;
    for (let i = 0; i < 24 && node && node !== document.body; i++) {
      const toolbar = node.querySelector(TOOLBAR_SELECTOR);
      if (toolbar) {
        return toolbar;
      }
      if (node.getAttribute('role') === 'dialog') {
        break;
      }
      node = node.parentElement;
    }
    return null;
  }

  function createTranslateIcon() {
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m5 8 6 6" />
        <path d="m4 14 6-6 2-3" />
        <path d="M2 5h12" />
        <path d="M7 2h1" />
        <path d="m22 22-5-10-5 10" />
        <path d="M14 18h6" />
      </svg>
    `;
  }

  function createSpinnerIcon() {
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
      </svg>
    `;
  }

  function ensureState(editor, translateBtn, undoBtn) {
    let state = editorStateMap.get(editor);
    if (!state) {
      state = {
        translateBtn,
        undoBtn,
        isTranslating: false,
        lastOriginalText: null
      };
      editorStateMap.set(editor, state);
    } else {
      state.translateBtn = translateBtn;
      state.undoBtn = undoBtn;
    }
    return state;
  }

  async function handleTranslate(editor, customBtns = null) {
    const state = customBtns
      ? ensureState(editor, customBtns.translateBtn, customBtns.undoBtn)
      : editorStateMap.get(editor);

    if (!state || state.isTranslating) {
      return;
    }

    const sourceText = getEditorText(editor);
    if (!sourceText) {
      showToast('请先输入要翻译的内容', true);
      return;
    }

    state.isTranslating = true;
    state.translateBtn.disabled = true;
    state.translateBtn.classList.add('is-loading');
    state.translateBtn.innerHTML = `${createSpinnerIcon()}<span>翻译中...</span>`;

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'TRANSLATE',
        text: sourceText,
        fieldType: getFieldType(editor)
      });

      if (!response?.ok) {
        throw new Error(response?.error || '翻译失败，请检查设置');
      }

      state.lastOriginalText = sourceText;
      await replaceEditorText(editor, response.translatedText);
      state.undoBtn.style.display = 'inline-flex';
      showToast('已替换为英文');
    } catch (err) {
      const msg = err?.message || '';
      if (msg.includes('Extension context invalidated')) {
        showToast('插件已更新，请刷新当前 X 页面后再试', true);
      } else {
        showToast(msg || '翻译失败', true);
      }
    } finally {
      state.isTranslating = false;
      state.translateBtn.disabled = false;
      state.translateBtn.classList.remove('is-loading');
      state.translateBtn.innerHTML = `${createTranslateIcon()}<span>译为英文</span>`;
    }
  }

  function createActionGroup(editor, compact = false) {
    const group = document.createElement('div');
    group.className = 'x-zh2en-group';

    const translateBtn = document.createElement('button');
    translateBtn.type = 'button';
    translateBtn.className = compact ? 'x-zh2en-btn x-zh2en-btn--compact' : 'x-zh2en-btn';
    translateBtn.title = '将输入框中文翻译为英文 (快捷键: Alt+E 或 Ctrl/Cmd+Shift+E)';
    translateBtn.innerHTML = `${createTranslateIcon()}<span>译为英文</span>`;

    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = compact ? 'x-zh2en-undo-btn x-zh2en-undo-btn--compact' : 'x-zh2en-undo-btn';
    undoBtn.textContent = '还原中文';
    undoBtn.title = '恢复翻译前的原文';
    undoBtn.style.display = 'none';

    group.appendChild(translateBtn);
    group.appendChild(undoBtn);

    ensureState(editor, translateBtn, undoBtn);

    translateBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });

    translateBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      handleTranslate(editor);
    });

    undoBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });

    undoBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const state = editorStateMap.get(editor);
      if (state?.lastOriginalText) {
        await replaceEditorText(editor, state.lastOriginalText);
        undoBtn.style.display = 'none';
        showToast('已还原原文');
      }
    });

    return group;
  }

  function mountGroupToToolbar(toolbar, group) {
    if (toolbar.querySelector('.x-zh2en-group')) {
      return false;
    }
    const scrollList = toolbar.querySelector('[data-testid="ScrollSnap-List"]');
    if (scrollList && scrollList.parentElement) {
      scrollList.parentElement.insertAdjacentElement('afterend', group);
    } else {
      toolbar.appendChild(group);
    }
    return true;
  }

  function attachToPostEditor(editor) {
    const existingState = editorStateMap.get(editor);
    if (existingState) {
      if (existingState.pendingToolbar && existingState.group) {
        const toolbar = findToolbarForEditor(editor);
        if (toolbar) {
          if (mountGroupToToolbar(toolbar, existingState.group)) {
            existingState.fallbackEl?.remove();
            existingState.pendingToolbar = false;
            existingState.fallbackEl = null;
          }
        }
      }
      return;
    }

    const group = createActionGroup(editor, false);
    const state = editorStateMap.get(editor);
    const toolbar = findToolbarForEditor(editor);
    if (toolbar) {
      mountGroupToToolbar(toolbar, group);
    } else {
      const fallback = document.createElement('div');
      fallback.className = 'x-zh2en-fallback-bar';
      fallback.appendChild(group);
      const container = editor.closest('[data-testid$="_label"]')?.parentElement || editor.parentElement;
      container?.appendChild(fallback);
      if (state) {
        state.pendingToolbar = true;
        state.group = group;
        state.fallbackEl = fallback;
      }
    }
  }

  function attachToProfileField(field) {
    if (editorStateMap.has(field)) {
      return;
    }

    const group = createActionGroup(field, true);
    const bar = document.createElement('div');
    bar.className = 'x-zh2en-profile-bar';
    bar.appendChild(group);

    const labelWrapper = field.closest('label');
    if (labelWrapper) {
      labelWrapper.insertAdjacentElement('afterend', bar);
    } else {
      field.insertAdjacentElement('afterend', bar);
    }
  }

  // ---- 通用输入框浮动翻译条 ----
  function initFloatingBar() {
    if (floatingBar) {
      return;
    }

    floatingBar = document.createElement('div');
    floatingBar.id = 'x-zh2en-floating-bar';
    floatingBar.className = 'x-zh2en-floating-bar';

    floatingTranslateBtn = document.createElement('button');
    floatingTranslateBtn.type = 'button';
    floatingTranslateBtn.className = 'x-zh2en-btn x-zh2en-btn--compact';
    floatingTranslateBtn.title = '将当前输入框中文译为英文 (Alt+E 或 Ctrl/Cmd+Shift+E)';
    floatingTranslateBtn.innerHTML = `${createTranslateIcon()}<span>译为英文</span>`;

    floatingUndoBtn = document.createElement('button');
    floatingUndoBtn.type = 'button';
    floatingUndoBtn.className = 'x-zh2en-undo-btn x-zh2en-undo-btn--compact';
    floatingUndoBtn.textContent = '还原';
    floatingUndoBtn.style.display = 'none';

    floatingBar.appendChild(floatingTranslateBtn);
    floatingBar.appendChild(floatingUndoBtn);
    document.body.appendChild(floatingBar);

    const keepFocus = (e) => {
      e.preventDefault();
      if (hideFloatingTimer) {
        clearTimeout(hideFloatingTimer);
      }
    };

    floatingTranslateBtn.addEventListener('mousedown', keepFocus);
    floatingUndoBtn.addEventListener('mousedown', keepFocus);

    floatingTranslateBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (activeFloatingTarget) {
        handleTranslate(activeFloatingTarget, {
          translateBtn: floatingTranslateBtn,
          undoBtn: floatingUndoBtn
        });
      }
    });

    floatingUndoBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!activeFloatingTarget) {
        return;
      }
      const state = editorStateMap.get(activeFloatingTarget);
      if (state?.lastOriginalText) {
        await replaceEditorText(activeFloatingTarget, state.lastOriginalText);
        floatingUndoBtn.style.display = 'none';
        showToast('已还原原文');
      }
    });
  }

  function positionFloatingBar(target) {
    if (!floatingBar || !target || !target.isConnected) {
      return;
    }
    const rect = target.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      floatingBar.style.display = 'none';
      return;
    }

    floatingBar.style.display = 'inline-flex';
    const barRect = floatingBar.getBoundingClientRect();

    let top = rect.bottom + 6;
    if (top + barRect.height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - barRect.height - 6);
    }

    let left = rect.right - barRect.width;
    if (left < 8) {
      left = Math.min(rect.left, window.innerWidth - barRect.width - 8);
    }

    floatingBar.style.top = `${Math.round(top)}px`;
    floatingBar.style.left = `${Math.round(left)}px`;
  }

  function showFloatingBarFor(target) {
    initFloatingBar();
    if (hideFloatingTimer) {
      clearTimeout(hideFloatingTimer);
      hideFloatingTimer = null;
    }

    activeFloatingTarget = target;
    const state = editorStateMap.get(target);
    floatingUndoBtn.style.display = state?.lastOriginalText ? 'inline-flex' : 'none';
    positionFloatingBar(target);
  }

  function scheduleHideFloatingBar() {
    if (hideFloatingTimer) {
      clearTimeout(hideFloatingTimer);
    }
    hideFloatingTimer = setTimeout(() => {
      if (floatingBar) {
        floatingBar.style.display = 'none';
      }
      activeFloatingTarget = null;
    }, 180);
  }

  document.addEventListener('focusin', (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    if (target.closest('#x-zh2en-floating-bar')) {
      if (hideFloatingTimer) {
        clearTimeout(hideFloatingTimer);
      }
      return;
    }

    const genericEditable = isSupportedGenericEditable(target)
      ? target
      : target.closest('[contenteditable="true"], [contenteditable=""]');

    if (genericEditable && isSupportedGenericEditable(genericEditable)) {
      showFloatingBarFor(genericEditable);
    }
  });

  document.addEventListener('focusout', (e) => {
    const next = e.relatedTarget;
    if (next instanceof HTMLElement && next.closest('#x-zh2en-floating-bar')) {
      return;
    }
    if (activeFloatingTarget) {
      scheduleHideFloatingBar();
    }
  });

  window.addEventListener(
    'scroll',
    () => {
      if (activeFloatingTarget && floatingBar?.style.display !== 'none') {
        positionFloatingBar(activeFloatingTarget);
      }
    },
    true
  );

  window.addEventListener('resize', () => {
    if (activeFloatingTarget && floatingBar?.style.display !== 'none') {
      positionFloatingBar(activeFloatingTarget);
    }
  });

  function scanEditors() {
    document.querySelectorAll(POST_EDITOR_SELECTOR).forEach((editor) => {
      attachToPostEditor(editor);
    });
    document.querySelectorAll(PROFILE_FIELD_SELECTOR).forEach((field) => {
      attachToProfileField(field);
    });
  }

  // 快捷键监听：Alt+E 或 Ctrl/Cmd+Shift+E，对 X 页面所有受支持输入框生效
  document.addEventListener(
    'keydown',
    (e) => {
      if (!enableShortcut) {
        return;
      }

      const key = e.key.toLowerCase();
      const isAltE = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && key === 'e';
      const isModShiftE = (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && key === 'e';

      if (!isAltE && !isModShiftE) {
        return;
      }

      const activeEditor = findEditableFromElement(document.activeElement);
      if (!activeEditor) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      if (editorStateMap.has(activeEditor)) {
        handleTranslate(activeEditor);
      } else {
        showFloatingBarFor(activeEditor);
        handleTranslate(activeEditor, {
          translateBtn: floatingTranslateBtn,
          undoBtn: floatingUndoBtn
        });
      }
    },
    true
  );

  // 监听 X SPA 页面动态渲染
  let scanScheduled = false;
  const observer = new MutationObserver(() => {
    if (scanScheduled) {
      return;
    }
    scanScheduled = true;
    requestAnimationFrame(() => {
      scanScheduled = false;
      scanEditors();
    });
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  scanEditors();
})();
