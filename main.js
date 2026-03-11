const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

/* ─── History Persistence ─────────────────────────────────── */

const historyPath = path.join(app.getPath('userData'), 'file-history.json');

function loadHistory() {
  try {
    if (fs.existsSync(historyPath)) {
      return JSON.parse(fs.readFileSync(historyPath, 'utf-8'));
    }
  } catch (e) { /* ignore corrupt file */ }
  return { lastFile: null, files: [] };
}

function saveHistory(history) {
  fs.writeFileSync(historyPath, JSON.stringify(history, null, 2), 'utf-8');
}

function addToHistory(filePath) {
  const history = loadHistory();
  const absPath = path.resolve(filePath);
  // Remove duplicate if exists
  history.files = history.files.filter(f => f.path !== absPath);
  // Add to front
  history.files.unshift({
    path: absPath,
    name: path.basename(absPath),
    openedAt: new Date().toISOString(),
  });
  // Cap at 50 entries
  if (history.files.length > 50) history.files.length = 50;
  history.lastFile = absPath;
  saveHistory(history);
}

/* ─── Window ──────────────────────────────────────────────── */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.maximize();
  mainWindow.loadFile('index.html');

  // Open DevTools in development
  if (!app.isPackaged) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  // Forward renderer console messages to main process stdout
  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    const levels = ['LOG', 'WARN', 'ERROR'];
    console.log(`[Renderer ${levels[level] || level}] ${message}`);
  });
}

/* ─── IPC Handlers ────────────────────────────────────────── */

// Open file dialog
ipcMain.handle('dialog:openFile', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open JSX File',
    filters: [{ name: 'JSX Files', extensions: ['jsx'] }],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

// Read file and add to history
ipcMain.handle('file:read', async (event, filePath) => {
  try {
    const absPath = path.resolve(filePath);
    const content = fs.readFileSync(absPath, 'utf-8');
    addToHistory(absPath);
    return { success: true, content, fileName: path.basename(absPath), filePath: absPath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// Get startup file: --file= arg > last file from history > null (triggers dialog)
ipcMain.handle('app:getStartupFile', async () => {
  // 1. Check --file= command line argument
  const fileArg = process.argv.find(a => a.startsWith('--file='));
  if (fileArg) {
    const filePath = fileArg.split('=').slice(1).join('=');
    try {
      const absPath = path.resolve(filePath);
      const content = fs.readFileSync(absPath, 'utf-8');
      addToHistory(absPath);
      return { success: true, content, fileName: path.basename(absPath), filePath: absPath };
    } catch (err) {
      // Fall through to history
    }
  }

  // 2. Try last file from history
  const history = loadHistory();
  if (history.lastFile) {
    try {
      const content = fs.readFileSync(history.lastFile, 'utf-8');
      return { success: true, content, fileName: path.basename(history.lastFile), filePath: history.lastFile };
    } catch (err) {
      // File no longer exists — fall through to null (renderer will open dialog)
    }
  }

  // 3. No file available — renderer should open file dialog
  return null;
});

// Get history list
ipcMain.handle('history:get', async () => {
  const history = loadHistory();
  // Check which files still exist
  return history.files.map(f => ({
    ...f,
    exists: fs.existsSync(f.path),
  }));
});

// Remove a file from history
ipcMain.handle('history:remove', async (event, filePath) => {
  const history = loadHistory();
  history.files = history.files.filter(f => f.path !== filePath);
  if (history.lastFile === filePath) {
    history.lastFile = history.files.length > 0 ? history.files[0].path : null;
  }
  saveHistory(history);
  return history.files.map(f => ({
    ...f,
    exists: fs.existsSync(f.path),
  }));
});

/* ─── App Lifecycle ───────────────────────────────────────── */

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  app.quit();
});
