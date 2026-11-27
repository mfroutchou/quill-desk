'use strict';

const { app, BrowserWindow, clipboard, dialog, ipcMain, shell } = require('electron');
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');

const { exportDocx, importDocx } = require('./docx');
const { printHtml, standaloneHtml } = require('./templates');

const isDev = process.argv.includes('--dev');
let mainWindow = null;

const OPEN_FILTERS = [
  { name: 'Documents', extensions: ['docx', 'html', 'htm', 'txt', 'md'] },
  { name: 'Word (.docx)', extensions: ['docx'] },
  { name: 'Page web (.html)', extensions: ['html', 'htm'] },
  { name: 'Texte (.txt, .md)', extensions: ['txt', 'md'] },
];

const SAVE_FILTERS = {
  docx: [{ name: 'Document Word (.docx)', extensions: ['docx'] }],
  html: [{ name: 'Page web (.html)', extensions: ['html'] }],
  txt: [{ name: 'Texte brut (.txt)', extensions: ['txt'] }],
  pdf: [{ name: 'Document PDF (.pdf)', extensions: ['pdf'] }],
};

const DEFAULT_EXTENSIONS = { docx: '.docx', html: '.html', txt: '.txt', pdf: '.pdf' };

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 900,
    minHeight: 620,
    frame: false,
    show: false,
    backgroundColor: '#11141b',
    title: 'QuillDesk',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });
  });

  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:state', { maximized: true }));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:state', { maximized: false }));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

function escapeText(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function textToHtml(text) {
  return String(text)
    .split(/\r?\n/)
    .map((line) => `<p>${escapeText(line) || '<br>'}</p>`)
    .join('');
}

function sanitizeTarget(target, format) {
  if (!target) return null;
  const ext = path.extname(target).toLowerCase();
  return ext ? target : `${target}${DEFAULT_EXTENSIONS[format] || '.docx'}`;
}

ipcMain.handle('app:version', () => app.getVersion());

ipcMain.handle('clipboard:read', () => clipboard.readText());
ipcMain.handle('clipboard:write', (_event, text) => {
  clipboard.writeText(String(text ?? ''));
  return true;
});

async function readDocument(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.docx') {
    const html = await importDocx(filePath);
    return { path: filePath, name: path.basename(filePath), format: 'docx', html };
  }
  if (ext === '.txt' || ext === '.md') {
    const text = await fs.readFile(filePath, 'utf8');
    return { path: filePath, name: path.basename(filePath), format: 'text', html: textToHtml(text) };
  }
  const html = await fs.readFile(filePath, 'utf8');
  return { path: filePath, name: path.basename(filePath), format: 'html', html };
}

async function showReadError(error) {
  await dialog.showMessageBox(mainWindow, {
    type: 'error',
    title: 'Ouverture impossible',
    message: 'Ce document n’a pas pu être ouvert.',
    detail: error.message,
    buttons: ['OK'],
  });
}

async function writeDocument(target, payload = {}) {
  const actualExt = path.extname(target).toLowerCase();
  if (actualExt === '.docx') {
    const buffer = await exportDocx(payload.model || { blocks: [] }, target, payload.meta || {});
    await fs.writeFile(target, buffer);
  } else if (actualExt === '.html' || actualExt === '.htm') {
    await fs.writeFile(target, standaloneHtml(payload.html || '', payload.meta || {}), 'utf8');
  } else if (actualExt === '.pdf') {
    await exportPdf(payload.html || '', target, payload.meta || {});
  } else {
    await fs.writeFile(target, payload.text || '', 'utf8');
  }
  return { path: target, name: path.basename(target), format: actualExt.slice(1) };
}

async function showWriteError(error) {
  await dialog.showMessageBox(mainWindow, {
    type: 'error',
    title: 'Enregistrement impossible',
    message: 'Le document n’a pas pu être enregistré.',
    detail: error.message,
    buttons: ['OK'],
  });
}

ipcMain.handle('file:open', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Ouvrir un document',
    filters: OPEN_FILTERS,
    properties: ['openFile'],
  });
  if (canceled || !filePaths.length) return null;
  try {
    return await readDocument(filePaths[0]);
  } catch (error) {
    await showReadError(error);
    return null;
  }
});

ipcMain.handle('file:open-path', async (_event, filePath) => {
  try {
    return await readDocument(filePath);
  } catch (error) {
    await showReadError(error);
    return null;
  }
});

ipcMain.handle('file:save', async (_event, payload = {}) => {
  const format = SAVE_FILTERS[payload.format] ? payload.format : 'docx';
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: payload.title || 'Enregistrer le document',
    defaultPath: payload.suggestedName || path.join(app.getPath('documents'), 'Sans titre.docx'),
    filters: SAVE_FILTERS[format],
    buttonLabel: 'Enregistrer',
  });
  if (canceled || !filePath) return null;

  const target = sanitizeTarget(filePath, format);
  try {
    return await writeDocument(target, payload);
  } catch (error) {
    await showWriteError(error);
    return null;
  }
});

ipcMain.handle('file:save-path', async (_event, payload = {}) => {
  try {
    return await writeDocument(payload.path, payload);
  } catch (error) {
    await showWriteError(error);
    return null;
  }
});

async function withPrintWindow(html, meta, callback) {
  const win = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    parent: mainWindow,
    webPreferences: { offscreen: true },
  });
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(printHtml(html, meta)));
    await new Promise((resolve) => setTimeout(resolve, 250));
    return await callback(win);
  } finally {
    win.destroy();
  }
}

async function exportPdf(html, target, meta) {
  return withPrintWindow(html, meta, async (win) => {
    const buffer = await win.webContents.printToPDF({
      pageSize: meta?.pageSize === 'letter' ? 'Letter' : 'A4',
      landscape: Boolean(meta?.landscape),
      printBackground: true,
      margins: { top: 0.7, bottom: 0.7, left: 0.65, right: 0.65 },
      scale: Number(meta?.scale) || 1,
    });
    await fs.writeFile(target, buffer);
    return true;
  });
}

ipcMain.handle('pdf:export', async (_event, { html, target, meta }) => {
  const safeTarget = sanitizeTarget(target, 'pdf');
  if (!safeTarget) return false;
  try {
    await exportPdf(html || '', safeTarget, meta || {});
    return true;
  } catch (error) {
    await dialog.showMessageBox(mainWindow, {
      type: 'error',
      title: 'Export PDF impossible',
      message: error.message,
      buttons: ['OK'],
    });
    return false;
  }
});

ipcMain.handle('pdf:print', async (_event, { html, meta }) => {
  const win = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    parent: mainWindow,
  });
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(printHtml(html || '', meta || {})));
    await new Promise((resolve) => setTimeout(resolve, 300));
    await new Promise((resolve) => {
      win.webContents.print({ printBackground: true }, () => resolve());
    });
    return true;
  } catch (error) {
    return { error: error.message };
  } finally {
    setTimeout(() => win.destroy(), 1000);
  }
});

ipcMain.handle('image:pick', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Insérer une image',
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'svg'] }],
    properties: ['openFile'],
  });
  if (canceled || !filePaths.length) return null;

  const filePath = filePaths[0];
  const buffer = await fs.readFile(filePath);
  const ext = path.extname(filePath).slice(1).toLowerCase();
  const mime = { jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml' }[ext] || `image/${ext}`;
  return {
    dataUrl: `data:${mime};base64,${buffer.toString('base64')}`,
    name: path.basename(filePath),
    mime,
  };
});

ipcMain.handle('shell:open', async (_event, target) => {
  try {
    await shell.openPath(target);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('window:control', (_event, action) => {
  if (!mainWindow) return;
  switch (action) {
    case 'minimize':
      mainWindow.minimize();
      break;
    case 'maximize':
      mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
      break;
    case 'close':
      mainWindow.close();
      break;
    default:
      break;
  }
});

ipcMain.handle('window:is-maximized', () => Boolean(mainWindow?.isMaximized()));

ipcMain.handle('app:new-window', () => createWindow());

ipcMain.handle('app:temp-id', () => crypto.randomUUID());
