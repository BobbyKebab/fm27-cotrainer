const { autoUpdater } = require('electron-updater');

const GITHUB_OWNER = 'BobbyKebab';
const GITHUB_REPO = 'fm27-cotrainer';

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function initUpdater({ app, getWindow }) {
  let latestState = {
    state: 'idle',
    currentVersion: app.getVersion(),
    packaged: app.isPackaged,
    repoUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`
  };
  let manualCheck = false;

  const send = (payload) => {
    latestState = { ...latestState, ...payload };
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('update:status', latestState);
    }
  };

  if (app.isPackaged) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('checking-for-update', () => {
      send({ state: 'checking', manual: manualCheck, message: 'Prüfe GitHub Releases...' });
    });

    autoUpdater.on('update-available', (info) => {
      send({
        state: 'available',
        version: info.version,
        releaseUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/tag/v${info.version}`,
        message: `Update v${info.version} gefunden – wird heruntergeladen...`
      });
    });

    autoUpdater.on('download-progress', (progress) => {
      send({
        state: 'downloading',
        percent: Math.round(progress.percent || 0),
        message: `Lade Update v${latestState.version || ''} (${Math.round(progress.percent || 0)} %)...`
      });
    });

    autoUpdater.on('update-downloaded', (info) => {
      send({
        state: 'downloaded',
        version: info.version,
        percent: 100,
        message: `Update v${info.version} bereit zur Installation!`
      });
    });

    autoUpdater.on('update-not-available', () => {
      send({
        state: 'not-available',
        manual: manualCheck,
        message: `Du nutzt bereits die aktuellste Version (v${app.getVersion()}).`
      });
    });

    autoUpdater.on('error', (err) => {
      send({
        state: 'error',
        manual: manualCheck,
        message: `Update-Check fehlgeschlagen: ${err?.message || err}`
      });
    });
  }

  async function checkViaGitHubApi(isManual) {
    send({ state: 'checking', manual: isManual, message: 'Prüfe GitHub Releases...' });
    try {
      const res = await fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'fm27-cotrainer'
        },
        signal: AbortSignal.timeout(8000)
      });

      if (res.status === 404) {
        send({
          state: 'not-available',
          manual: isManual,
          message: `Noch kein GitHub Release online (lokal v${app.getVersion()}).`
        });
        return latestState;
      }

      if (!res.ok) {
        throw new Error(`GitHub API HTTP ${res.status}`);
      }

      const rel = await res.json();
      const latestVer = String(rel.tag_name || '').replace(/^v/i, '');
      const currentVer = app.getVersion();

      if (latestVer && compareSemver(latestVer, currentVer) > 0) {
        send({
          state: 'available-manual',
          manual: isManual,
          version: latestVer,
          releaseUrl: rel.html_url || latestState.repoUrl,
          message: `Neues Release v${latestVer} auf GitHub verfügbar!`
        });
      } else {
        send({
          state: 'not-available',
          manual: isManual,
          message: `Aktuellste Version installiert (v${currentVer}).`
        });
      }
    } catch (err) {
      send({
        state: 'error',
        manual: isManual,
        message: `GitHub Update-Check fehlgeschlagen: ${err.message}`
      });
    }
    return latestState;
  }

  async function checkForUpdates({ manual = false } = {}) {
    manualCheck = manual;
    if (app.isPackaged) {
      try {
        await autoUpdater.checkForUpdates();
      } catch (err) {
        send({ state: 'error', manual, message: err?.message || String(err) });
      }
      return latestState;
    }
    return checkViaGitHubApi(manual);
  }

  function installUpdate() {
    if (app.isPackaged && latestState.state === 'downloaded') {
      autoUpdater.quitAndInstall(false, true);
      return true;
    }
    return false;
  }

  function getStatus() {
    return latestState;
  }

  return { checkForUpdates, installUpdate, getStatus };
}

module.exports = { initUpdater, GITHUB_OWNER, GITHUB_REPO };
