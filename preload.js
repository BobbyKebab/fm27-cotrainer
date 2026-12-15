const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('coTrainer', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  saveConfig: (patch) => ipcRenderer.invoke('config:save', patch),
  getHistory: () => ipcRenderer.invoke('history:get'),
  saveHistory: (msgs) => ipcRenderer.invoke('history:save', msgs),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  refreshDashboard: () => ipcRenderer.invoke('dashboard:refresh'),
  sendChat: (payload) => ipcRenderer.invoke('chat:send', payload),
  onChatStatus: (cb) => {
    const handler = (_ev, text) => cb(text);
    ipcRenderer.on('chat:status', handler);
    return () => ipcRenderer.removeListener('chat:status', handler);
  },
  minimize: () => ipcRenderer.invoke('window:minimize'),
  hide: () => ipcRenderer.invoke('window:hide'),
  close: () => ipcRenderer.invoke('window:close'),
  togglePin: () => ipcRenderer.invoke('window:togglePin'),
  setOpacity: (val) => ipcRenderer.invoke('window:setOpacity', val),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  getUpdateStatus: () => ipcRenderer.invoke('update:status'),
  onUpdateStatus: (cb) => {
    const handler = (_ev, data) => cb(data);
    ipcRenderer.on('update:status', handler);
    return () => ipcRenderer.removeListener('update:status', handler);
  },
  detectSetup: () => ipcRenderer.invoke('setup:detect'),
  pickFm27Dir: () => ipcRenderer.invoke('setup:pickFm27Dir'),
  installBepInEx: () => ipcRenderer.invoke('setup:installBepInEx'),
  pauseBepInEx: () => ipcRenderer.invoke('setup:pauseBepInEx'),
  resumeBepInEx: () => ipcRenderer.invoke('setup:resumeBepInEx'),
  installPrereq: (which) => ipcRenderer.invoke('setup:installPrereq', which),
  installMcpfm: () => ipcRenderer.invoke('setup:installMcpfm'),
  startMcpfmApi: () => ipcRenderer.invoke('setup:startApi'),
  onSetupProgress: (cb) => {
    const handler = (_ev, line) => cb(line);
    ipcRenderer.on('setup:progress', handler);
    return () => ipcRenderer.removeListener('setup:progress', handler);
  },
  listMods: () => ipcRenderer.invoke('mods:list'),
  pickModUserDir: () => ipcRenderer.invoke('mods:pickUserDir'),
  pickModFiles: () => ipcRenderer.invoke('mods:pickFile'),
  pickModFolder: () => ipcRenderer.invoke('mods:pickFolder'),
  installMod: (payload) => ipcRenderer.invoke('mods:install', payload),
  toggleMod: (mod) => ipcRenderer.invoke('mods:toggle', mod),
  deleteMod: (mod) => ipcRenderer.invoke('mods:delete', mod),
  openModPath: (targetPath) => ipcRenderer.invoke('mods:openPath', targetPath),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  onModsProgress: (cb) => {
    const handler = (_ev, line) => cb(line);
    ipcRenderer.on('mods:progress', handler);
    return () => ipcRenderer.removeListener('mods:progress', handler);
  }
});
