const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');

const GRAPHIC_CATEGORIES = ['kits', 'logos', 'faces'];
const ALL_CATEGORIES = ['kits', 'logos', 'faces', 'lnc', 'editor', 'skins'];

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
      else reject(new Error(`Befehl fehlgeschlagen (Code ${code}): ${combined.slice(-300)}`));
    });
  });
}

async function detectFm27UserDir(savedUserDir) {
  if (savedUserDir && fs.existsSync(savedUserDir)) return savedUserDir;

  const candidates = [];
  // Query actual Windows MyDocuments folder (handles moved Documents like D:\Docs)
  const psRes = await execFileAsync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    "[Environment]::GetFolderPath('MyDocuments')"
  ], { timeout: 5000 });
  if (psRes.ok && psRes.stdout.trim()) {
    candidates.push(path.join(psRes.stdout.trim(), 'Sports Interactive', 'Football Manager 27'));
  }

  candidates.push(
    path.join(os.homedir(), 'Documents', 'Sports Interactive', 'Football Manager 27'),
    'D:\\Docs\\Sports Interactive\\Football Manager 27',
    'D:\\Documents\\Sports Interactive\\Football Manager 27',
    'E:\\Documents\\Sports Interactive\\Football Manager 27'
  );

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }

  // Fallback to default path under Windows MyDocuments even if not created yet
  return candidates[0] || path.join(os.homedir(), 'Documents', 'Sports Interactive', 'Football Manager 27');
}

function getDbLncDirs(fm27GameDir) {
  if (!fm27GameDir) return [];
  const dbRoot = path.join(fm27GameDir, 'shared', 'data', 'database', 'db');
  if (!fs.existsSync(dbRoot)) return [];
  try {
    const entries = fs.readdirSync(dbRoot, { withFileTypes: true });
    const dirs = [];
    for (const e of entries) {
      if (!e.isDirectory() || !/^\d{4}$/.test(e.name)) continue;
      const lncAll = path.join(dbRoot, e.name, 'lnc', 'all');
      if (fs.existsSync(lncAll)) dirs.push(lncAll);
    }
    return dirs.sort();
  } catch {
    return [];
  }
}

function isDirEntry(parentDir, dirent) {
  if (dirent.isDirectory()) return true;
  if (dirent.isSymbolicLink()) {
    try { return fs.statSync(path.join(parentDir, dirent.name)).isDirectory(); } catch { return false; }
  }
  return false;
}

function getDirStats(dirPath, maxEntries = 25000) {
  let files = 0;
  let images = 0;
  let bytes = 0;
  let hasConfigXml = false;
  let truncated = false;

  const stack = [dirPath];
  while (stack.length > 0) {
    const cur = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const full = path.join(cur, e.name);
      if (isDirEntry(cur, e)) {
        stack.push(full);
      } else if (e.isFile()) {
        files++;
        const lower = e.name.toLowerCase();
        if (lower === 'config.xml') hasConfigXml = true;
        if (/\.(png|jpg|jpeg|webp|dds|tga)$/.test(lower)) images++;
        try { bytes += fs.statSync(full).size; } catch {}
        if (files >= maxEntries) {
          truncated = true;
          return { files, images, bytes, hasConfigXml, truncated };
        }
      }
    }
  }
  return { files, images, bytes, hasConfigXml, truncated };
}

function findFirstConfigXml(dirPath, maxDepth = 4) {
  const queue = [{ dir: dirPath, depth: 0 }];
  while (queue.length > 0) {
    const { dir, depth } = queue.shift();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isFile() && e.name.toLowerCase() === 'config.xml') return full;
      if (e.isDirectory() && depth < maxDepth) queue.push({ dir: full, depth: depth + 1 });
    }
  }
  return '';
}

function classifyGraphicsFolder(folderPath, folderName) {
  const lower = folderName.toLowerCase();
  if (/(^|[\s_-])(kit|kits|trikot|trikots|shirt|shirts|2d|3d)([\s_-]|$)/.test(lower)) return 'kits';
  if (/(^|[\s_-])(face|faces|facepack|cutout|df11|newgan|gesicht)([\s_-]|$)/.test(lower)) return 'faces';
  if (/(^|[\s_-])(logo|logos|tcm|wappen|badge|metallic|serie a|bundesliga|premier)([\s_-]|$)/.test(lower)) return 'logos';

  const cfgPath = findFirstConfigXml(folderPath, 3);
  if (cfgPath) {
    try {
      const sample = fs.readFileSync(cfgPath, 'utf8').slice(0, 6000).toLowerCase();
      if (sample.includes('/kits/') || sample.includes('graphics/pictures/team/') && sample.includes('kits')) return 'kits';
      if (sample.includes('/person/') || sample.includes('/portrait')) return 'faces';
      if (sample.includes('/logo') || sample.includes('/club/') || sample.includes('/comp/')) return 'logos';
    } catch {}
  }
  return 'logos';
}

function scanDirectoryEntries(baseDir, category, enabled) {
  if (!baseDir || !fs.existsSync(baseDir)) return [];
  const mods = [];
  let entries;
  try {
    entries = fs.readdirSync(baseDir, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const e of entries) {
    if (!isDirEntry(baseDir, e) || e.name.startsWith('.')) continue;
    const full = path.join(baseDir, e.name);
    const stats = getDirStats(full);
    mods.push({
      id: `${category}:${enabled ? 'on' : 'off'}:${e.name}`,
      name: e.name,
      category,
      enabled,
      type: 'folder',
      path: full,
      files: stats.files,
      images: stats.images,
      bytes: stats.bytes,
      hasConfigXml: stats.hasConfigXml,
      truncated: stats.truncated
    });
  }
  return mods;
}

async function listInstalledMods({ fm27UserDir, fm27GameDir }) {
  const userDir = await detectFm27UserDir(fm27UserDir);
  const graphicsDir = path.join(userDir, 'graphics');
  const disabledRoot = path.join(userDir, '_disabled_mods');
  const mods = [];

  // 1. Graphics (active): standard category subdirs + top-level packs directly inside graphics/
  if (fs.existsSync(graphicsDir)) {
    const topEntries = fs.readdirSync(graphicsDir, { withFileTypes: true });
    for (const e of topEntries) {
      if (!isDirEntry(graphicsDir, e) || e.name.startsWith('.')) continue;
      const full = path.join(graphicsDir, e.name);
      const lower = e.name.toLowerCase();

      if (lower === 'kits' || lower === 'logos' || lower === 'faces' || lower === 'players') {
        const cat = lower === 'players' ? 'faces' : lower;
        const subDirs = fs.readdirSync(full, { withFileTypes: true }).filter(d => isDirEntry(full, d) && !d.name.startsWith('.'));
        if (subDirs.length > 0 && !fs.existsSync(path.join(full, 'config.xml'))) {
          mods.push(...scanDirectoryEntries(full, cat, true));
        } else {
          const stats = getDirStats(full);
          if (stats.files > 0) {
            mods.push({
              id: `${cat}:on:${e.name}`,
              name: e.name,
              category: cat,
              enabled: true,
              type: 'folder',
              path: full,
              files: stats.files,
              images: stats.images,
              bytes: stats.bytes,
              hasConfigXml: stats.hasConfigXml,
              truncated: stats.truncated
            });
          }
        }
      } else {
        const cat = classifyGraphicsFolder(full, e.name);
        const stats = getDirStats(full);
        mods.push({
          id: `${cat}:on:root:${e.name}`,
          name: e.name,
          category: cat,
          enabled: true,
          type: 'folder',
          path: full,
          files: stats.files,
          images: stats.images,
          bytes: stats.bytes,
          hasConfigXml: stats.hasConfigXml,
          truncated: stats.truncated
        });
      }
    }
  }

  // 2. Skins (active)
  mods.push(...scanDirectoryEntries(path.join(userDir, 'skins'), 'skins', true));

  // 3. Editor Data (.fmf active)
  const editorDir = path.join(userDir, 'editor data');
  if (fs.existsSync(editorDir)) {
    for (const e of fs.readdirSync(editorDir, { withFileTypes: true })) {
      if (!e.isFile() || !e.name.toLowerCase().endsWith('.fmf')) continue;
      const full = path.join(editorDir, e.name);
      let bytes = 0;
      try { bytes = fs.statSync(full).size; } catch {}
      mods.push({
        id: `editor:on:${e.name}`,
        name: e.name,
        category: 'editor',
        enabled: true,
        type: 'file',
        path: full,
        files: 1,
        images: 0,
        bytes,
        hasConfigXml: false
      });
    }
  }

  // 4. Disabled mods (_disabled_mods/<category>/*)
  if (fs.existsSync(disabledRoot)) {
    for (const cat of ['kits', 'logos', 'faces', 'skins']) {
      mods.push(...scanDirectoryEntries(path.join(disabledRoot, cat), cat, false));
    }
    const disEditor = path.join(disabledRoot, 'editor');
    if (fs.existsSync(disEditor)) {
      for (const e of fs.readdirSync(disEditor, { withFileTypes: true })) {
        if (!e.isFile() || !e.name.toLowerCase().endsWith('.fmf')) continue;
        const full = path.join(disEditor, e.name);
        let bytes = 0;
        try { bytes = fs.statSync(full).size; } catch {}
        mods.push({
          id: `editor:off:${e.name}`,
          name: e.name,
          category: 'editor',
          enabled: false,
          type: 'file',
          path: full,
          files: 1,
          images: 0,
          bytes,
          hasConfigXml: false
        });
      }
    }
  }

  // 5. Real Names (.lnc) in latest DB folder (e.g. 2700)
  const lncDirs = getDbLncDirs(fm27GameDir);
  if (lncDirs.length > 0) {
    const latestLncDir = lncDirs[lncDirs.length - 1];
    try {
      for (const e of fs.readdirSync(latestLncDir, { withFileTypes: true })) {
        if (!e.isFile()) continue;
        const lower = e.name.toLowerCase();
        const isEnabled = lower.endsWith('.lnc');
        const isDisabled = lower.endsWith('.lnc.disabled');
        if (!isEnabled && !isDisabled) continue;
        const full = path.join(latestLncDir, e.name);
        let bytes = 0;
        try { bytes = fs.statSync(full).size; } catch {}
        mods.push({
          id: `lnc:${isEnabled ? 'on' : 'off'}:${e.name}`,
          name: e.name.replace(/\.disabled$/i, ''),
          category: 'lnc',
          enabled: isEnabled,
          type: 'lnc',
          path: full,
          dbCount: lncDirs.length,
          files: lncDirs.length,
          images: 0,
          bytes,
          hasConfigXml: false
        });
      }
    } catch {}
  }

  mods.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name, 'de'));

  return {
    fm27UserDir: userDir,
    fm27GameDir: fm27GameDir || '',
    graphicsDir,
    dbLncDirsCount: lncDirs.length,
    mods
  };
}

function isPathInside(targetPath, parentPath) {
  if (!targetPath || !parentPath) return false;
  const rel = path.relative(path.resolve(parentPath), path.resolve(targetPath));
  return Boolean(rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

function copyRecursiveSync(src, dest) {
  fs.cpSync(src, dest, { recursive: true, force: true });
}

function moveSafeSync(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.cpSync(src, dest, { recursive: true, force: true });
    fs.rmSync(src, { recursive: true, force: true });
  }
}

async function extractArchiveToTemp(archivePath, onProgress) {
  const tmpDir = path.join(os.tmpdir(), `fm27-mod-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const ext = path.extname(archivePath).toLowerCase();

  onProgress?.(`Entpacke ${path.basename(archivePath)}...`);

  if (ext === '.zip') {
    // Try Windows built-in tar first (much faster for huge kit/logo packs), fallback to Expand-Archive
    const tarRes = await execFileAsync('tar.exe', ['-xf', archivePath, '-C', tmpDir], { timeout: 300000 });
    if (!tarRes.ok) {
      const psScript = `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${tmpDir.replace(/'/g, "''")}' -Force`;
      await runProcessStream('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], { onLog: onProgress });
    }
    return tmpDir;
  }

  if (ext === '.7z' || ext === '.rar' || ext === '.tar' || ext === '.gz') {
    // Windows 11 tar.exe (libarchive) natively supports .7z and .rar!
    const tarRes = await execFileAsync('tar.exe', ['-xf', archivePath, '-C', tmpDir], { timeout: 300000 });
    if (tarRes.ok) return tmpDir;

    // Fallback to 7-Zip if installed
    const sevenZipPaths = ['7z', 'C:\\Program Files\\7-Zip\\7z.exe', 'C:\\Program Files (x86)\\7-Zip\\7z.exe'];
    for (const sz of sevenZipPaths) {
      const res = await execFileAsync(sz, ['x', archivePath, `-o${tmpDir}`, '-y'], { timeout: 300000 });
      if (res.ok) return tmpDir;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw new Error(`Archiv (${ext}) konnte nicht entpackt werden. Bitte als .zip speichern oder 7-Zip installieren.`);
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
  throw new Error(`Nicht unterstütztes Dateiformat: ${ext}`);
}

function collectFilesByExt(dirPath, extLower) {
  const out = [];
  const stack = [dirPath];
  while (stack.length > 0) {
    const cur = stack.pop();
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) stack.push(full);
      else if (e.isFile() && e.name.toLowerCase().endsWith(extLower)) out.push(full);
    }
  }
  return out;
}

function unwrapSingleDirectory(dirPath) {
  let cur = dirPath;
  for (let i = 0; i < 4; i++) {
    const entries = fs.readdirSync(cur, { withFileTypes: true }).filter(e => !e.name.startsWith('.') && e.name !== '__MACOSX');
    if (entries.length === 1 && entries[0].isDirectory()) {
      const next = path.join(cur, entries[0].name);
      const lower = entries[0].name.toLowerCase();
      // Peel wrapper dirs like "graphics", "kits", "logos", "faces", "skins", or identical archive wrapper
      if (['graphics', 'kits', 'logos', 'faces', 'players', 'skins'].includes(lower) || i === 0) {
        cur = next;
        continue;
      }
    }
    break;
  }
  return cur;
}

function detectCategoryForExtractedDir(rootDir, sourceName) {
  const lncFiles = collectFilesByExt(rootDir, '.lnc');
  const fmfFiles = collectFilesByExt(rootDir, '.fmf');
  const cfgPath = findFirstConfigXml(rootDir, 5);

  if (lncFiles.length > 0 && !cfgPath) return 'lnc';
  if (fmfFiles.length > 0 && !cfgPath) return 'editor';

  // Skin detection (skin_config.xml)
  const allXml = collectFilesByExt(rootDir, '.xml');
  if (allXml.some(f => path.basename(f).toLowerCase() === 'skin_config.xml')) return 'skins';

  return classifyGraphicsFolder(rootDir, sourceName);
}

async function installMod({ sourcePath, category = 'auto', fm27UserDir, fm27GameDir, onProgress }) {
  if (!sourcePath || !fs.existsSync(sourcePath)) {
    throw new Error('Quelle wurde nicht gefunden.');
  }

  const userDir = await detectFm27UserDir(fm27UserDir);
  const stat = fs.statSync(sourcePath);
  const baseName = path.basename(sourcePath);
  const ext = path.extname(sourcePath).toLowerCase();

  // Direct single .lnc file
  if (stat.isFile() && ext === '.lnc') {
    const lncDirs = getDbLncDirs(fm27GameDir);
    if (lncDirs.length === 0) {
      throw new Error('FM27 Spieleordner (mit shared\\data\\database\\db) nicht gefunden. Bitte zuerst im Setup-Assistenten wählen.');
    }
    onProgress?.(`Installiere ${baseName} in ${lncDirs.length} DB-Versionsordner...`);
    for (const dir of lncDirs) {
      fs.copyFileSync(sourcePath, path.join(dir, baseName));
    }
    onProgress?.(`✅ ${baseName} in alle ${lncDirs.length} FM27-Datenbanken installiert!`);
    return { ok: true, category: 'lnc', name: baseName };
  }

  // Direct single .fmf file
  if (stat.isFile() && ext === '.fmf') {
    const editorDir = path.join(userDir, 'editor data');
    fs.mkdirSync(editorDir, { recursive: true });
    fs.copyFileSync(sourcePath, path.join(editorDir, baseName));
    onProgress?.(`✅ Editor-Datei ${baseName} nach editor data installiert!`);
    return { ok: true, category: 'editor', name: baseName };
  }

  // Archive or Directory
  let tempDir = '';
  let contentRoot = sourcePath;
  const packBaseName = stat.isFile()
    ? baseName.replace(/\.(zip|7z|rar|tar\.gz|tar)$/i, '')
    : baseName;

  try {
    if (stat.isFile()) {
      tempDir = await extractArchiveToTemp(sourcePath, onProgress);
      contentRoot = tempDir;
    }

    const resolvedCat = category === 'auto'
      ? detectCategoryForExtractedDir(contentRoot, packBaseName)
      : category;

    onProgress?.(`Erkannte Kategorie: ${resolvedCat.toUpperCase()}`);

    if (resolvedCat === 'lnc') {
      const lncFiles = collectFilesByExt(contentRoot, '.lnc');
      if (lncFiles.length === 0) throw new Error('Keine .lnc-Dateien im Archiv/Ordner gefunden.');
      const lncDirs = getDbLncDirs(fm27GameDir);
      if (lncDirs.length === 0) {
        throw new Error('FM27 Spieleordner (shared\\data\\database\\db) nicht gefunden.');
      }
      for (const f of lncFiles) {
        const fname = path.basename(f);
        for (const d of lncDirs) {
          fs.copyFileSync(f, path.join(d, fname));
        }
      }
      onProgress?.(`✅ ${lncFiles.length} .lnc-Datei(en) in ${lncDirs.length} DB-Ordner installiert!`);
      return { ok: true, category: 'lnc', name: `${lncFiles.length} .lnc-Dateien` };
    }

    if (resolvedCat === 'editor') {
      const fmfFiles = collectFilesByExt(contentRoot, '.fmf');
      if (fmfFiles.length === 0) throw new Error('Keine .fmf-Dateien im Archiv/Ordner gefunden.');
      const editorDir = path.join(userDir, 'editor data');
      fs.mkdirSync(editorDir, { recursive: true });
      for (const f of fmfFiles) {
        fs.copyFileSync(f, path.join(editorDir, path.basename(f)));
      }
      onProgress?.(`✅ ${fmfFiles.length} .fmf-Datei(en) nach editor data installiert!`);
      return { ok: true, category: 'editor', name: `${fmfFiles.length} Editor-Dateien` };
    }

    const unwrapped = unwrapSingleDirectory(contentRoot);
    const cleanPackName = (path.basename(unwrapped) && !['graphics', 'kits', 'logos', 'faces', 'players', 'skins'].includes(path.basename(unwrapped).toLowerCase()) && !path.basename(unwrapped).startsWith('fm27-mod-'))
      ? path.basename(unwrapped)
      : packBaseName;

    let destParent;
    if (resolvedCat === 'skins') {
      destParent = path.join(userDir, 'skins');
    } else {
      const folderMap = { kits: 'kits', logos: 'logos', faces: 'faces' };
      destParent = path.join(userDir, 'graphics', folderMap[resolvedCat] || 'kits');
    }

    const destDir = path.join(destParent, cleanPackName);
    fs.mkdirSync(destDir, { recursive: true });
    onProgress?.(`Kopiere "${cleanPackName}" nach ${destDir}...`);
    copyRecursiveSync(unwrapped, destDir);

    const stats = getDirStats(destDir);
    const cfgNote = stats.hasConfigXml ? 'config.xml erkannt ✓' : 'Hinweis: keine config.xml gefunden';
    onProgress?.(`✅ "${cleanPackName}" installiert (${stats.images} Bilder, ${cfgNote}). Starte FM27 neu, damit die Grafiken aktiv werden!`);
    return { ok: true, category: resolvedCat, name: cleanPackName, destDir, stats };
  } finally {
    if (tempDir) {
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
    }
  }
}

async function toggleMod({ mod, fm27UserDir, fm27GameDir }) {
  const userDir = await detectFm27UserDir(fm27UserDir);
  const disabledRoot = path.join(userDir, '_disabled_mods');

  if (mod.type === 'lnc') {
    const lncDirs = getDbLncDirs(fm27GameDir);
    const baseName = mod.name.replace(/\.disabled$/i, '');
    for (const dir of lncDirs) {
      const enabledPath = path.join(dir, baseName);
      const disabledPath = path.join(dir, `${baseName}.disabled`);
      if (mod.enabled && fs.existsSync(enabledPath)) {
        fs.renameSync(enabledPath, disabledPath);
      } else if (!mod.enabled && fs.existsSync(disabledPath)) {
        fs.renameSync(disabledPath, enabledPath);
      }
    }
    return { ok: true };
  }

  const allowedParents = [
    path.join(userDir, 'graphics'),
    path.join(userDir, 'skins'),
    path.join(userDir, 'editor data'),
    disabledRoot
  ];
  if (!allowedParents.some(p => isPathInside(mod.path, p))) {
    throw new Error('Sicherheitsblock: Pfad liegt außerhalb der FM27-Mod-Ordner.');
  }

  if (mod.enabled) {
    const dest = path.join(disabledRoot, mod.category, path.basename(mod.path));
    moveSafeSync(mod.path, dest);
  } else {
    let targetParent;
    if (mod.category === 'skins') targetParent = path.join(userDir, 'skins');
    else if (mod.category === 'editor') targetParent = path.join(userDir, 'editor data');
    else targetParent = path.join(userDir, 'graphics', mod.category);
    const dest = path.join(targetParent, path.basename(mod.path));
    moveSafeSync(mod.path, dest);
  }
  return { ok: true };
}

async function deleteMod({ mod, fm27UserDir, fm27GameDir }) {
  const userDir = await detectFm27UserDir(fm27UserDir);
  const disabledRoot = path.join(userDir, '_disabled_mods');

  if (mod.type === 'lnc') {
    const lncDirs = getDbLncDirs(fm27GameDir);
    const baseName = mod.name.replace(/\.disabled$/i, '');
    for (const dir of lncDirs) {
      for (const candidate of [path.join(dir, baseName), path.join(dir, `${baseName}.disabled`)]) {
        if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
      }
    }
    return { ok: true };
  }

  const allowedParents = [
    path.join(userDir, 'graphics'),
    path.join(userDir, 'skins'),
    path.join(userDir, 'editor data'),
    disabledRoot
  ];
  if (!allowedParents.some(p => isPathInside(mod.path, p))) {
    throw new Error('Sicherheitsblock: Löschen außerhalb der FM27-Mod-Ordner nicht erlaubt.');
  }

  fs.rmSync(mod.path, { recursive: true, force: true });
  return { ok: true };
}

module.exports = {
  ALL_CATEGORIES,
  GRAPHIC_CATEGORIES,
  detectFm27UserDir,
  listInstalledMods,
  installMod,
  toggleMod,
  deleteMod
};
