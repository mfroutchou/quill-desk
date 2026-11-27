'use strict';

(() => {
  const { $, $$, clamp, debounce, escapeHtml, plural, timeLabel } = QD.utils;
  const { buildDocumentModel, htmlToPlainText, sanitizeHtml } = QD.model;

  const SESSION_KEY = 'quilldesk.session.v1';
  const PREFS_KEY = 'quilldesk.prefs.v1';
  const RECENT_KEY = 'quilldesk.recent.v1';

  const WELCOME_HTML = `
    <h1>Nouveau document</h1>
    <p>Commencez à écrire ici. Le ruban vous donne accès à toutes les fonctions de mise en forme, aux tableaux, aux images et à l’export.</p>
    <h2>Pour démarrer</h2>
    <ul>
      <li><strong>Ctrl+S</strong> enregistre votre document au format Word (.docx).</li>
      <li><strong>Ctrl+O</strong> ouvre un document existant.</li>
      <li><strong>Ctrl+F</strong> recherche et remplace dans le texte.</li>
      <li>Le travail est sauvegardé automatiquement dans cette fenêtre.</li>
    </ul>
    <p>Bonne écriture avec QuillDesk.</p>`;

  const state = {
    tabs: [],
    activeId: null,
    theme: 'light',
    zoom: 100,
    pageSize: 'a4',
    docFont: "Georgia, 'Times New Roman', serif",
    fontSize: 16,
    lineHeight: 1.6,
    showRuler: true,
    focus: false,
    savedAt: null,
  };

  const el = {
    app: $('#app'),
    tabstrip: $('#tabstrip'),
    editor: $('#editor'),
    paper: $('#paper'),
    workspace: $('#workspace'),
    ribbon: $('#ribbon'),
    ruler: $('#ruler'),
    mainMenu: $('#mainMenu'),
    menuBtn: $('#menuBtn'),
    windowTitle: $('#windowTitle'),
    maximizeBtn: $('#maximizeBtn'),
    saveState: $('#saveState'),
    pageInfo: $('#pageInfo'),
    wordInfo: $('#wordInfo'),
    charInfo: $('#charInfo'),
    fontFamily: $('#fontFamily'),
    fontSize: $('#fontSize'),
    fontColor: $('#fontColor'),
    highlightColor: $('#highlightColor'),
    pageSize: $('#pageSize'),
    docFont: $('#docFont'),
    docLineHeight: $('#docLineHeight'),
    language: $('#languageSelect'),
    zoomRange: $('#zoomRange'),
    zoomLabel: $('#zoomLabel'),
    zoomValue: $('#zoomValue'),
    themeBtn: $('#themeBtn'),
    findbar: $('#findbar'),
    findInput: $('#findInput'),
    findCount: $('#findCount'),
    replaceInput: $('#replaceInput'),
    replaceToggle: $('#replaceToggle'),
    replaceBtn: $('#replaceBtn'),
    replaceAllBtn: $('#replaceAllBtn'),
    recentList: $('#recentList'),
    modalBackdrop: $('#modalBackdrop'),
    modalTitle: $('#modalTitle'),
    modalForm: $('#modalForm'),
    modalFields: $('#modalFields'),
    modalSubmit: $('#modalSubmit'),
    toastHost: $('#toastHost'),
  };

  const finder = new QD.FindReplace(el.editor);
  let modalResolve = null;

  // ---------- Storage ----------
  function readStore(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value ?? fallback;
    } catch {
      return fallback;
    }
  }

  const persistNow = () => {
    syncActiveHtml();
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      tabs: state.tabs.map((t) => ({ ...t })),
      activeId: state.activeId,
    }));
    if (state.savedAt) updateSaveState('saved');
  };
  const persist = debounce(persistNow, 450);

  function persistPrefs() {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      theme: state.theme,
      zoom: state.zoom,
      pageSize: state.pageSize,
      docFont: state.docFont,
      fontSize: state.fontSize,
      lineHeight: state.lineHeight,
      showRuler: state.showRuler,
      focus: state.focus,
    }));
  }

  // ---------- Tabs ----------
  function activeTab() {
    return state.tabs.find((tab) => tab.id === state.activeId) || null;
  }

  function cleanTitle(name) {
    return String(name || 'Sans titre').replace(/\.(docx|html?|txt|md|pdf)$/i, '') || 'Sans titre';
  }

  function syncActiveHtml() {
    const tab = activeTab();
    if (tab) tab.html = el.editor.innerHTML;
  }

  function renderTabs() {
    el.tabstrip.innerHTML = state.tabs.map((tab) => `
      <div class="tab${tab.id === state.activeId ? ' active' : ''}" data-tab="${escapeHtml(tab.id)}" title="${escapeHtml(tab.path || tab.title)}">
        <span class="tab__name">${escapeHtml(tab.title)}</span>
        ${tab.dirty ? '<span class="tab__dirty" title="Modifications non enregistrées"></span>' : ''}
        <button class="tab__close" data-close="${escapeHtml(tab.id)}" title="Fermer l’onglet"><svg class="icon"><use href="#i-close"/></svg></button>
      </div>`).join('');
  }

  function createTab(options = {}) {
    const tab = {
      id: options.id || `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: options.title || 'Sans titre',
      path: options.path || null,
      format: options.format || 'docx',
      html: options.html || '',
      dirty: Boolean(options.dirty),
    };
    state.tabs.push(tab);
    return tab;
  }

  function activateTab(id) {
    if (!state.tabs.some((tab) => tab.id === id)) return;
    syncActiveHtml();
    state.activeId = id;
    const tab = activeTab();
    el.editor.innerHTML = sanitizeHtml(tab.html || '');
    el.editor.dataset.placeholder = 'Commencez à écrire…';
    el.windowTitle.textContent = `${tab.title} — QuillDesk`;
    finder.index();
    renderTabs();
    updateStats();
    updateToolbarState();
    persistNow();
  }

  function closeTab(id) {
    if (state.tabs.length === 1) {
      toast('Le dernier onglet ne peut pas être fermé.');
      return;
    }
    const index = state.tabs.findIndex((tab) => tab.id === id);
    state.tabs.splice(index, 1);
    if (state.activeId === id) {
      const next = state.tabs[Math.max(0, index - 1)];
      activateTab(next.id);
    } else {
      renderTabs();
      persist();
    }
  }

  function markDirty() {
    const tab = activeTab();
    if (!tab) return;
    tab.dirty = true;
    state.savedAt = null;
    el.saveState.innerHTML = '<span class="dot dirty"></span> Modifications en cours…';
    renderTabs();
    finder.index();
    updateStats();
    persist();
  }

  function updateSaveState(kind) {
    if (kind === 'saved' && state.savedAt) {
      el.saveState.innerHTML = `<span class="dot"></span> Enregistré · ${timeLabel(state.savedAt)}`;
    } else {
      el.saveState.innerHTML = '<span class="dot dirty"></span> Sauvegarde auto · ' + timeLabel();
    }
  }

  // ---------- Recent files ----------
  function getRecents() {
    return readStore(RECENT_KEY, []);
  }

  function addRecent(path, name) {
    if (!path) return;
    const list = getRecents().filter((item) => item.path !== path);
    list.unshift({ path, name });
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
    renderRecents();
  }

  function renderRecents() {
    const list = getRecents();
    el.recentList.innerHTML = list.length
      ? list.map((item) => `<button class="menu-recent-item" data-recent="${escapeHtml(item.path)}" title="${escapeHtml(item.path)}"><span>${escapeHtml(item.name)}</span></button>`).join('')
      : '<span class="menu-empty">Aucun document récent</span>';
  }

  // ---------- Appearance & stats ----------
  function applyAppearance() {
    document.documentElement.dataset.theme = state.theme;
    el.paper.style.zoom = String(state.zoom / 100);
    el.editor.style.setProperty('--doc-font', state.docFont);
    el.editor.style.setProperty('--doc-font-size', `${state.fontSize}px`);
    el.editor.style.setProperty('--doc-line-height', String(state.lineHeight));
    el.app.classList.toggle('focus', state.focus);
    el.app.classList.toggle('no-ruler', !state.showRuler);
    el.zoomRange.value = String(state.zoom);
    el.zoomLabel.textContent = `${state.zoom} %`;
    el.zoomValue.textContent = `${state.zoom} %`;
    el.themeBtn.innerHTML = state.theme === 'dark'
      ? '<svg class="icon"><use href="#i-sun"/></svg><span>Thème clair</span>'
      : '<svg class="icon"><use href="#i-moon"/></svg><span>Thème sombre</span>';
    el.pageSize.value = state.pageSize;
    el.docFont.value = state.docFont;
    el.docLineHeight.value = String(state.lineHeight);
  }

  function setZoom(value) {
    state.zoom = clamp(Math.round(Number(value) / 10) * 10, 60, 160);
    applyAppearance();
    persistPrefs();
  }

  function updateStats() {
    const text = el.editor.innerText || '';
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = text.replace(/\n/g, '').length;
    const pages = Math.max(1, Math.ceil(words / 450));

    let before = 0;
    const selection = window.getSelection();
    if (selection?.anchorNode && el.editor.contains(selection.anchorNode)) {
      try {
        const range = document.createRange();
        range.selectNodeContents(el.editor);
        range.setEnd(selection.anchorNode, selection.anchorOffset);
        before = range.toString().length;
      } catch { /* ignore invalid ranges */ }
    }
    const current = clamp(Math.floor(before / 1800) + 1, 1, pages);
    el.wordInfo.textContent = plural('mot', words);
    el.charInfo.textContent = plural('caractère', chars);
    el.pageInfo.textContent = `Page ${current} / ${pages}`;
  }

  function commandState(command) {
    try {
      return document.queryCommandState(command);
    } catch {
      return false;
    }
  }

  function updateToolbarState() {
    const toggles = {
      bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough',
      sup: 'superscript', sub: 'subscript', bullets: 'insertUnorderedList',
      numbers: 'insertOrderedList', indent: 'indent', outdent: 'outdent',
      'align-left': 'justifyLeft', 'align-center': 'justifyCenter',
      'align-right': 'justifyRight', 'align-justify': 'justifyFull',
      undo: 'undo', redo: 'redo',
    };
    for (const [action, command] of Object.entries(toggles)) {
      $$(`[data-action="${action}"]`).forEach((button) => button.classList.toggle('active', commandState(command)));
    }
    try {
      const family = document.queryCommandValue('fontName');
      if (family) el.fontFamily.value = String(family).replace(/["']/g, '').split(',')[0].trim();
      const size = parseFloat(document.queryCommandValue('fontSize'));
      if (!Number.isNaN(size)) el.fontSize.value = String(Math.round(size));
    } catch { /* ignore */ }
  }

  // ---------- Editing helpers ----------
  function exec(command, value) {
    el.editor.focus();
    document.execCommand('styleWithCSS', false, true);
    document.execCommand(command, false, value);
    markDirty();
    updateToolbarState();
  }

  function insertHtml(html) {
    exec('insertHTML', html);
  }

  async function clipboardAction(action) {
    if (action === 'copy' || action === 'cut') {
      const text = window.getSelection()?.toString() || '';
      if (!text) return;
      await window.quill.writeClipboard(text);
      if (action === 'cut') exec('delete');
      toast('Copié dans le presse-papiers.');
    } else if (action === 'paste') {
      const text = await window.quill.readClipboard();
      if (text) exec('insertText', text);
    }
  }

  // ---------- Modal ----------
  function showModal({ title, fields = [], submitLabel = 'Insérer' }) {
    return new Promise((resolve) => {
      el.modalTitle.textContent = title;
      el.modalSubmit.textContent = submitLabel;
      el.modalFields.innerHTML = fields.map((field) => {
        if (field.type === 'checkbox') {
          return `<label class="check"><input type="checkbox" name="${field.name}" ${field.value ? 'checked' : ''}> ${escapeHtml(field.label)}</label>`;
        }
        if (field.type === 'select') {
          return `<label>${escapeHtml(field.label)}<select name="${field.name}">${field.options.map((option) => `<option value="${escapeHtml(option.value)}">${escapeHtml(option.label)}</option>`).join('')}</select></label>`;
        }
        return `<label>${escapeHtml(field.label)}<input type="${field.type || 'text'}" name="${field.name}" value="${escapeHtml(field.value ?? '')}" ${field.min != null ? `min="${field.min}"` : ''} ${field.max != null ? `max="${field.max}"` : ''}></label>`;
      }).join('');

      modalResolve = resolve;
      el.modalBackdrop.hidden = false;
      setTimeout(() => el.modalFields.querySelector('input, select')?.focus(), 0);
    });
  }

  function closeModal(value = null) {
    el.modalBackdrop.hidden = true;
    const resolve = modalResolve;
    modalResolve = null;
    if (resolve) resolve(value);
  }

  el.modalForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = {};
    for (const field of el.modalFields.querySelectorAll('input, select')) {
      data[field.name] = field.type === 'checkbox' ? field.checked : field.value;
    }
    closeModal(data);
  });

  $('#modalCancel').addEventListener('click', () => closeModal(null));
  $('#modalClose').addEventListener('click', () => closeModal(null));
  el.modalBackdrop.addEventListener('mousedown', (event) => {
    if (event.target === el.modalBackdrop) closeModal(null);
  });

  // ---------- Insert actions ----------
  async function insertTable() {
    const values = await showModal({
      title: 'Insérer un tableau',
      submitLabel: 'Insérer le tableau',
      fields: [
        { name: 'rows', label: 'Nombre de lignes', type: 'number', value: 3, min: 1, max: 30 },
        { name: 'cols', label: 'Nombre de colonnes', type: 'number', value: 3, min: 1, max: 12 },
        { name: 'header', label: 'Première ligne comme en-tête', type: 'checkbox', value: true },
      ],
    });
    if (!values) return;
    const rows = clamp(parseInt(values.rows, 10) || 3, 1, 30);
    const cols = clamp(parseInt(values.cols, 10) || 3, 1, 12);
    let html = '<table class="qd-table"><tbody>';
    for (let r = 0; r < rows; r += 1) {
      html += '<tr>';
      for (let c = 0; c < cols; c += 1) {
        html += values.header && r === 0 ? '<th><br></th>' : '<td><br></td>';
      }
      html += '</tr>';
    }
    html += '</tbody></table><p><br></p>';
    insertHtml(html);
    toast(`Tableau ${rows} × ${cols} inséré.`);
  }

  async function insertLink() {
    const selected = window.getSelection()?.toString() || '';
    const values = await showModal({
      title: 'Insérer un lien',
      fields: [
        ...(selected ? [] : [{ name: 'label', label: 'Texte du lien', type: 'text', value: 'Lien' }]),
        { name: 'url', label: 'Adresse (https://…)', type: 'text', value: 'https://' },
      ],
    });
    if (!values?.url) return;
    let url = values.url.trim();
    if (!/^https?:\/\//i.test(url) && !/^mailto:/i.test(url)) url = `https://${url}`;
    if (selected) exec('createLink', url);
    else insertHtml(`<a href="${escapeHtml(url)}">${escapeHtml(values.label || url)}</a>`);
    toast('Lien inséré.');
  }

  function normalizeImage(dataUrl) {
    return new Promise((resolve) => {
      const image = new Image();
      image.onload = () => {
        try {
          const scale = Math.min(1, 900 / image.width);
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve({ url: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height });
        } catch {
          resolve(null);
        }
      };
      image.onerror = () => resolve(null);
      image.src = dataUrl;
    });
  }

  async function insertImage() {
    const picked = await window.quill.pickImage();
    if (!picked) return;
    const normalized = await normalizeImage(picked.dataUrl);
    if (!normalized) {
      toast('Ce format d’image ne peut pas être inséré.', 'error');
      return;
    }
    insertHtml(`<p class="image-block"><img src="${normalized.url}" width="${normalized.width}" height="${normalized.height}" alt="${escapeHtml(picked.name)}"></p><p><br></p>`);
    toast('Image insérée.');
  }

  async function insertSymbol() {
    const values = await showModal({
      title: 'Insérer un symbole',
      fields: [{
        name: 'symbol', label: 'Symbole', type: 'select',
        options: ['§', '¶', '©', '®', '™', '€', '£', '¥', '°', '±', '×', '÷', '→', '←', '✓', '•', '—', '“', '”', '…', 'α', 'β', 'π'].map((symbol) => ({ value: symbol, label: symbol })),
      }],
    });
    if (values) exec('insertText', values.symbol);
  }

  function insertDate() {
    const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(new Date());
    exec('insertText', date);
  }

  // ---------- Files ----------
  function payloadForSave(format, usePath) {
    const tab = activeTab();
    syncActiveHtml();
    return {
      path: usePath ? tab.path : null,
      suggestedName: `${cleanTitle(tab.title)}.${format === 'docx' ? 'docx' : format === 'html' ? 'html' : format === 'pdf' ? 'pdf' : 'txt'}`,
      format,
      html: tab.html,
      text: htmlToPlainText(tab.html),
      model: buildDocumentModel(el.editor),
      meta: {
        title: tab.title,
        author: 'QuillDesk',
        font: state.docFont,
        fontSize: state.fontSize,
        lineHeight: state.lineHeight,
        pageSize: state.pageSize,
      },
    };
  }

  async function saveCurrent({ saveAs = false, format = null } = {}) {
    const tab = activeTab();
    if (!tab) return;
    const targetFormat = format || tab.format || 'docx';
    const usePath = !saveAs && !format && Boolean(tab.path);
    const payload = payloadForSave(targetFormat, usePath);

    const result = usePath
      ? await window.quill.saveDocumentToPath(payload)
      : await window.quill.saveDocument(payload);
    if (!result) return;

    if (['docx', 'html', 'txt'].includes(result.format)) {
      tab.path = result.path;
      tab.format = result.format === 'htm' ? 'html' : result.format;
      tab.title = cleanTitle(result.name);
      tab.dirty = false;
      el.windowTitle.textContent = `${tab.title} — QuillDesk`;
      addRecent(result.path, result.name);
    }
    state.savedAt = new Date();
    updateSaveState('saved');
    renderTabs();
    persist();
    toast(`Enregistré : ${result.name}`);
  }

  async function openDocument(filePath = null) {
    const result = filePath
      ? await window.quill.openFilePath(filePath)
      : await window.quill.openDocument();
    if (!result) return;

    const tab = createTab({
      title: cleanTitle(result.name),
      path: result.path,
      format: result.format === 'text' ? 'txt' : result.format,
      html: sanitizeHtml(result.html),
      dirty: false,
    });
    activateTab(tab.id);
    addRecent(result.path, result.name);
    toast(`Ouvert : ${result.name}`);
  }

  async function exportAs(format) {
    await saveCurrent({ saveAs: true, format });
  }

  async function printDocument() {
    syncActiveHtml();
    const tab = activeTab();
    const result = await window.quill.printDocument({
      html: tab.html,
      meta: {
        title: tab.title,
        font: state.docFont,
        fontSize: `${state.fontSize}pt`,
        lineHeight: state.lineHeight,
        pageSize: state.pageSize,
      },
    });
    if (result?.error) toast('Impression impossible : ' + result.error, 'error');
  }

  // ---------- Find & replace ----------
  function showReplace(visible) {
    el.replaceInput.hidden = !visible;
    el.replaceBtn.hidden = !visible;
    el.replaceAllBtn.hidden = !visible;
  }

  function openFind(withReplace = false) {
    el.findbar.hidden = false;
    if (withReplace) {
      el.replaceToggle.checked = true;
      showReplace(true);
    }
    el.findInput.focus();
    el.findInput.select();
    refreshFindCount();
  }

  function closeFind() {
    el.findbar.hidden = true;
    finder.clear();
    el.editor.focus();
  }

  function refreshFindCount() {
    const query = el.findInput.value;
    el.findCount.textContent = query ? `${finder.count(query)} résultat(s)` : '';
  }

  function findNext(forward = true) {
    const query = el.findInput.value;
    if (!query) return;
    const match = finder.find(query, forward);
    el.findCount.textContent = match ? `${finder.count(query)} résultat(s)` : 'Aucun résultat';
  }

  function replaceOne() {
    if (!el.findInput.value) return;
    const replaced = finder.replace(el.replaceInput.value);
    markDirty();
    if (replaced) findNext(true);
  }

  function replaceEverything() {
    if (!el.findInput.value) return;
    const count = finder.replaceAll(el.findInput.value, el.replaceInput.value);
    markDirty();
    toast(`${plural('remplacement', count)} effectué${count > 1 ? 's' : ''}.`);
    refreshFindCount();
  }

  // ---------- Actions ----------
  const simpleCommands = {
    bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikeThrough',
    sup: 'superscript', sub: 'subscript', 'clear-format': 'removeFormat',
    undo: 'undo', redo: 'redo', 'select-all': 'selectAll',
    bullets: 'insertUnorderedList', numbers: 'insertOrderedList',
    indent: 'indent', outdent: 'outdent',
    'align-left': 'justifyLeft', 'align-center': 'justifyCenter',
    'align-right': 'justifyRight', 'align-justify': 'justifyFull',
  };

  async function handleAction(action, value, source) {
    if (source?.closest?.('.main-menu')) el.mainMenu.hidden = true;

    if (simpleCommands[action]) {
      exec(simpleCommands[action]);
      return;
    }

    switch (action) {
      case 'cut':
      case 'copy':
      case 'paste':
        await clipboardAction(action);
        break;
      case 'style':
        exec('formatBlock', `<${value}>`);
        break;
      case 'find':
        openFind(false);
        break;
      case 'find-next':
        findNext(true);
        break;
      case 'find-prev':
        findNext(false);
        break;
      case 'replace':
        replaceOne();
        break;
      case 'replace-all':
        replaceEverything();
        break;
      case 'find-close':
        closeFind();
        break;
      case 'new': {
        const tab = createTab({ title: 'Sans titre', html: WELCOME_HTML });
        activateTab(tab.id);
        toast('Nouveau document créé.');
        break;
      }
      case 'open':
        await openDocument();
        break;
      case 'save':
        await saveCurrent();
        break;
      case 'save-as':
        await saveCurrent({ saveAs: true });
        break;
      case 'export-pdf':
        await exportAs('pdf');
        break;
      case 'export-html':
        await exportAs('html');
        break;
      case 'export-txt':
        await exportAs('txt');
        break;
      case 'print':
        await printDocument();
        break;
      case 'new-window':
        await window.quill.newWindow();
        break;
      case 'insert-table':
        await insertTable();
        break;
      case 'insert-image':
        await insertImage();
        break;
      case 'insert-link':
        await insertLink();
        break;
      case 'insert-hr':
        insertHtml('<hr><p><br></p>');
        break;
      case 'insert-page-break':
        insertHtml('<div class="page-break" contenteditable="false"></div><p><br></p>');
        break;
      case 'insert-date':
        insertDate();
        break;
      case 'insert-symbol':
        await insertSymbol();
        break;
      case 'line-spacing': {
        const levels = [1.3, 1.6, 1.9, 2.2];
        const index = levels.findIndex((level) => Math.abs(level - state.lineHeight) < 0.05);
        state.lineHeight = levels[(index + 1) % levels.length];
        applyAppearance();
        persistPrefs();
        toast(`Interligne : ${state.lineHeight}`);
        break;
      }
      case 'ruler':
        state.showRuler = !state.showRuler;
        applyAppearance();
        persistPrefs();
        break;
      case 'focus':
        state.focus = !state.focus;
        applyAppearance();
        persistPrefs();
        break;
      case 'theme':
        state.theme = state.theme === 'dark' ? 'light' : 'dark';
        applyAppearance();
        persistPrefs();
        break;
      case 'zoom-in':
        setZoom(state.zoom + 10);
        break;
      case 'zoom-out':
        setZoom(state.zoom - 10);
        break;
      case 'zoom-reset':
        setZoom(100);
        break;
      default:
        break;
    }
  }

  // ---------- Event wiring ----------
  document.addEventListener('click', async (event) => {
    const actionTarget = event.target.closest('[data-action]');
    if (actionTarget) {
      event.preventDefault();
      handleAction(actionTarget.dataset.action, actionTarget.dataset.value, actionTarget);
      return;
    }

    const ribbonTarget = event.target.closest('[data-ribbon]');
    if (ribbonTarget) {
      $$('.ribbon-tab').forEach((tab) => tab.classList.toggle('active', tab === ribbonTarget));
      $$('.panel').forEach((panel) => panel.classList.toggle('active', panel.dataset.panel === ribbonTarget.dataset.ribbon));
      return;
    }

    const tabTarget = event.target.closest('[data-tab]');
    if (tabTarget && !event.target.closest('[data-close]')) {
      activateTab(tabTarget.dataset.tab);
      el.editor.focus();
      return;
    }

    const closeTarget = event.target.closest('[data-close]');
    if (closeTarget) {
      closeTab(closeTarget.dataset.close);
      return;
    }

    const recentTarget = event.target.closest('[data-recent]');
    if (recentTarget) {
      el.mainMenu.hidden = true;
      await openDocument(recentTarget.dataset.recent);
      return;
    }

    const winTarget = event.target.closest('[data-win]');
    if (winTarget) {
      window.quill.windowControl(winTarget.dataset.win);
      return;
    }

    if (!event.target.closest('#mainMenu') && !event.target.closest('#menuBtn')) {
      el.mainMenu.hidden = true;
    }
  });

  el.menuBtn.addEventListener('click', () => {
    el.mainMenu.hidden = !el.mainMenu.hidden;
  });

  el.editor.addEventListener('input', markDirty);
  el.editor.addEventListener('keyup', () => {
    updateToolbarState();
    updateStats();
  });
  el.editor.addEventListener('mouseup', updateToolbarState);
  document.addEventListener('selectionchange', debounce(() => {
    if (document.activeElement === el.editor) updateToolbarState();
    updateStats();
  }, 80));

  el.fontFamily.addEventListener('change', () => exec('fontName', el.fontFamily.value));
  el.fontSize.addEventListener('change', () => {
    state.fontSize = Number(el.fontSize.value) || 16;
    exec('fontSize', `${state.fontSize}px`);
    persistPrefs();
  });
  el.fontColor.addEventListener('change', () => exec('foreColor', el.fontColor.value));
  el.highlightColor.addEventListener('change', () => exec('hiliteColor', el.highlightColor.value));

  el.pageSize.addEventListener('change', () => {
    state.pageSize = el.pageSize.value;
    persistPrefs();
    toast(`Format de page : ${el.pageSize.selectedOptions[0].textContent}`);
  });
  el.docFont.addEventListener('change', () => {
    state.docFont = el.docFont.value;
    applyAppearance();
    persistPrefs();
  });
  el.docLineHeight.addEventListener('change', () => {
    state.lineHeight = Number(el.docLineHeight.value) || 1.6;
    applyAppearance();
    persistPrefs();
  });
  el.language.addEventListener('change', () => {
    el.editor.lang = el.language.value;
    toast('Langue de saisie mise à jour.');
  });
  el.zoomRange.addEventListener('input', () => setZoom(el.zoomRange.value));

  el.findInput.addEventListener('input', () => {
    refreshFindCount();
    if (el.findInput.value) findNext(true);
  });
  el.findInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      findNext(!event.shiftKey);
    }
  });
  el.replaceInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      replaceOne();
    }
  });
  el.replaceToggle.addEventListener('change', () => {
    showReplace(el.replaceToggle.checked);
    if (el.replaceToggle.checked) el.replaceInput.focus();
  });

  document.addEventListener('keydown', (event) => {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod) {
      if (event.key === 'F3' && !el.findbar.hidden) {
        event.preventDefault();
        findNext(!event.shiftKey);
      } else if (event.key === 'Escape') {
        if (!el.modalBackdrop.hidden) closeModal(null);
        else if (!el.findbar.hidden) closeFind();
        else el.mainMenu.hidden = true;
      }
      return;
    }

    const key = event.key.toLowerCase();
    const shortcuts = {
      s: () => saveCurrent({ saveAs: event.shiftKey }),
      o: () => openDocument(),
      n: () => {
        const tab = createTab({ title: 'Sans titre', html: WELCOME_HTML });
        activateTab(tab.id);
      },
      p: () => printDocument(),
      f: () => openFind(false),
      h: () => openFind(true),
    };
    if (shortcuts[key]) {
      event.preventDefault();
      shortcuts[key]();
    }
  });

  window.addEventListener('beforeunload', persistNow);

  // ---------- Toast ----------
  function toast(message, kind = 'info') {
    const node = document.createElement('div');
    node.className = `toast${kind === 'error' ? ' error' : ''}`;
    node.innerHTML = `<svg class="icon"><use href="#i-${kind === 'error' ? 'close' : 'check'}"/></svg><span>${escapeHtml(message)}</span>`;
    el.toastHost.appendChild(node);
    setTimeout(() => node.remove(), 3600);
  }

  // ---------- Boot ----------
  function boot() {
    const prefs = readStore(PREFS_KEY, {});
    Object.assign(state, {
      theme: prefs.theme || 'light',
      zoom: prefs.zoom || 100,
      pageSize: prefs.pageSize || 'a4',
      docFont: prefs.docFont || "Georgia, 'Times New Roman', serif",
      fontSize: prefs.fontSize || 16,
      lineHeight: prefs.lineHeight || 1.6,
      showRuler: prefs.showRuler !== false,
      focus: Boolean(prefs.focus),
    });

    const session = readStore(SESSION_KEY, null);
    if (session?.tabs?.length) {
      state.tabs = session.tabs.filter((tab) => tab && tab.id);
      state.activeId = session.activeId;
    }
    if (!state.tabs.length) {
      const tab = createTab({ title: 'Sans titre', html: WELCOME_HTML });
      state.activeId = tab.id;
    }
    const firstTabId = state.tabs.some((tab) => tab.id === state.activeId)
      ? state.activeId
      : state.tabs[0].id;
    state.activeId = null; // évite d'écraser le contenu sauvegardé avant le premier chargement
    applyAppearance();
    renderRecents();
    activateTab(firstTabId);
    updateSaveState('dirty');
    el.editor.lang = el.language.value;

    document.execCommand('styleWithCSS', false, true);

    window.quill.onWindowState(({ maximized }) => {
      el.maximizeBtn.innerHTML = `<svg class="icon"><use href="#i-${maximized ? 'restore' : 'maximize'}"/></svg>`;
    });
    window.quill.isMaximized().then((maximized) => {
      el.maximizeBtn.innerHTML = `<svg class="icon"><use href="#i-${maximized ? 'restore' : 'maximize'}"/></svg>`;
    });
  }

  boot();
})();
