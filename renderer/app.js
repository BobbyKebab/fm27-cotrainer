const navCoTrainer = document.getElementById('navCoTrainer');
const navModManager = document.getElementById('navModManager');
const coTrainerView = document.getElementById('coTrainerView');
const modManagerView = document.getElementById('modManagerView');
const modUserDirLabel = document.getElementById('modUserDirLabel');
const modDropZone = document.getElementById('modDropZone');
const modCategorySelect = document.getElementById('modCategorySelect');
const modProgressBox = document.getElementById('modProgressBox');
const modFilterBar = document.getElementById('modFilterBar');
const modsListEl = document.getElementById('modsList');

const messagesEl = document.getElementById('messages');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const liveStatusRow = document.getElementById('liveStatusRow');
const liveStatusText = document.getElementById('liveStatusText');

const clubBadge = document.getElementById('clubBadge');
const hotkeyHint = document.getElementById('hotkeyHint');
const connPill = document.getElementById('connPill');
const statusBody = document.getElementById('statusBody');
const financesBody = document.getElementById('financesBody');
const squadBody = document.getElementById('squadBody');
const nextBody = document.getElementById('nextBody');

const apiKeyBanner = document.getElementById('apiKeyBanner');
const setupBanner = document.getElementById('setupBanner');
const setupBannerText = document.getElementById('setupBannerText');
const setupModal = document.getElementById('setupModal');
const setupChecklist = document.getElementById('setupChecklist');
const setupFmRunningWarn = document.getElementById('setupFmRunningWarn');
const setupLogWrap = document.getElementById('setupLogWrap');
const setupLog = document.getElementById('setupLog');
const setupRecheckBtn = document.getElementById('setupRecheckBtn');
const updateBanner = document.getElementById('updateBanner');
const updateBannerText = document.getElementById('updateBannerText');
const updateActionBtn = document.getElementById('updateActionBtn');
const updateDismissBtn = document.getElementById('updateDismissBtn');
const versionLabel = document.getElementById('versionLabel');
const updateStatusHint = document.getElementById('updateStatusHint');
const checkUpdateBtn = document.getElementById('checkUpdateBtn');
const settingsModal = document.getElementById('settingsModal');
const apiKeyInput = document.getElementById('apiKeyInput');
const modelSelect = document.getElementById('modelSelect');
const hotkeySelect = document.getElementById('hotkeySelect');
const alwaysOnTopCheck = document.getElementById('alwaysOnTopCheck');
const opacitySlider = document.getElementById('opacitySlider');
const pinBtn = document.getElementById('pinBtn');

let config = {};
let history = [];
let busy = false;
let latestUpdateState = null;
let latestSetupState = null;
let setupBusy = false;
let modState = { fm27UserDir: '', graphicsDir: '', mods: [] };
let modFilter = 'all';
let modBusy = false;

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInline(text) {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

function renderMarkdown(md) {
  const lines = String(md || '').replace(/\r/g, '').split('\n');
  let html = '';
  let inList = false;
  let inTable = false;

  const closeList = () => { if (inList) { html += '</ul>'; inList = false; } };
  const closeTable = () => { if (inTable) { html += '</tbody></table>'; inTable = false; } };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      closeList();
      closeTable();
      continue;
    }

    // Markdown table
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      closeList();
      const cells = trimmed.slice(1, -1).split('|').map(c => c.trim());
      if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
      if (!inTable) {
        const nextLine = (lines[i + 1] || '').trim();
        const isHeader = nextLine.startsWith('|') && nextLine.includes('---');
        html += '<table>';
        if (isHeader) {
          html += '<thead><tr>' + cells.map(c => `<th>${renderInline(c)}</th>`).join('') + '</tr></thead><tbody>';
        } else {
          html += '<tbody><tr>' + cells.map(c => `<td>${renderInline(c)}</td>`).join('') + '</tr>';
        }
        inTable = true;
      } else {
        html += '<tr>' + cells.map(c => `<td>${renderInline(c)}</td>`).join('') + '</tr>';
      }
      continue;
    } else {
      closeTable();
    }

    if (/^---+$/.test(trimmed)) {
      closeList();
      html += '<hr />';
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeList();
      const lvl = Math.min(4, hMatch[1].length);
      html += `<h${lvl}>${renderInline(hMatch[2])}</h${lvl}>`;
      continue;
    }

    const liMatch = trimmed.match(/^([*\-•]|\d+\.)\s+(.+)$/);
    if (liMatch) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${renderInline(liMatch[2])}</li>`;
      continue;
    }

    closeList();
    html += `<p>${renderInline(trimmed)}</p>`;
  }

  closeList();
  closeTable();
  return html;
}

function appendMessage(msg) {
  const div = document.createElement('div');
  div.className = `msg ${msg.role}`;
  if (msg.role === 'assistant') {
    div.innerHTML = renderMarkdown(msg.text);
    if ((msg.toolsUsed && msg.toolsUsed.length > 0) || msg.usedModel) {
      const meta = document.createElement('div');
      meta.className = 'msg-meta';
      if (msg.toolsUsed && msg.toolsUsed.length > 0) {
        const unique = [...new Set(msg.toolsUsed)];
        const chip = document.createElement('span');
        chip.className = 'meta-chip';
        chip.textContent = `📡 ${unique.join(', ')}`;
        meta.appendChild(chip);
      }
      if (msg.usedModel) {
        const mChip = document.createElement('span');
        mChip.className = 'meta-chip';
        mChip.textContent = `⚡ ${msg.usedModel}`;
        meta.appendChild(mChip);
      }
      div.appendChild(meta);
    }
  } else {
    div.textContent = msg.text;
  }
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function renderAllMessages() {
  messagesEl.innerHTML = '';
  if (history.length === 0) {
    const hero = document.createElement('div');
    hero.className = 'welcome-hero';
    hero.innerHTML = `
      <div class="welcome-kicker">⚽ FM27 LIVE TOUCHLINE ASSISTANT</div>
      <h1>Bereit an der Seitenlinie.</h1>
      <p>Direkt verbunden mit deinem laufenden <strong>Football Manager 27</strong> – für Taktik-Analysen, Startelf-Check, Live-Halbzeit-Coaching, Transfers &amp; Scouting. Mit <code>${escapeHtml(config.hotkey || 'Alt+C')}</code> blendest du das Overlay jederzeit direkt über dem Spiel ein.</p>
      <div class="starter-grid">
        <button type="button" class="starter-card" data-starter-prompt="Prüfe meine aktuelle Live-Taktik (Formation, Rollen mB/oB und Teamanweisungen) auf Widersprüche oder Verbesserungen.">
          <div class="starter-card-title">🔍 Taktik-Audit</div>
          <div class="starter-card-sub">Formation, Rollen mB/oB &amp; Anweisungen live prüfen</div>
        </button>
        <button type="button" class="starter-card" data-starter-prompt="Analysiere unseren nächsten Gegner und nenn mir meine beste, frischeste Startelf mit Rollen.">
          <div class="starter-card-title">⚽ Matchplan &amp; Elf</div>
          <div class="starter-card-sub">Beste Startelf gegen den nächsten Gegner</div>
        </button>
        <button type="button" class="starter-card" data-starter-prompt="Schau in mein laufendes Live-Spiel (Halbzeit/aktuell): Was läuft gut, was schlecht, wen soll ich einwechseln und was taktisch anpassen?">
          <div class="starter-card-title">🔴 Halbzeit-Check</div>
          <div class="starter-card-sub">Live-Daten, Wechsel &amp; Anpassungen im Spiel</div>
        </button>
      </div>
    `;
    hero.querySelectorAll('.starter-card').forEach(btn => {
      btn.addEventListener('click', () => handleSend(btn.dataset.starterPrompt));
    });
    messagesEl.appendChild(hero);
    return;
  }
  for (const m of history) appendMessage(m);
}

function fmtMoney(val, currency) {
  if (val == null) return '—';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  const sym = currency === 'EUR' ? '€' : '£';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1).replace('.', ',')} Mio. ${sym}`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}K ${sym}`;
  return `${sign}${abs} ${sym}`;
}

async function refreshDashboard() {
  const clubDot = document.querySelector('.club-dot');
  const snap = await window.coTrainer.refreshDashboard();
  if (!snap || !snap.connected) {
    connPill.className = 'pill offline';
    connPill.textContent = 'Offline';
    if (clubDot) clubDot.className = 'club-dot offline';
    clubBadge.textContent = 'Kein Spielstand';
    statusBody.innerHTML = '<span class="muted">FM27 nicht gestartet oder kein Spielstand geladen.</span>';
    financesBody.innerHTML = '<span class="muted">—</span>';
    squadBody.innerHTML = '<span class="muted">—</span>';
    nextBody.innerHTML = '<span class="muted">—</span>';
    return;
  }

  const { status, squad, finances, matches, liveMatch } = snap;
  clubBadge.textContent = `${status.club || 'FM27'} · ${status.gameDate || ''}`;

  if (liveMatch) {
    connPill.className = 'pill live';
    connPill.textContent = 'LIVE-SPIEL';
    if (clubDot) clubDot.className = 'club-dot live';
  } else {
    connPill.className = 'pill online';
    connPill.textContent = 'Verbunden';
    if (clubDot) clubDot.className = 'club-dot';
  }

  const ov = matches?.overall;
  const recordHtml = ov ? `
    <div class="record-strip">
      <div class="rec-tile win"><div class="rec-num">${ov.won}</div><div class="rec-lbl">Siege</div></div>
      <div class="rec-tile draw"><div class="rec-num">${ov.drawn}</div><div class="rec-lbl">Remis</div></div>
      <div class="rec-tile loss"><div class="rec-num">${ov.lost}</div><div class="rec-lbl">Nied.</div></div>
      <div class="rec-tile"><div class="rec-num">${ov.goalsFor}:${ov.goalsAgainst}</div><div class="rec-lbl">Tore</div></div>
    </div>
  ` : '<div class="muted" style="margin-top:6px;font-size:11.5px;">Saisonstart</div>';

  statusBody.innerHTML = `
    <div class="club-hero-name">${escapeHtml(status.club || '—')}</div>
    <div class="club-hero-date">${escapeHtml(status.gameDate || '—')}</div>
    ${recordHtml}
  `;

  if (finances) {
    const pct = Math.min(100, Math.round(finances.wageUsedPct || 0));
    financesBody.innerHTML = `
      <div class="budget-hero">${escapeHtml(fmtMoney(finances.transferBudget, finances.currency))}</div>
      <div class="budget-sub">Transferbudget</div>
      <div class="stat-row" style="margin-top:8px;"><span>Gehaltsbudget</span><span class="stat-val">${pct} %</span></div>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      <div class="muted" style="font-size:10.8px;margin-top:4px;">${escapeHtml(finances.wageSpendingText || '')} / ${escapeHtml(finances.wageBudgetText || '')}</div>
    `;
  } else {
    financesBody.innerHTML = '<span class="muted">Nicht verfügbar</span>';
  }

  if (squad) {
    const injCount = (squad.injured || []).length;
    const injList = (squad.injured || []).slice(0, 3).map(p =>
      `<div class="inj-item"><span><strong>${escapeHtml(p.name)}</strong></span><span>${escapeHtml(p.injury?.return || 'Verletzt')}</span></div>`
    ).join('');
    squadBody.innerHTML = `
      <div class="squad-mini-grid">
        <div class="mini-stat"><strong>${squad.active}</strong><span>Aktiv</span></div>
        <div class="mini-stat"><strong>${(squad.loanedOut || []).length}</strong><span>Leihe</span></div>
        <div class="mini-stat ${injCount > 0 ? 'inj' : ''}"><strong>${injCount}</strong><span>Verletzt</span></div>
      </div>
      ${injList || '<div class="fit-ok">Kompletter Kader einsatzbereit</div>'}
    `;
  }

  if (matches?.upcoming?.length) {
    nextBody.innerHTML = matches.upcoming.map(m => {
      const isHome = m.venue === 'Home';
      return `
        <div class="match-item">
          <span class="venue-tag ${isHome ? 'home' : 'away'}">${isHome ? 'H' : 'A'}</span>
          <div class="match-meta">
            <div class="match-opp">${escapeHtml(m.opponent)}</div>
            <div class="match-sub">${escapeHtml(m.date)} · ${escapeHtml(m.competition)}</div>
          </div>
        </div>
      `;
    }).join('');
  } else {
    nextBody.innerHTML = '<span class="muted">Keine Spiele geplant</span>';
  }
}

async function handleSend(text) {
  const clean = (text || '').trim();
  if (!clean || busy) return;

  const hero = messagesEl.querySelector('.welcome-hero');
  if (hero) hero.remove();

  busy = true;
  sendBtn.disabled = true;
  const userMsg = { role: 'user', text: clean };
  const priorHistory = [...history];
  history.push(userMsg);
  appendMessage(userMsg);
  await window.coTrainer.saveHistory(history);

  liveStatusRow.classList.remove('hidden');
  liveStatusText.textContent = 'Denke nach...';

  try {
    const res = await window.coTrainer.sendChat({ userText: clean, history: priorHistory });
    const botMsg = { role: 'assistant', text: res.text, toolsUsed: res.toolsUsed, usedModel: res.usedModel };
    history.push(botMsg);
    appendMessage(botMsg);
    await window.coTrainer.saveHistory(history);
    refreshDashboard();
  } catch (err) {
    appendMessage({ role: 'error', text: `⚠️ ${err.message || err}` });
  } finally {
    busy = false;
    sendBtn.disabled = false;
    liveStatusRow.classList.add('hidden');
    chatInput.focus();
  }
}

function openSettings() {
  apiKeyInput.value = config.apiKey || '';
  modelSelect.value = config.model || 'gemini-3.8-flash';
  hotkeySelect.value = config.hotkey || 'Alt+C';
  alwaysOnTopCheck.checked = Boolean(config.alwaysOnTop);
  settingsModal.classList.remove('hidden');
}

function closeSettings() {
  settingsModal.classList.add('hidden');
}

// Event bindings
chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const val = chatInput.value;
  chatInput.value = '';
  chatInput.style.height = 'auto';
  handleSend(val);
});

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    chatForm.requestSubmit();
  }
});

chatInput.addEventListener('input', () => {
  chatInput.style.height = 'auto';
  chatInput.style.height = Math.min(chatInput.scrollHeight, 110) + 'px';
});

document.querySelectorAll('.quick-btn').forEach(btn => {
  btn.addEventListener('click', () => handleSend(btn.dataset.prompt));
});

document.getElementById('minBtn').addEventListener('click', () => window.coTrainer.minimize());
document.getElementById('closeBtn').addEventListener('click', () => window.coTrainer.close());
document.getElementById('refreshBtn').addEventListener('click', () => refreshDashboard());
document.getElementById('clearBtn').addEventListener('click', async () => {
  history = [];
  await window.coTrainer.clearHistory();
  renderAllMessages();
});

pinBtn.addEventListener('click', async () => {
  const pinned = await window.coTrainer.togglePin();
  config.alwaysOnTop = pinned;
  pinBtn.classList.toggle('active', pinned);
});

opacitySlider.addEventListener('input', async () => {
  await window.coTrainer.setOpacity(parseFloat(opacitySlider.value));
});

document.getElementById('settingsBtn').addEventListener('click', openSettings);
document.getElementById('bannerSettingsBtn').addEventListener('click', openSettings);
document.getElementById('closeSettingsBtn').addEventListener('click', closeSettings);
document.getElementById('cancelSettingsBtn').addEventListener('click', closeSettings);

document.getElementById('toggleKeyBtn').addEventListener('click', () => {
  apiKeyInput.type = apiKeyInput.type === 'password' ? 'text' : 'password';
});

document.getElementById('aiStudioLink').addEventListener('click', (e) => {
  e.preventDefault();
  window.coTrainer.openExternal('https://aistudio.google.com/apikey');
});

document.getElementById('saveSettingsBtn').addEventListener('click', async () => {
  const res = await window.coTrainer.saveConfig({
    apiKey: apiKeyInput.value.trim(),
    model: modelSelect.value,
    hotkey: hotkeySelect.value,
    alwaysOnTop: alwaysOnTopCheck.checked
  });
  config = res.config;
  hotkeyHint.textContent = config.hotkey || 'Alt+C';
  pinBtn.classList.toggle('active', Boolean(config.alwaysOnTop));
  apiKeyBanner.classList.toggle('hidden', Boolean(config.apiKey));
  closeSettings();
});

window.coTrainer.onChatStatus((text) => {
  liveStatusText.textContent = text;
});

function applyUpdateState(info) {
  if (!info) return;
  latestUpdateState = info;
  if (info.currentVersion && versionLabel) {
    versionLabel.textContent = `Version v${info.currentVersion}`;
  }
  if (info.message && updateStatusHint) {
    updateStatusHint.textContent = info.message;
  }

  if (info.state === 'available' || info.state === 'downloading') {
    updateBannerText.textContent = `⬇️ ${info.message || 'Update wird heruntergeladen...'}`;
    updateActionBtn.classList.add('hidden');
    updateBanner.classList.remove('hidden');
  } else if (info.state === 'downloaded') {
    updateBannerText.textContent = `✅ Update v${info.version} heruntergeladen und bereit!`;
    updateActionBtn.textContent = 'Neu starten & installieren';
    updateActionBtn.classList.remove('hidden');
    updateBanner.classList.remove('hidden');
  } else if (info.state === 'available-manual') {
    updateBannerText.textContent = `🆕 Neues Release v${info.version} auf GitHub verfügbar!`;
    updateActionBtn.textContent = 'Release öffnen';
    updateActionBtn.classList.remove('hidden');
    updateBanner.classList.remove('hidden');
  }
}

window.coTrainer.onUpdateStatus(applyUpdateState);

// --- Setup Auto-Detect & Installer UI ---
function appendSetupLog(line) {
  setupLogWrap.classList.remove('hidden');
  setupLog.textContent += (setupLog.textContent ? '\n' : '') + line;
  setupLog.scrollTop = setupLog.scrollHeight;
}

function renderSetupChecklist(st) {
  latestSetupState = st;
  if (!st) return;

  // Banner visibility + setup button alert dot
  const setupBtnEl = document.getElementById('setupBtn');
  if (setupBtnEl) setupBtnEl.classList.toggle('alert-dot', !st.ready);
  if (!st.ready) {
    setupBannerText.textContent = `🧩 Fehlt für Live-Daten: ${st.missing.join(', ')} – jetzt automatisch installieren?`;
    setupBanner.classList.remove('hidden');
  } else {
    setupBanner.classList.add('hidden');
  }

  setupFmRunningWarn.classList.toggle('hidden', !st.fmRunning || st.ready);

  const items = [];

  // 1. FM27 Folder
  items.push({
    cls: st.fm27Dir ? 'ok' : 'miss',
    title: st.fm27Dir ? '✅ 1. Football Manager 27 gefunden' : '❌ 1. Football Manager 27 nicht gefunden',
    sub: st.fm27Dir || 'Wähle deinen FM27-Ordner mit fm.exe (Steam oder Xbox Game Pass .../Content).',
    actions: `<button class="btn-ghost small" data-setup-action="pickFm27" ${setupBusy ? 'disabled' : ''}>📁 Ordner wählen</button>`
  });

  // 2. BepInEx 6
  let bepCls = 'miss';
  let bepTitle = '❌ 2. BepInEx 6 (Mod-Loader) nicht installiert';
  let bepSub = 'Wird benötigt, damit das MCPFM-Plugin im Spiel laufen kann.';
  let bepActions = `<button class="btn-primary small" data-setup-action="installBepInEx" ${setupBusy || !st.fm27Dir ? 'disabled' : ''}>⬇️ Installieren</button>`;

  if (st.bepinexPaused) {
    bepCls = 'warn';
    bepTitle = '⏸️ 2. BepInEx 6 vorübergehend pausiert (Vanilla-Modus)';
    bepSub = 'Starte FM27 jetzt einmal normal bis ins Hauptmenü, schließe es danach wieder und klicke auf „Wieder aktivieren“.';
    bepActions = `<button class="btn-primary small" data-setup-action="resumeBepInEx" ${setupBusy ? 'disabled' : ''}>▶️ Wieder aktivieren</button>`;
  } else if (st.bepinexInstalled && (st.bepinexInteropReady || st.pluginInstalled)) {
    bepCls = 'ok';
    bepTitle = '✅ 2. BepInEx 6 installiert & aktiv';
    bepSub = 'Nach einem FM27-Patch kannst du BepInEx hier kurz pausieren, FM27 1x normal starten und es danach wieder aktivieren.';
    bepActions = `<button class="btn-ghost small" data-setup-action="pauseBepInEx" ${setupBusy ? 'disabled' : ''}>⏸️ Pausieren</button>`;
  } else if (st.bepinexInstalled && !st.bepinexInteropReady) {
    bepCls = 'warn';
    bepTitle = '⏳ 2. BepInEx 6 installiert – 1x Spiel starten nötig';
    bepSub = 'Starte FM27 einmal kurz bis zum Hauptmenü (erstellt BepInEx\\interop, dauert 2–3 Min.), schließe es danach wieder und klick auf „Neu prüfen“.';
    bepActions = `<button class="btn-ghost small" data-setup-action="pauseBepInEx" ${setupBusy ? 'disabled' : ''}>⏸️ Pausieren</button>`;
  }
  items.push({ cls: bepCls, title: bepTitle, sub: bepSub, actions: bepActions });

  // 3. Prerequisites (.NET 10 SDK & Git) – only show prominently if MCPFM isn't built yet
  if (!st.pluginInstalled || st.pluginOutdated || (!st.apiRunning && !st.apiDll)) {
    const prereqOk = st.dotnet10Installed && st.gitInstalled;
    const missingPrereqs = [];
    if (!st.dotnet10Installed) missingPrereqs.push('.NET 10 SDK');
    if (!st.gitInstalled) missingPrereqs.push('Git');
    let pActions = '';
    if (!st.dotnet10Installed) {
      pActions += `<button class="btn-ghost small" data-setup-action="installDotnet" ${setupBusy ? 'disabled' : ''}>⬇️ .NET 10</button>`;
    }
    if (!st.gitInstalled) {
      pActions += `<button class="btn-ghost small" data-setup-action="installGit" ${setupBusy ? 'disabled' : ''}>⬇️ Git</button>`;
    }
    items.push({
      cls: prereqOk ? 'ok' : 'warn',
      title: prereqOk ? '✅ 3. Build-Tools (.NET 10 SDK & Git) bereit' : `⚠️ 3. Fehlt zum Bauen: ${missingPrereqs.join(' & ')}`,
      sub: prereqOk
        ? 'Alle Voraussetzungen zum Bauen von MCPFM sind vorhanden.'
        : 'Wird einmalig benötigt, um MCPFM direkt von GitHub zu laden & zu bauen (per winget installierbar).',
      actions: pActions
    });
  }

  // 4. MCPFM Plugin & API Server
  let mcpCls = 'miss';
  let mcpTitle = '❌ 4. MCPFM Spiel-Plugin & API-Server fehlen';
  let mcpSub = 'Lädt FootballManagerMCP von GitHub, baut das Spiel-Plugin & startet die lokale API (localhost:5120).';
  const canInstallMcpfm = Boolean(st.fm27Dir && (st.bepinexInstalled || st.bepinexPaused) && st.bepinexInteropReady && st.dotnet10Installed && st.gitInstalled);
  let mcpActions = `<button class="btn-primary small" data-setup-action="installMcpfm" ${setupBusy || !canInstallMcpfm ? 'disabled' : ''}>⚙️ Installieren</button>`;

  if (st.pluginInstalled && st.pluginOutdated) {
    mcpCls = 'warn';
    mcpTitle = '⚠️ 4. FM27-Patch erkannt – MCPFM-Plugin neu bauen';
    mcpSub = 'fm.exe ist neuer als das gebaute Plugin. Schließe FM27 kurz und klicke auf „Aktualisieren & neu bauen“.';
    mcpActions = `<button class="btn-primary small" data-setup-action="installMcpfm" ${setupBusy || !canInstallMcpfm ? 'disabled' : ''}>🔄 Aktualisieren &amp; neu bauen</button>`;
  } else if (st.pluginInstalled && st.apiRunning) {
    mcpCls = 'ok';
    mcpTitle = '✅ 4. MCPFM Plugin & API-Server aktiv';
    mcpSub = st.bridgeRunning
      ? 'Plugin im Spiel (Port 5121) & API-Server (Port 5120) laufen perfekt!'
      : 'API-Server läuft (Port 5120) – starte FM27 & lade deinen Spielstand für Live-Daten.';
    mcpActions = `<button class="btn-ghost small" data-setup-action="installMcpfm" title="Neueste MCPFM-Version ziehen & neu bauen" ${setupBusy || !canInstallMcpfm ? 'disabled' : ''}>🔄 Update / Neu bauen</button>`;
  } else if (st.pluginInstalled && st.apiDll) {
    mcpCls = 'warn';
    mcpTitle = '⚠️ 4. MCPFM installiert, API-Server ruht gerade';
    mcpSub = `Gefunden in ${st.mcpfmDir}`;
    mcpActions = `
      <button class="btn-primary small" data-setup-action="startApi" ${setupBusy ? 'disabled' : ''}>▶️ API starten</button>
      <button class="btn-ghost small" data-setup-action="installMcpfm" ${setupBusy || !canInstallMcpfm ? 'disabled' : ''}>🔄 Neu bauen</button>
    `;
  }
  items.push({ cls: mcpCls, title: mcpTitle, sub: mcpSub, actions: mcpActions });

  setupChecklist.innerHTML = items.map(it => `
    <div class="setup-item ${it.cls}">
      <div class="setup-info">
        <div class="setup-title">${it.title}</div>
        <div class="setup-sub">${escapeHtml(it.sub)}</div>
      </div>
      ${it.actions ? `<div class="setup-actions">${it.actions}</div>` : ''}
    </div>
  `).join('');
}

async function refreshSetupStatus() {
  try {
    const st = await window.coTrainer.detectSetup();
    renderSetupChecklist(st);
    return st;
  } catch (err) {
    appendSetupLog(`⚠️ Fehler bei der Prüfung: ${err.message || err}`);
    return null;
  }
}

function openSetupModal() {
  setupModal.classList.remove('hidden');
  refreshSetupStatus();
}

function closeSetupModal() {
  if (setupBusy) return;
  setupModal.classList.add('hidden');
}

window.coTrainer.onSetupProgress((line) => appendSetupLog(line));

document.getElementById('setupBtn').addEventListener('click', openSetupModal);
document.getElementById('bannerSetupBtn').addEventListener('click', openSetupModal);
document.getElementById('setupBannerDismissBtn').addEventListener('click', () => setupBanner.classList.add('hidden'));
document.getElementById('closeSetupBtn').addEventListener('click', closeSetupModal);
document.getElementById('setupDoneBtn').addEventListener('click', closeSetupModal);
setupRecheckBtn.addEventListener('click', async () => {
  if (setupBusy) return;
  await refreshSetupStatus();
  refreshDashboard();
});

setupChecklist.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-setup-action]');
  if (!btn || setupBusy) return;
  const action = btn.dataset.setupAction;

  setupBusy = true;
  setupRecheckBtn.disabled = true;
  renderSetupChecklist(latestSetupState);

  try {
    if (action === 'pickFm27') {
      const res = await window.coTrainer.pickFm27Dir();
      if (res?.status) renderSetupChecklist(res.status);
    } else if (action === 'installBepInEx') {
      setupLog.textContent = '';
      const st = await window.coTrainer.installBepInEx();
      renderSetupChecklist(st);
    } else if (action === 'pauseBepInEx') {
      setupLog.textContent = '';
      const st = await window.coTrainer.pauseBepInEx();
      renderSetupChecklist(st);
    } else if (action === 'resumeBepInEx') {
      setupLog.textContent = '';
      const st = await window.coTrainer.resumeBepInEx();
      renderSetupChecklist(st);
    } else if (action === 'installDotnet') {
      setupLog.textContent = '';
      const st = await window.coTrainer.installPrereq('dotnet');
      renderSetupChecklist(st);
    } else if (action === 'installGit') {
      setupLog.textContent = '';
      const st = await window.coTrainer.installPrereq('git');
      renderSetupChecklist(st);
    } else if (action === 'installMcpfm') {
      setupLog.textContent = '';
      const st = await window.coTrainer.installMcpfm();
      renderSetupChecklist(st);
      refreshDashboard();
    } else if (action === 'startApi') {
      const st = await window.coTrainer.startMcpfmApi();
      renderSetupChecklist(st);
      refreshDashboard();
    }
  } catch (err) {
    appendSetupLog(`❌ ${err.message || err}`);
  } finally {
  setupBusy = false;
  setupRecheckBtn.disabled = false;
  await refreshSetupStatus();
  }
});

// --- View Switcher & Mod Manager ---
const CAT_LABELS = {
  kits: '👕 Trikots',
  logos: '🛡️ Logos',
  faces: '🧑 Gesichter',
  lnc: '🏆 Echte Namen',
  editor: '⚙️ Editor Data',
  skins: '🎨 Skin'
};

function fmtBytes(bytes) {
  if (!bytes) return '0 KB';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 ** 3)).toFixed(2).replace('.', ',')} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 ** 2)).toFixed(1).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function setActiveView(view) {
  const isMods = view === 'mods';
  navCoTrainer.classList.toggle('active', !isMods);
  navModManager.classList.toggle('active', isMods);
  coTrainerView.classList.toggle('hidden', isMods);
  modManagerView.classList.toggle('hidden', !isMods);
  if (isMods) refreshMods();
}

navCoTrainer.addEventListener('click', () => setActiveView('cotrainer'));
navModManager.addEventListener('click', () => setActiveView('mods'));

function showModProgress(text, isError = false) {
  modProgressBox.textContent = text;
  modProgressBox.classList.toggle('error', isError);
  modProgressBox.classList.remove('hidden');
}

function renderMods() {
  modUserDirLabel.textContent = modState.fm27UserDir
    ? `Benutzerordner: ${modState.fm27UserDir}`
    : 'FM27 Benutzerordner nicht gefunden';

  // Update KPI counters & filter pill counts
  const counts = { all: modState.mods.length };
  for (const m of modState.mods) counts[m.category] = (counts[m.category] || 0) + 1;
  const kpiKits = document.getElementById('kpiKits');
  const kpiLogos = document.getElementById('kpiLogos');
  const kpiFaces = document.getElementById('kpiFaces');
  const kpiOther = document.getElementById('kpiOther');
  if (kpiKits) kpiKits.textContent = String(counts.kits || 0);
  if (kpiLogos) kpiLogos.textContent = String(counts.logos || 0);
  if (kpiFaces) kpiFaces.textContent = String(counts.faces || 0);
  if (kpiOther) kpiOther.textContent = String((counts.lnc || 0) + (counts.editor || 0) + (counts.skins || 0));

  modFilterBar.querySelectorAll('.filter-pill').forEach(btn => {
    const f = btn.dataset.filter;
    const base = f === 'all' ? 'Alle' : (CAT_LABELS[f] || f);
    const n = counts[f] || 0;
    btn.textContent = n > 0 ? `${base} (${n})` : base;
    btn.classList.toggle('active', f === modFilter);
  });

  const filtered = modFilter === 'all'
    ? modState.mods
    : modState.mods.filter(m => m.category === modFilter);

  if (filtered.length === 0) {
    modsListEl.innerHTML = '<div class="muted" style="padding:14px 4px;">Keine Mods in dieser Kategorie installiert. Zieh oben einfach eine ZIP/Datei oder einen Ordner rein!</div>';
    return;
  }

  modsListEl.innerHTML = filtered.map((m, idx) => {
    const details = [];
    if (m.images > 0) details.push(`${m.images}${m.truncated ? '+' : ''} Bilder`);
    else if (m.type === 'lnc') details.push(`${m.dbCount || 1} DB-Ordner`);
    else if (m.files > 0) details.push(`${m.files} Datei${m.files === 1 ? '' : 'en'}`);
    details.push(fmtBytes(m.bytes));
    const cfgBadge = m.hasConfigXml ? '<span class="cfg-ok">config.xml ✓</span>' : '';

    return `
      <div class="mod-card ${m.enabled ? '' : 'disabled'}" data-mod-idx="${idx}">
        <div class="mod-card-left">
          <div class="mod-card-top">
            <span class="mod-name" title="${escapeHtml(m.name)}">${escapeHtml(m.name)}</span>
            <span class="mod-cat-badge">${CAT_LABELS[m.category] || escapeHtml(m.category)}</span>
          </div>
          <div class="mod-meta">
            <span>${escapeHtml(details.join(' · '))}</span>
            ${cfgBadge}
          </div>
        </div>
        <div class="mod-card-actions">
          <button type="button" class="switch-btn ${m.enabled ? 'on' : ''}" data-mod-action="toggle" title="${m.enabled ? 'Deaktivieren' : 'Aktivieren'}" ${modBusy ? 'disabled' : ''}></button>
          <button type="button" class="icon-btn" data-mod-action="open" title="Im Explorer öffnen">
            <svg class="ico" viewBox="0 0 24 24"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2Z"/></svg>
          </button>
          <button type="button" class="btn-danger-ghost" data-mod-action="delete" title="Deinstallieren" ${modBusy ? 'disabled' : ''}>
            <svg class="ico" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>
      </div>
    `;
  }).join('');
}

async function refreshMods() {
  try {
    modState = await window.coTrainer.listMods();
    renderMods();
  } catch (err) {
    showModProgress(`⚠️ Fehler beim Scannen: ${err.message || err}`, true);
  }
}

async function installModPaths(paths) {
  if (!paths || paths.length === 0 || modBusy) return;
  modBusy = true;
  renderMods();
  const category = modCategorySelect.value || 'auto';
  try {
    for (const p of paths) {
      showModProgress(`Installiere ${p}...`);
      const res = await window.coTrainer.installMod({ sourcePath: p, category });
      if (res?.mods) modState = res;
    }
    renderMods();
  } catch (err) {
    showModProgress(`❌ ${err.message || err}`, true);
  } finally {
    modBusy = false;
    renderMods();
  }
}

window.coTrainer.onModsProgress((line) => showModProgress(line, false));

modFilterBar.addEventListener('click', (e) => {
  const pill = e.target.closest('.filter-pill');
  if (!pill) return;
  modFilter = pill.dataset.filter;
  renderMods();
});

document.getElementById('modRefreshBtn').addEventListener('click', refreshMods);
document.getElementById('modOpenGraphicsBtn').addEventListener('click', () => {
  if (modState.graphicsDir) window.coTrainer.openModPath(modState.graphicsDir);
});
document.getElementById('modPickUserDirBtn').addEventListener('click', async () => {
  const res = await window.coTrainer.pickModUserDir();
  if (res && !res.canceled && res.mods) {
    modState = res;
    renderMods();
  }
});
document.getElementById('modInstallFileBtn').addEventListener('click', async () => {
  const files = await window.coTrainer.pickModFiles();
  if (files?.length) await installModPaths(files);
});
document.getElementById('modInstallFolderBtn').addEventListener('click', async () => {
  const folder = await window.coTrainer.pickModFolder();
  if (folder) await installModPaths([folder]);
});

// Drag & Drop support on Dropzone
['dragenter', 'dragover'].forEach(ev => {
  modDropZone.addEventListener(ev, (e) => {
    e.preventDefault();
    e.stopPropagation();
    modDropZone.classList.add('dragover');
  });
});
['dragleave', 'drop'].forEach(ev => {
  modDropZone.addEventListener(ev, (e) => {
    e.preventDefault();
    e.stopPropagation();
    modDropZone.classList.remove('dragover');
  });
});
modDropZone.addEventListener('drop', async (e) => {
  const files = [...(e.dataTransfer?.files || [])];
  const paths = files.map(f => {
    try { return window.coTrainer.getPathForFile(f); } catch { return f.path || ''; }
  }).filter(Boolean);
  if (paths.length > 0) await installModPaths(paths);
});

modsListEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-mod-action]');
  if (!btn || modBusy) return;
  const card = btn.closest('.mod-card');
  const idx = parseInt(card?.dataset.modIdx, 10);
  const filtered = modFilter === 'all' ? modState.mods : modState.mods.filter(m => m.category === modFilter);
  const mod = filtered[idx];
  if (!mod) return;

  const action = btn.dataset.modAction;
  if (action === 'open') {
    window.coTrainer.openModPath(mod.path);
    return;
  }
  if (action === 'delete') {
    if (!confirm(`Mod "${mod.name}" wirklich löschen?`)) return;
    modBusy = true;
    renderMods();
    try {
      modState = await window.coTrainer.deleteMod(mod);
      showModProgress(`🗑️ "${mod.name}" gelöscht.`);
    } catch (err) {
      showModProgress(`❌ ${err.message || err}`, true);
    } finally {
      modBusy = false;
      renderMods();
    }
    return;
  }
  if (action === 'toggle') {
    modBusy = true;
    renderMods();
    try {
      modState = await window.coTrainer.toggleMod(mod);
      showModProgress(`${mod.enabled ? '⏸️ Deaktiviert' : '▶️ Aktiviert'}: ${mod.name}`);
    } catch (err) {
      showModProgress(`❌ ${err.message || err}`, true);
    } finally {
      modBusy = false;
      renderMods();
    }
  }
});

document.querySelectorAll('.source-link').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.url) window.coTrainer.openExternal(btn.dataset.url);
  });
});

updateDismissBtn.addEventListener('click', () => {
  updateBanner.classList.add('hidden');
});

updateActionBtn.addEventListener('click', () => {
  if (!latestUpdateState) return;
  if (latestUpdateState.state === 'downloaded') {
    window.coTrainer.installUpdate();
  } else if (latestUpdateState.releaseUrl) {
    window.coTrainer.openExternal(latestUpdateState.releaseUrl);
  }
});

checkUpdateBtn.addEventListener('click', async () => {
  checkUpdateBtn.disabled = true;
  updateStatusHint.textContent = 'Prüfe GitHub Releases...';
  try {
    const st = await window.coTrainer.checkForUpdates();
    applyUpdateState(st);
  } finally {
    checkUpdateBtn.disabled = false;
  }
});

async function init() {
  config = await window.coTrainer.getConfig();
  history = await window.coTrainer.getHistory();

  hotkeyHint.textContent = config.hotkey || 'Alt+C';
  pinBtn.classList.toggle('active', Boolean(config.alwaysOnTop));
  opacitySlider.value = String(config.opacity ?? 1);
  apiKeyBanner.classList.toggle('hidden', Boolean(config.apiKey));

  const updStatus = await window.coTrainer.getUpdateStatus();
  applyUpdateState(updStatus);

  renderAllMessages();
  refreshDashboard();
  refreshSetupStatus();
  setInterval(refreshDashboard, 45000);
}

init();
