const API_BASE = 'http://localhost:5120/api/v1';

// Serialize requests so FM27's single-threaded in-game bridge is never flooded.
let queue = Promise.resolve();
function serialized(fn) {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
}

async function apiGet(path, timeoutMs = 15000) {
  return serialized(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${API_BASE}${path}`, { signal: controller.signal });
      const text = await res.text();
      if (!res.ok) {
        let detail = text;
        try {
          const parsed = JSON.parse(text);
          detail = parsed.detail || parsed.title || text;
        } catch {}
        throw new Error(`HTTP ${res.status}: ${String(detail).slice(0, 220)}`);
      }
      return text ? JSON.parse(text) : {};
    } finally {
      clearTimeout(timer);
    }
  });
}

function compactAttributes(attrs) {
  if (!attrs) return undefined;
  const keep = (obj, keys) => {
    if (!obj) return undefined;
    const out = {};
    for (const k of keys) if (obj[k] != null) out[k] = obj[k];
    return out;
  };
  return {
    tech: keep(attrs.technical, ['Tackling', 'Marking', 'Heading', 'Passing', 'Crossing', 'Dribbling', 'Finishing', 'FirstTouch', 'Technique', 'LongShots']),
    ment: keep(attrs.mental, ['Anticipation', 'Composure', 'Concentration', 'Decisions', 'Determination', 'Flair', 'Movement', 'Positioning', 'Teamwork', 'Vision', 'WorkRate', 'Bravery']),
    phys: keep(attrs.physical, ['Acceleration', 'Agility', 'Balance', 'JumpingReach', 'NaturalFitness', 'Pace', 'Stamina', 'Strength']),
    gk: attrs.goalkeeping && Number(attrs.goalkeeping.Reflexes) >= 8
      ? keep(attrs.goalkeeping, ['Reflexes', 'OneOnOnes', 'Handling', 'AerialReach', 'CommandOfArea', 'Communication', 'Kicking', 'RushingOut'])
      : undefined
  };
}

async function getStatus() {
  return apiGet('/status', 6000);
}

async function getSquadFull({ includeStats = false, includeAttributes = false } = {}) {
  const qs = new URLSearchParams();
  if (includeStats) qs.set('includeStats', 'true');
  if (includeAttributes) qs.set('includeAttributes', 'true');
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  const squad = await apiGet(`/squad${suffix}`, 18000);
  let trainIds = null;
  try {
    const tr = await apiGet('/training', 12000);
    if (Array.isArray(tr?.players)) {
      trainIds = new Set(tr.players.map(p => p.playerId));
    }
  } catch {}

  let fitMap = new Map();
  try {
    const fit = await apiGet('/fitness', 12000);
    if (Array.isArray(fit?.players)) {
      for (const fp of fit.players) fitMap.set(fp.playerId, fp);
    }
  } catch {}

  const players = (squad.players || []).map(p => {
    const fp = fitMap.get(p.id);
    const inTraining = trainIds ? trainIds.has(p.id) : true;
    const statuses = (p.statuses || []).map(s => s.label).filter(Boolean);
    const isLoanedOut = p.isOnLoan === true || (!inTraining && !p.isInjured);
    const item = {
      id: p.id,
      name: p.name,
      age: p.age,
      positions: p.positions,
      bestRole: p.bestRole,
      condition: p.condition,
      matchSharpness: p.matchSharpness,
      morale: p.morale,
      inTraining,
      isLoanedOut,
      isInjured: p.isInjured || Boolean(fp?.injury),
      injury: fp?.injury ? { desc: fp.injury.description, return: fp.injury.return } : undefined,
      injuryRisk: fp?.injuryRisk,
      statuses,
      registrations: p.registrations,
      suspension: p.suspension,
      cardStatus: p.cardStatus
    };
    if (includeStats && p.seasonStats) item.seasonStats = p.seasonStats;
    if (includeAttributes && p.attributes) item.attributes = compactAttributes(p.attributes);
    return item;
  });

  return {
    teamName: squad.teamName,
    activeInTraining: players.filter(p => p.inTraining).length,
    totalCount: players.length,
    injured: players.filter(p => p.isInjured).map(p => ({ name: p.name, positions: p.positions, injury: p.injury, isLoanedOut: p.isLoanedOut })),
    loanedOut: players.filter(p => p.isLoanedOut).map(p => ({ name: p.name, positions: p.positions })),
    registrations: squad.registrations,
    players
  };
}

async function getTactics() {
  return apiGet('/tactics', 18000);
}

async function getFinances() {
  return apiGet('/finances', 15000);
}

async function getMatches() {
  const m = await apiGet('/matches', 15000);
  return {
    teamName: m.teamName,
    overall: m.overall,
    home: m.home,
    away: m.away,
    recentPlayed: (m.played || []).slice(-10),
    upcoming: (m.upcoming || []).slice(0, 6)
  };
}

async function getMatch(date) {
  return apiGet(`/matches/${encodeURIComponent(date)}`, 18000);
}

async function getLiveMatch() {
  return apiGet('/matches/live', 15000);
}

async function getLeagueTable(competition) {
  const qs = competition ? `?competition=${encodeURIComponent(competition)}` : '';
  return apiGet(`/competitions/table${qs}`, 15000);
}

async function getCupBracket(competition, round) {
  const params = new URLSearchParams();
  if (competition) params.set('competition', competition);
  if (round) params.set('round', round);
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiGet(`/competitions/bracket${qs}`, 15000);
}

async function getInbox(limit = 15) {
  const inb = await apiGet('/inbox', 12000);
  const msgs = (inb.messages || inb || []).slice(0, limit).map(m => ({
    id: m.id,
    date: m.date,
    title: m.title,
    sender: m.sender,
    body: m.body && m.body.length > 500 ? m.body.slice(0, 500) + '...' : m.body
  }));
  return { count: msgs.length, messages: msgs };
}

async function getTeam(team) {
  const t = await apiGet(`/teams/${encodeURIComponent(team)}`, 18000);
  return {
    teamId: t.teamId,
    teamName: t.teamName,
    overall: t.overall,
    style: t.style,
    lineup: t.lineup,
    injuredPlayers: (t.squad || []).filter(p => p.isInjured).map(p => ({ name: p.name, positions: p.positions })),
    upcoming: (t.upcoming || []).slice(0, 3)
  };
}

async function getOppositionReport(team) {
  return apiGet(`/teams/${encodeURIComponent(team)}/report`, 18000);
}

async function getPlayer(playerId) {
  const p = await apiGet(`/players/${encodeURIComponent(playerId)}`, 15000);
  if (p.attributes) p.attributes = compactAttributes(p.attributes);
  return p;
}

async function searchDatabase(query, kinds = null, limit = 10) {
  const qs = new URLSearchParams({ query, limit: String(limit) });
  if (Array.isArray(kinds) && kinds.length) {
    for (const k of kinds) qs.append('kinds', k);
  }
  return apiGet(`/database/search?${qs.toString()}`, 15000);
}

async function getScoutedPlayers({ source = 'recommendations', limit = 25, includeAttributes = true, includeReport = true } = {}) {
  const qs = new URLSearchParams({
    source,
    limit: String(Math.min(limit || 25, 40)),
    includeAttributes: String(Boolean(includeAttributes)),
    includeReport: String(Boolean(includeReport)),
    includeHidden: 'false'
  });
  const res = await apiGet(`/scouting/players?${qs.toString()}`, 22000);
  const players = (res.players || []).map(p => ({
    id: p.id,
    name: p.name,
    age: p.age,
    club: p.club,
    nation: p.nation,
    positions: p.positions,
    bestRole: p.bestRole,
    gradeLabel: p.gradeLabel,
    abilityStars: p.abilityStars,
    potentialStars: p.potentialStars,
    knowledgeLevel: p.knowledgeLevel,
    value: p.value,
    wage: p.wage,
    statuses: (p.statuses || []).map(s => s.detail ? `${s.label} (${s.detail})` : s.label),
    attributes: includeAttributes ? compactAttributes(p.attributes) : undefined,
    report: p.report ? {
      date: p.report.date,
      ability: p.report.ability,
      potential: p.report.potential,
      transferFee: p.report.transferFee,
      wageDemands: p.report.wageDemands,
      transferInterest: p.report.transferInterest,
      loanInterest: p.report.loanInterest,
      pros: (p.report.pros || []).slice(0, 5),
      cons: (p.report.cons || []).slice(0, 4)
    } : undefined
  }));
  return { source, total: res.total ?? players.length, count: players.length, players };
}

async function getRoleFit(position, inPossession = true, top = 5) {
  const qs = new URLSearchParams({ position, inPossession: String(inPossession), top: String(top) });
  return apiGet(`/tactics/role-fit?${qs.toString()}`, 15000);
}

async function getDashboardSnapshot() {
  const status = await getStatus();
  if (!status.isGameRunning || !status.isSaveLoaded) {
    return { status, connected: false };
  }

  const snapshot = { status, connected: true };
  try {
    const sq = await getSquadFull({ includeStats: false, includeAttributes: false });
    snapshot.squad = {
      active: sq.activeInTraining,
      total: sq.totalCount,
      injured: sq.injured.filter(p => !p.isLoanedOut),
      loanedOut: sq.loanedOut,
      registrations: sq.registrations
    };
  } catch (e) {
    snapshot.squadError = e.message;
  }

  try {
    const fin = await getFinances();
    snapshot.finances = {
      transferBudget: fin.transferBudget,
      balance: fin.balance,
      currency: fin.currency,
      wageBudgetText: fin.wages?.budget,
      wageSpendingText: fin.wages?.spending,
      wageUsedPct: fin.wages?.budgetUsedPercentage
    };
  } catch {}

  try {
    const m = await getMatches();
    snapshot.matches = {
      overall: m.overall,
      lastPlayed: m.recentPlayed?.slice(-1)[0] || null,
      nextMatch: m.upcoming?.[0] || null,
      upcoming: (m.upcoming || []).slice(0, 3)
    };
  } catch {}

  try {
    const live = await getLiveMatch();
    if (live && (live.minute != null || live.score || live.homeTeam || live.isLive)) {
      snapshot.liveMatch = live;
    }
  } catch {}

  return snapshot;
}

module.exports = {
  getStatus,
  getSquadFull,
  getTactics,
  getFinances,
  getMatches,
  getMatch,
  getLiveMatch,
  getLeagueTable,
  getCupBracket,
  getInbox,
  getTeam,
  getOppositionReport,
  getPlayer,
  searchDatabase,
  getScoutedPlayers,
  getRoleFit,
  getDashboardSnapshot
};
