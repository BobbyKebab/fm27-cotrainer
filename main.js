const { app, BrowserWindow, globalShortcut, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const fmApi = require('./src/fmApi');
const { runCoTrainerTurn } = require('./src/geminiAgent');
const { initUpdater } = require('./src/updater');
const setupManager = require('./src/setupManager');

const FM_API_DIR = process.env.FM27_API_DIR || 'E:\\Codes\\tools\\fm\\MCPFM\\src\\FootballManager\\FootballManager.Api';
const FM_API_DLL = path.join(FM_API_DIR, 'bin', 'Debug', 'net10.0', 'FootballManager.Api.dll');
const DOTNET_EXE = process.env.USERPROFILE ? path.join(process.env.USERPROFILE, '.dotnet', 'dotnet.exe') : 'dotnet';

let mainWindow = null;
let apiProcess = null;
let currentHotkey = null;
let updater = null;

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function getHistoryPath() {
  return path.join(app.getPath('userData'), 'history.json');
}

function loadConfig() {
  const defaults = {
    apiKey: '',
    model: 'gemini-3.8-flash',
    hotkey: 'Alt+C',
    alwaysOnTop: true,
    opacity: 0.96,
    fm27Dir: '',
    mcpfmDir: ''
  };
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8').replace(/^\uFEFF/, '');
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

function saveConfig(cfg) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(getConfigPath(), JSON.stringify(cfg, null, 2), 'utf8');
}

function loadHistory() {
  try {
    const raw = fs.readFileSync(getHistoryPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(messages) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(getHistoryPath(), JSON.stringify(messages.slice(-60), null, 2), 'utf8');
}

async function ensureFmApiRunning() {
  try {
    const res = await fetch('http://localhost:5120/health', { signal: AbortSignal.timeout(1500) });
    if (res.ok) return true;
  } catch {}

  const cfg = loadConfig();
  const env = await setupManager.detectEnvironment(cfg);
  const apiDll = env.apiDll || (fs.existsSync(FM_API_DLL) ? FM_API_DLL : '');
  if (!apiDll) return false;

  const apiCwd = path.resolve(path.dirname(apiDll), '..', '..', '..');
  const dotnetCmd = setupManager.findDotnetExe();
  apiProcess = spawn(dotnetCmd, [apiDll, '--urls', 'http://localhost:5120'], {
    cwd: fs.existsSync(apiCwd) ? apiCwd : path.dirname(apiDll),
    windowsHide: true,
    stdio: 'ignore'
  });
  apiProcess.on('exit', () => { apiProcess = null; });
  return true;
}

function registerOverlayHotkey(hotkey) {
  if (currentHotkey) {
    try { globalShortcut.unregister(currentHotkey); } catch {}
    currentHotkey = null;
  }
  if (!hotkey) return false;
  try {
    const ok = globalShortcut.register(hotkey, () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible() && mainWindow.isFocused()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    });
    if (ok) currentHotkey = hotkey;
    return ok;
  } catch {
    return false;
  }
}

function createWindow() {
  const cfg = loadConfig();

  mainWindow = new BrowserWindow({
    width: 1080,
    height: 740,
    minWidth: 780,
    minHeight: 540,
    frame: false,
    transparent: false,
    backgroundColor: '#0f1419',
    alwaysOnTop: Boolean(cfg.alwaysOnTop),
    opacity: Math.max(0.55, Math.min(1, Number(cfg.opacity) || 0.96)),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (cfg.alwaysOnTop) {
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
  }

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  registerOverlayHotkey(cfg.hotkey || 'Alt+C');

  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  await ensureFmApiRunning();
  createWindow();

  updater = initUpdater({ app, getWindow: () => mainWindow });
  setTimeout(() => {
    updater?.checkForUpdates({ manual: false });
  }, 5000);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (apiProcess) {
    try { apiProcess.kill(); } catch {}
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// IPC Handlers
ipcMain.handle('config:get', () => loadConfig());

ipcMain.handle('config:save', (_ev, patch) => {
  const next = { ...loadConfig(), ...patch };
  saveConfig(next);
  if (mainWindow) {
    mainWindow.setAlwaysOnTop(Boolean(next.alwaysOnTop), next.alwaysOnTop ? 'screen-saver' : 'normal');
    mainWindow.setOpacity(Math.max(0.55, Math.min(1, Number(next.opacity) || 0.96)));
  }
  const hotkeyOk = registerOverlayHotkey(next.hotkey || 'Alt+C');
  return { config: next, hotkeyOk };
});

ipcMain.handle('history:get', () => loadHistory());
ipcMain.handle('history:save', (_ev, msgs) => {
  saveHistory(msgs || []);
  return true;
});
ipcMain.handle('history:clear', () => {
  saveHistory([]);
  return true;
});

ipcMain.handle('dashboard:refresh', async () => {
  try {
    return await fmApi.getDashboardSnapshot();
  } catch (err) {
    return { connected: false, error: err.message };
  }
});

ipcMain.handle('chat:send', async (event, { userText, history }) => {
  const cfg = loadConfig();
  return runCoTrainerTurn({
    apiKey: cfg.apiKey,
    model: cfg.model || 'gemini-3.8-flash',
    history: history || [],
    userText,
    onStatus: (statusText) => {
      event.sender.send('chat:status', statusText);
    }
  });
});

ipcMain.handle('window:minimize', () => mainWindow?.minimize());
ipcMain.handle('window:hide', () => mainWindow?.hide());
ipcMain.handle('window:close', () => mainWindow?.close());
ipcMain.handle('window:togglePin', () => {
  const cfg = loadConfig();
  cfg.alwaysOnTop = !cfg.alwaysOnTop;
  saveConfig(cfg);
  if (mainWindow) {
    mainWindow.setAlwaysOnTop(cfg.alwaysOnTop, cfg.alwaysOnTop ? 'screen-saver' : 'normal');
  }
  return cfg.alwaysOnTop;
});
ipcMain.handle('window:setOpacity', (_ev, val) => {
  const op = Math.max(0.55, Math.min(1, Number(val) || 0.96));
  const cfg = loadConfig();
  cfg.opacity = op;
  saveConfig(cfg);
  mainWindow?.setOpacity(op);
  return op;
});
ipcMain.handle('shell:openExternal', (_ev, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    shell.openExternal(url);
  }
});

ipcMain.handle('update:check', () => updater?.checkForUpdates({ manual: true }));
ipcMain.handle('update:install', () => updater?.installUpdate());
ipcMain.handle('update:status', () => updater?.getStatus() || { currentVersion: app.getVersion(), state: 'idle' });

// Setup Auto-Detect & 1-Click Installer Handlers
ipcMain.handle('setup:detect', async () => {
  const cfg = loadConfig();
  const status = await setupManager.detectEnvironment(cfg);
  let changed = false;
  if (!cfg.fm27Dir && status.fm27Dir) { cfg.fm27Dir = status.fm27Dir; changed = true; }
  if (!cfg.mcpfmDir && status.mcpfmDir) { cfg.mcpfmDir = status.mcpfmDir; changed = true; }
  if (changed) saveConfig(cfg);
  return status;
});

ipcMain.handle('setup:pickFm27Dir', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Football Manager 27 Spieleordner wählen (enthält fm.exe)',
    properties: ['openDirectory']
  });
  if (res.canceled || !res.filePaths?.[0]) {
    return { canceled: true, status: await setupManager.detectEnvironment(loadConfig()) };
  }
  const picked = res.filePaths[0];
  if (!fs.existsSync(path.join(picked, 'fm.exe'))) {
    // Check if user selected parent folder of Game Pass Content/
    const contentSub = path.join(picked, 'Content');
    if (fs.existsSync(path.join(contentSub, 'fm.exe'))) {
      const cfg = loadConfig();
      cfg.fm27Dir = contentSub;
      saveConfig(cfg);
      return { canceled: false, status: await setupManager.detectEnvironment(cfg) };
    }
    throw new Error('In diesem Ordner wurde keine fm.exe gefunden. Bitte den Ordner mit der fm.exe (bei Game Pass meist "...\\Football Manager 27\\Content") wählen.');
  }
  const cfg = loadConfig();
  cfg.fm27Dir = picked;
  saveConfig(cfg);
  return { canceled: false, status: await setupManager.detectEnvironment(cfg) };
});

ipcMain.handle('setup:installBepInEx', async (event) => {
  const cfg = loadConfig();
  const env = await setupManager.detectEnvironment(cfg);
  await setupManager.installBepInEx({
    fm27Dir: env.fm27Dir,
    onProgress: (line) => event.sender.send('setup:progress', line)
  });
  return setupManager.detectEnvironment(loadConfig());
});

ipcMain.handle('setup:installPrereq', async (event, which) => {
  await setupManager.installPrereqWithWinget({
    which,
    onProgress: (line) => event.sender.send('setup:progress', line)
  });
  return setupManager.detectEnvironment(loadConfig());
});

ipcMain.handle('setup:installMcpfm', async (event) => {
  const cfg = loadConfig();
  const env = await setupManager.detectEnvironment(cfg);
  const result = await setupManager.installMcpfm({
    fm27Dir: env.fm27Dir,
    mcpfmDir: env.mcpfmDir || cfg.mcpfmDir,
    onProgress: (line) => event.sender.send('setup:progress', line)
  });
  if (result.mcpfmDir) {
    cfg.mcpfmDir = result.mcpfmDir;
    saveConfig(cfg);
  }
  await ensureFmApiRunning();
  return setupManager.detectEnvironment(loadConfig());
});

ipcMain.handle('setup:startApi', async () => {
  await ensureFmApiRunning();
  await new Promise(r => setTimeout(r, 1500));
  return setupManager.detectEnvironment(loadConfig());
});
