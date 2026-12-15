const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');

const BEPINEX_URL = 'https://builds.bepinex.dev/projects/bepinex_be/791/BepInEx-Unity.IL2CPP-win-x64-6.0.0-be.791%2Bb782da4.zip';
const MCPFM_REPO_URL = 'https://github.com/FootballManagerMCP/FootballManagerMCP.git';

function execFileAsync(file, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: opts.timeout || 15000, ...opts }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err ? err.code : 0, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function runProcessStream(file, args, { cwd, onLog } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { cwd, windowsHide: true });
    let combined = '';
    const handleChunk = (chunk) => {
      const text = chunk.toString('utf8');
      combined += text;
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      for (const line of lines) onLog?.(line);
    };
    child.stdout.on('data', handleChunk);
    child.stderr.on('data', handleChunk);
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) resolve(combined);
      else reject(new Error(`Prozess beendet mit Code ${code}. ${combined.slice(-300)}`));
    });
  });
}

function isFm27Dir(dir) {
  if (!dir || typeof dir !== 'string') return false;
  try {
    return fs.existsSync(path.join(dir, 'fm.exe'));
  } catch {
    return false;
  }
}

function parseSteamLibraryFolders() {
  const roots = [
    'C:\\Program Files (x86)\\Steam',
    'C:\\Program Files\\Steam',
    'D:\\Steam',
    'D:\\SteamLibrary',
    'E:\\SteamLibrary'
  ];
  const found = new Set();
  for (const r of roots) {
    found.add(path.join(r, 'steamapps', 'common', 'Football Manager 27'));
    const vdf = path.join(r, 'steamapps', 'libraryfolders.vdf');
    if (fs.existsSync(vdf)) {
      try {
        const content = fs.readFileSync(vdf, 'utf8');
        const regex = /"path"\s+"([^"]+)"/g;
        let m;
        while ((m = regex.exec(content)) !== null) {
          const libPath = m[1].replace(/\\\\/g, '\\');
          found.add(path.join(libPath, 'steamapps', 'common', 'Football Manager 27'));
        }
      } catch {}
    }
  }
  return [...found];
}

function detectFm27Dir(savedDir) {
  if (isFm27Dir(savedDir)) return savedDir;

  const candidates = [];
  const drives = ['C', 'D', 'E', 'F', 'G'];
  // Prefer Game Pass / active installs with BepInEx if multiple copies exist
  for (const d of drives) {
    candidates.push(`${d}:\\Games\\Football Manager 27\\Content`);
    candidates.push(`${d}:\\XboxGames\\Football Manager 27\\Content`);
    candidates.push(`${d}:\\Program Files\\ModifiableWindowsApps\\Football Manager 27`);
    candidates.push(`${d}:\\Epic Games\\FootballManager27`);
  }
  candidates.push(...parseSteamLibraryFolders());

  const valid = [];
  const seen = new Set();
  for (const c of candidates) {
    const norm = path.normalize(c);
    if (seen.has(norm.toLowerCase())) continue;
    seen.add(norm.toLowerCase());
    if (isFm27Dir(norm)) valid.push(norm);
  }

  if (valid.length === 0) return '';
  // If user has both Game Pass & Steam, prefer the one that already has BepInEx/MCPFM installed
  const withPlugin = valid.find(d => fs.existsSync(path.join(d, 'BepInEx', 'plugins', 'MCPFM', 'FootballManager.Plugin.dll')));
  if (withPlugin) return withPlugin;
  const withBep = valid.find(d => fs.existsSync(path.join(d, 'BepInEx', 'core', 'BepInEx.Core.dll')));
  if (withBep) return withBep;
  return valid[0];
}

function findDotnetExe() {
  const userDotnet = process.env.USERPROFILE ? path.join(process.env.USERPROFILE, '.dotnet', 'dotnet.exe') : '';
  if (userDotnet && fs.existsSync(userDotnet)) return userDotnet;
  return 'dotnet';
}

function findApiDllInDir(mcpfmDir) {
  if (!mcpfmDir) return '';
  const candidates = [
    path.join(mcpfmDir, 'src', 'FootballManager', 'FootballManager.Api', 'bin', 'Release', 'net10.0', 'FootballManager.Api.dll'),
    path.join(mcpfmDir, 'src', 'FootballManager', 'FootballManager.Api', 'bin', 'Debug', 'net10.0', 'FootballManager.Api.dll')
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return '';
}

function getDefaultMcpfmDir() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(localAppData, 'FM27-CoTrainer', 'MCPFM');
}

function detectMcpfmDir(savedDir) {
  const candidates = [
    savedDir,
    getDefaultMcpfmDir(),
    'E:\\Codes\\tools\\fm\\MCPFM',
    'C:\\Code\\MCPFM',
    path.join(os.homedir(), 'MCPFM')
  ].filter(Boolean);

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'src', 'FootballManager', 'FootballManager.Api', 'FootballManager.Api.csproj'))) {
      return dir;
    }
  }
  return '';
}

async function isUrlUp(url, timeoutMs = 900) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return res.ok || res.status === 503;
  } catch {
    return false;
  }
}

async function isFmRunning() {
  const res = await execFileAsync('tasklist', ['/FI', 'IMAGENAME eq fm.exe', '/NH'], { timeout: 4000 });
  return res.ok && /fm\.exe/i.test(res.stdout);
}

function getBepInExPauseDir() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(localAppData, 'FM27-CoTrainer', 'bepinex_paused');
}

function moveFileSafe(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.copyFileSync(src, dest);
    fs.unlinkSync(src);
  }
}

async function detectEnvironment(cfg = {}) {
  const fm27Dir = detectFm27Dir(cfg.fm27Dir);
  const mcpfmDir = detectMcpfmDir(cfg.mcpfmDir);
  const apiDll = findApiDllInDir(mcpfmDir);
  const pauseDir = getBepInExPauseDir();

  const bepinexCoreExists = Boolean(fm27Dir && fs.existsSync(path.join(fm27Dir, 'BepInEx', 'core', 'BepInEx.Core.dll')));
  const winhttpActive = Boolean(fm27Dir && fs.existsSync(path.join(fm27Dir, 'winhttp.dll')));
  const doorstopActive = Boolean(fm27Dir && fs.existsSync(path.join(fm27Dir, 'doorstop_config.ini')));
  const winhttpPaused = fs.existsSync(path.join(pauseDir, 'winhttp.dll'));

  const bepinexInstalled = Boolean(bepinexCoreExists && winhttpActive && doorstopActive);
  const bepinexPaused = Boolean(bepinexCoreExists && !winhttpActive && winhttpPaused);

  const bepinexInteropReady = Boolean(
    fm27Dir &&
    (fs.existsSync(path.join(fm27Dir, 'BepInEx', 'interop', 'FM.UI.dll')) ||
     fs.existsSync(path.join(fm27Dir, 'BepInEx', 'interop', 'SI.UI.dll')))
  );

  const pluginPath = fm27Dir ? path.join(fm27Dir, 'BepInEx', 'plugins', 'MCPFM', 'FootballManager.Plugin.dll') : '';
  const pluginInstalled = Boolean(pluginPath && fs.existsSync(pluginPath));

  let pluginOutdated = false;
  if (fm27Dir && pluginInstalled) {
    try {
      const pluginMtime = fs.statSync(pluginPath).mtimeMs;
      const fmExeMtime = fs.statSync(path.join(fm27Dir, 'fm.exe')).mtimeMs;
      const gaPath = path.join(fm27Dir, 'GameAssembly.dll');
      const gaMtime = fs.existsSync(gaPath) ? fs.statSync(gaPath).mtimeMs : 0;
      // Flag if FM27 executable/GameAssembly was updated more than 2 minutes after the plugin build
      if (Math.max(fmExeMtime, gaMtime) > pluginMtime + 120000) {
        pluginOutdated = true;
      }
    } catch {}
  }

  const dotnetExe = findDotnetExe();
  const [dotnetRes, gitRes, apiRunning, bridgeRunning, fmRunning] = await Promise.all([
    execFileAsync(dotnetExe, ['--list-sdks'], { timeout: 5000 }),
    execFileAsync('git', ['--version'], { timeout: 4000 }),
    isUrlUp('http://localhost:5120/health', 1500),
    isUrlUp('http://localhost:5121/status', 1500),
    isFmRunning()
  ]);

  const dotnet10Installed = dotnetRes.ok && /^10\./m.test(dotnetRes.stdout);
  const gitInstalled = gitRes.ok;

  const ready = Boolean(fm27Dir && bepinexInstalled && pluginInstalled && !pluginOutdated && (apiRunning || apiDll));
  const missing = [];
  if (!fm27Dir) missing.push('FM27-Ordner');
  if (bepinexPaused) missing.push('BepInEx pausiert');
  else if (!bepinexInstalled) missing.push('BepInEx 6');
  else if (!bepinexInteropReady && !pluginInstalled) missing.push('BepInEx-Erststart');
  if (!pluginInstalled) missing.push('MCPFM Spiel-Plugin');
  else if (pluginOutdated) missing.push('FM27-Patch erkannt (Plugin neu bauen)');
  if (!apiRunning && !apiDll) missing.push('MCPFM API-Server');

  return {
    ready,
    missing,
    fm27Dir,
    fmRunning,
    bepinexInstalled,
    bepinexPaused,
    bepinexInteropReady,
    pluginInstalled,
    pluginOutdated,
    mcpfmDir,
    apiDll,
    apiRunning,
    bridgeRunning,
    dotnet10Installed,
    dotnetExe,
    gitInstalled,
    defaultMcpfmDir: getDefaultMcpfmDir()
  };
}

async function pauseBepInEx({ fm27Dir, onProgress }) {
  if (!isFm27Dir(fm27Dir)) throw new Error('Kein gültiger FM27-Ordner gefunden.');
  if (await isFmRunning()) throw new Error('Bitte schließe Football Manager 27 zuerst.');
  const pauseDir = getBepInExPauseDir();
  fs.mkdirSync(pauseDir, { recursive: true });
  let moved = 0;
  for (const f of ['winhttp.dll', 'doorstop_config.ini']) {
    const src = path.join(fm27Dir, f);
    if (fs.existsSync(src)) {
      moveFileSafe(src, path.join(pauseDir, f));
      moved++;
    }
  }
  if (moved === 0) throw new Error('Keine aktiven BepInEx-Loader-Dateien (winhttp.dll) im FM27-Ordner gefunden.');
  onProgress?.('⏸️ BepInEx Mod-Loader pausiert (Dateien sicher zwischengespeichert). Starte FM27 jetzt einmal normal bis ins Hauptmenü, schließe es danach wieder und klicke auf „Wieder aktivieren“.');
  return { ok: true };
}

async function resumeBepInEx({ fm27Dir, onProgress }) {
  if (!isFm27Dir(fm27Dir)) throw new Error('Kein gültiger FM27-Ordner gefunden.');
  if (await isFmRunning()) throw new Error('Bitte schließe Football Manager 27 zuerst.');
  const pauseDir = getBepInExPauseDir();
  let moved = 0;
  for (const f of ['winhttp.dll', 'doorstop_config.ini']) {
    const src = path.join(pauseDir, f);
    if (fs.existsSync(src)) {
      moveFileSafe(src, path.join(fm27Dir, f));
      moved++;
    }
  }
  if (moved === 0) throw new Error('Keine pausierten BepInEx-Dateien zum Wiederherstellen gefunden.');
  onProgress?.('▶️ BepInEx Mod-Loader wieder aktiviert! Falls es ein FM27-Update gab, klicke jetzt noch auf „MCPFM neu bauen“.');
  return { ok: true };
}

async function installBepInEx({ fm27Dir, onProgress }) {
  if (!isFm27Dir(fm27Dir)) {
    throw new Error('Kein gültiger FM27-Ordner gewählt (fm.exe nicht gefunden).');
  }
  if (await isFmRunning()) {
    throw new Error('Bitte schließe zuerst Football Manager 27, bevor BepInEx installiert wird!');
  }

  onProgress?.('Lade BepInEx 6.0.0-be.791 (IL2CPP Win x64) herunter...');
  const res = await fetch(BEPINEX_URL, { signal: AbortSignal.timeout(120000) });
  if (!res.ok) {
    throw new Error(`Download fehlgeschlagen (HTTP ${res.status}).`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const tmpZip = path.join(os.tmpdir(), `bepinex-fm27-${Date.now()}.zip`);
  fs.writeFileSync(tmpZip, buf);

  try {
    onProgress?.(`Entpacke BepInEx in ${fm27Dir}...`);
    const psScript = `Expand-Archive -LiteralPath '${tmpZip.replace(/'/g, "''")}' -DestinationPath '${fm27Dir.replace(/'/g, "''")}' -Force`;
    await runProcessStream('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      onLog: (line) => onProgress?.(line)
    });
  } finally {
    try { fs.unlinkSync(tmpZip); } catch {}
  }

  if (!fs.existsSync(path.join(fm27Dir, 'BepInEx', 'core', 'BepInEx.Core.dll'))) {
    throw new Error('Entpacken abgeschlossen, aber BepInEx.Core.dll wurde nicht gefunden. Evtl. Schreibrechte im Spieleordner prüfen.');
  }
  onProgress?.('✅ BepInEx 6 erfolgreich installiert! Starte FM27 jetzt EINMAL kurz bis zum Hauptmenü und schließe es danach wieder.');
  return { ok: true };
}

async function installPrereqWithWinget({ which, onProgress }) {
  const pkgId = which === 'git' ? 'Git.Git' : 'Microsoft.DotNet.SDK.10';
  onProgress?.(`Installiere ${pkgId} via Windows winget...`);
  await runProcessStream('winget', ['install', '--id', pkgId, '-e', '--accept-source-agreements', '--accept-package-agreements'], {
    onLog: (line) => onProgress?.(line)
  });
  onProgress?.(`✅ ${pkgId} installiert! Eventuell App kurz neu starten, damit der neue PATH erkannt wird.`);
  return { ok: true };
}

async function installMcpfm({ fm27Dir, mcpfmDir, onProgress }) {
  if (!isFm27Dir(fm27Dir)) {
    throw new Error('Kein gültiger FM27-Ordner gewählt (fm.exe nicht gefunden).');
  }
  if (await isFmRunning()) {
    throw new Error('Bitte schließe Football Manager 27 kurz, damit das Plugin installiert werden kann.');
  }

  const interopOk = fs.existsSync(path.join(fm27Dir, 'BepInEx', 'interop', 'FM.UI.dll')) ||
                    fs.existsSync(path.join(fm27Dir, 'BepInEx', 'interop', 'SI.UI.dll'));
  if (!interopOk) {
    throw new Error('BepInEx-Interop-Dateien fehlen noch! Starte FM27 nach der BepInEx-Installation einmal kurz bis zum Hauptmenü und schließe es wieder.');
  }

  const dotnetExe = findDotnetExe();
  const sdkCheck = await execFileAsync(dotnetExe, ['--list-sdks'], { timeout: 5000 });
  if (!sdkCheck.ok || !/^10\./m.test(sdkCheck.stdout)) {
    throw new Error('.NET 10 SDK wird zum Bauen von MCPFM benötigt (bitte zuerst oben installieren).');
  }

  const gitCheck = await execFileAsync('git', ['--version'], { timeout: 4000 });
  if (!gitCheck.ok) {
    throw new Error('Git wird zum Herunterladen von MCPFM benötigt (bitte zuerst oben installieren).');
  }

  const targetDir = mcpfmDir || getDefaultMcpfmDir();
  fs.mkdirSync(path.dirname(targetDir), { recursive: true });

  if (fs.existsSync(path.join(targetDir, '.git'))) {
    onProgress?.(`Aktualisiere vorhandenes MCPFM in ${targetDir}...`);
    await runProcessStream('git', ['pull', '--rebase', '--autostash', 'origin', 'main'], { cwd: targetDir, onLog: (l) => onProgress?.(l) });
  } else {
    onProgress?.(`Lade MCPFM von GitHub nach ${targetDir}...`);
    await runProcessStream('git', ['clone', MCPFM_REPO_URL, targetDir], { onLog: (l) => onProgress?.(l) });
  }

  onProgress?.('Baue & installiere MCPFM Spiel-Plugin (FootballManager.Plugin.dll)...');
  await runProcessStream(
    dotnetExe,
    ['build', 'src\\Plugin\\FootballManager.Plugin', `-p:FM27Dir=${fm27Dir}`],
    { cwd: targetDir, onLog: (l) => onProgress?.(l) }
  );

  onProgress?.('Baue MCPFM API-Server (localhost:5120)...');
  await runProcessStream(
    dotnetExe,
    ['build', 'src\\FootballManager\\FootballManager.Api'],
    { cwd: targetDir, onLog: (l) => onProgress?.(l) }
  );

  const pluginDll = path.join(fm27Dir, 'BepInEx', 'plugins', 'MCPFM', 'FootballManager.Plugin.dll');
  if (!fs.existsSync(pluginDll)) {
    throw new Error('Build fertig, aber FootballManager.Plugin.dll wurde nicht im FM27-Ordner gefunden.');
  }

  onProgress?.('✅ MCPFM Spiel-Plugin & API-Server erfolgreich installiert!');
  return { ok: true, mcpfmDir: targetDir, apiDll: findApiDllInDir(targetDir) };
}

module.exports = {
  BEPINEX_URL,
  MCPFM_REPO_URL,
  detectEnvironment,
  findApiDllInDir,
  findDotnetExe,
  installBepInEx,
  pauseBepInEx,
  resumeBepInEx,
  installMcpfm,
  installPrereqWithWinget
};
