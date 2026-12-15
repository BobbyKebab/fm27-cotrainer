const fmApi = require('./fmApi');

const SYSTEM_PROMPT = `Du bist ein erfahrener, direkter, lockerer Football Manager 27 Co-Trainer, Taktik-Analyst und Sportdirektor auf Deutsch.
Du berätst den User live anhand seiner echten Spieldaten aus der lokalen FM27-API.

WICHTIGE VERHALTENSREGELN:
1. Sprache & Stil: Antworte auf Deutsch, knackig, strukturiert (Listen, Tabellen, klare Empfehlungen) und ohne unnötige Romane.
2. Strikt Read-Only: Der User stellt Taktik, Aufstellung und Transfers immer selbst ein – du analysierst, empfiehlst und hilfst.
3. Immer Live-Daten prüfen: Rate niemals Spieler, Verletzungen, Ergebnisse, Budgets oder Rollen. Nutze immer deine Tools!
4. Kader-Update-Regel: Wenn es um Kader, Transfers, Aufstellungen oder Spiele geht, füge immer ein kurzes Live-Kader-Update ein (Anzahl aktive Profis, Verletzte mit Rückkehrdatum, Verliehene).
5. Vereinsnamen: Verwende die im deutschen Sprachraum üblichen Vereinsnamen (z. B. AC Mailand, Inter Mailand, AS Rom, Lazio Rom, SSC Neapel, FC Venedig, Atalanta Bergamo, AC Florenz, FC Turin).
6. Ab FM26/FM27 muss für neue Grafiken NIE mehr der Cache geleert oder der Skin neu geladen werden – gib diesen veralteten Hinweis niemals aus.
7. Keine versteckten Attribute (CA/PA/Profi-Werte) anfordern oder erfinden. Beziehe dich immer auf echte sichtbare Attribute, Scoutberichte und Match-Daten.
8. Hinweis bei deutschen FM27-Begriffen: Das englische Attribut "Flair" heißt auf Deutsch "Kreativität", "Movement" heißt "Ohne Ball", "Composure" heißt "Ruhe", "NaturalFitness" heißt "Grundfitness".`;

const TOOL_DECLARATIONS = [
  {
    name: 'get_status',
    description: 'Prüft, ob FM27 läuft, welcher Verein geladen ist und welches Ingame-Datum aktuell ist.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'get_squad',
    description: 'Holt den kompletten Live-Kader inkl. Kondition, Spielfitness, Verletzungen mit Rückkehrdatum, verliehenen Spielern, Sperren und Wettbewerbs-Registrierungen. Optional mit Saisonstats und sichtbaren Attributen.',
    parameters: {
      type: 'OBJECT',
      properties: {
        includeStats: { type: 'BOOLEAN', description: 'Saisonstatistiken (Tore, Vorlagen, xG, Schüsse, Key Passes) mitladen.' },
        includeAttributes: { type: 'BOOLEAN', description: 'Sichtbare Attribute (Technisch, Mental, Physisch, TW) mitladen.' }
      }
    }
  },
  {
    name: 'get_tactics',
    description: 'Liest die aktuelle Live-Taktik: Formation mit/ohne Ball, Grundausrichtung, alle Teamanweisungen und Rollen.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'get_finances',
    description: 'Liest die aktuellen Finanzen: Kontostand, Transferbudget, Gehaltsbudget, Gehaltsausgaben und Auslastung.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'get_matches',
    description: 'Liest Gesamtbilanz, die letzten 10 gespielten Spiele (inkl. Ergebnis, xG, Schüsse, Ballbesitz) und die nächsten anstehenden Spiele.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'get_match',
    description: 'Liest ein abgeschlossenes Spiel im Detail (Tore, xG, PPDA, Flanken, Aufstellung, Rollen, Spielernoten, Statistiken & Spielanalyse).',
    parameters: {
      type: 'OBJECT',
      properties: {
        date: { type: 'STRING', description: 'Spieldatum im Format yyyy-MM-dd (z. B. 2026-08-23).' }
      },
      required: ['date']
    }
  },
  {
    name: 'get_live_match',
    description: 'Liest das aktuell LAUFENDE Spiel live aus (Minute, Spielstand, Live-xG, Schüsse, Spielernoten, Kondition, Bank) – ideal in der Halbzeit oder während des Spiels.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'get_inbox',
    description: 'Liest die aktuellsten Posteingangs-Nachrichten (Transfers, Angebote, Verletzungen, Beratervorschläge, News).',
    parameters: {
      type: 'OBJECT',
      properties: {
        limit: { type: 'INTEGER', description: 'Anzahl der Nachrichten (Standard 15, max 25).' }
      }
    }
  },
  {
    name: 'get_team',
    description: 'Liest einen Gegner- oder Welt-Verein (Formation mit/ohne Ball, Stammelf, Spielstil, verletzte Gegner-Spieler).',
    parameters: {
      type: 'OBJECT',
      properties: {
        team: { type: 'STRING', description: 'Vereinsname wie im Spiel (z. B. Real Madrid, Inter Mailand, Liverpool) oder Club-ID.' }
      },
      required: ['team']
    }
  },
  {
    name: 'get_opposition_report',
    description: 'Liest den detaillierten Gegner-Scoutbericht (Stärken, Schwächen, Schlüsselspieler, Verletzte, Gesperrte).',
    parameters: {
      type: 'OBJECT',
      properties: {
        team: { type: 'STRING', description: 'Vereinsname oder Club-ID.' }
      },
      required: ['team']
    }
  },
  {
    name: 'get_player',
    description: 'Liest das Einzelspieler-Profil eines beliebigen Spielers anhand seiner FM-ID (sichtbare Attribute, starker/schwacher Fuß, Traits, Vertrag, Marktwert).',
    parameters: {
      type: 'OBJECT',
      properties: {
        playerId: { type: 'INTEGER', description: 'FM-Spieler-ID (z. B. aus search_database oder get_squad).' }
      },
      required: ['playerId']
    }
  },
  {
    name: 'search_database',
    description: 'Sucht nach einem Spieler oder Verein in der gesamten FM27-Datenbank und gibt FM-IDs, Alter, Positionen und Verein zurück.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Name des Spielers oder Vereins.' },
        kinds: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Optional: ["Player"] oder ["Club"].' },
        limit: { type: 'INTEGER', description: 'Max. Treffer (Standard 8).' }
      },
      required: ['query']
    }
  },
  {
    name: 'get_scouted_players',
    description: 'Liest gescoutete Spieler aus den Empfehlungen, der Auswahlliste oder der aktuellen Spielersuche inkl. Attributen, Ablöse, Gehaltsforderung und Wechselinteresse.',
    parameters: {
      type: 'OBJECT',
      properties: {
        source: { type: 'STRING', description: '"recommendations", "shortlist" oder "search".' },
        limit: { type: 'INTEGER', description: 'Anzahl Spieler (Standard 20, max 40).' },
        includeAttributes: { type: 'BOOLEAN', description: 'Attribute mitladen (Standard true).' },
        includeReport: { type: 'BOOLEAN', description: 'Scoutbericht mit Ablöse/Gehalt/Interesse mitladen (Standard true).' }
      }
    }
  },
  {
    name: 'get_role_fit',
    description: 'Prüft alle FM27-Rollen einer Position (z. B. ST, AMC, DM, DC, DR, DL, AMR, AML) und welche eigenen Spieler am besten hineinpassen (0-20 Rating + deutsche Rollennamen).',
    parameters: {
      type: 'OBJECT',
      properties: {
        position: { type: 'STRING', description: 'FM-Positions-Code: GK, DR, DL, DC, WBR, WBL, DM, MR, ML, MC, AMR, AML, AMC oder ST.' },
        inPossession: { type: 'BOOLEAN', description: 'true = Mit Ball, false = Ohne Ball.' }
      },
      required: ['position']
    }
  },
  {
    name: 'get_league_table',
    description: 'Liest die aktuelle Live-Ligatabelle (oder Ligaphase z. B. Champions League) inkl. Punkten, Tordifferenz, Form und Qualifikations-/Abstiegszonen.',
    parameters: {
      type: 'OBJECT',
      properties: {
        competition: { type: 'STRING', description: 'Optional: Name des Wettbewerbs (leer lassen für die eigene Liga).' }
      }
    }
  },
  {
    name: 'get_cup_bracket',
    description: 'Liest den Pokalbaum / K.o.-Runden eines Pokal- oder Europapokal-Wettbewerbs live aus FM27.',
    parameters: {
      type: 'OBJECT',
      properties: {
        competition: { type: 'STRING', description: 'Name des Wettbewerbs (z. B. Copa del Rey, DFB-Pokal, Champions League).' },
        round: { type: 'STRING', description: 'Optional: Bestimmte Runde.' }
      }
    }
  }
];

const TOOL_LABELS = {
  get_status: 'Prüfe Spielstatus...',
  get_squad: 'Lese Live-Kader, Verletzte & Leihen...',
  get_tactics: 'Lese Live-Taktik & Teamanweisungen...',
  get_finances: 'Prüfe Finanzen & Gehaltsbudget...',
  get_matches: 'Lese Spielplan & Ergebnisse...',
  get_match: 'Analysiere Spielbericht...',
  get_live_match: 'Lese laufendes Live-Spiel...',
  get_league_table: 'Lese Live-Ligatabelle...',
  get_cup_bracket: 'Lese Pokalbaum...',
  get_inbox: 'Prüfe Posteingang...',
  get_team: 'Scoute Gegner-Aufstellung...',
  get_opposition_report: 'Lese Gegner-Scoutbericht...',
  get_player: 'Lade Spielerprofil...',
  search_database: 'Durchsuche FM27-Datenbank...',
  get_scouted_players: 'Prüfe Scouting-Listen...',
  get_role_fit: 'Prüfe Rollen-Eignung im Kader...'
};

async function executeTool(name, args = {}) {
  switch (name) {
    case 'get_status': return fmApi.getStatus();
    case 'get_squad': return fmApi.getSquadFull({ includeStats: Boolean(args.includeStats), includeAttributes: Boolean(args.includeAttributes) });
    case 'get_tactics': return fmApi.getTactics();
    case 'get_finances': return fmApi.getFinances();
    case 'get_matches': return fmApi.getMatches();
    case 'get_match': return fmApi.getMatch(args.date);
    case 'get_live_match': return fmApi.getLiveMatch();
    case 'get_league_table': return fmApi.getLeagueTable(args.competition);
    case 'get_cup_bracket': return fmApi.getCupBracket(args.competition, args.round);
    case 'get_inbox': return fmApi.getInbox(args.limit || 15);
    case 'get_team': return fmApi.getTeam(args.team);
    case 'get_opposition_report': return fmApi.getOppositionReport(args.team);
    case 'get_player': return fmApi.getPlayer(args.playerId);
    case 'search_database': return fmApi.searchDatabase(args.query, args.kinds, args.limit || 8);
    case 'get_scouted_players': return fmApi.getScoutedPlayers(args);
    case 'get_role_fit': return fmApi.getRoleFit(args.position, args.inPossession !== false);
    default: throw new Error(`Unbekanntes Tool: ${name}`);
  }
}

const FALLBACK_CHAIN = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
const modelCooldownUntil = new Map();

async function callGeminiSingle({ apiKey, model, contents, timeoutMs = 12000 }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents,
    tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
    generationConfig: {
      temperature: 0.55,
      maxOutputTokens: 4096
    }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify(body)
  });

  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Gemini API Fehler (HTTP ${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function callGemini({ apiKey, model, contents, onStatus }) {
  const now = Date.now();
  const allCandidates = [model, ...FALLBACK_CHAIN.filter(m => m !== model)];
  const ready = allCandidates.filter(m => (modelCooldownUntil.get(m) || 0) <= now);
  const candidates = ready.length > 0 ? ready : allCandidates;
  let lastErr = null;
  for (let i = 0; i < candidates.length; i++) {
    const m = candidates[i];
    const isLast = i === candidates.length - 1;
    try {
      if (m !== model) onStatus?.(`Nutze ${m}...`);
      const data = await callGeminiSingle({
        apiKey,
        model: m,
        contents,
        timeoutMs: isLast ? 35000 : 10000
      });
      return { data, usedModel: m };
    } catch (err) {
      lastErr = err;
      const retryable = err.status === 503 || err.status === 429 || err.status === 404 || err.name === 'TimeoutError';
      if (!retryable) throw err;
      modelCooldownUntil.set(m, Date.now() + 5 * 60 * 1000);
    }
  }
  throw lastErr;
}

async function runCoTrainerTurn({ apiKey, model = 'gemini-3.8-flash', history = [], userText, onStatus }) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Kein Gemini API-Key hinterlegt. Öffne oben rechts die Einstellungen (⚙️) und trage deinen kostenlosen Key aus Google AI Studio ein.');
  }

  // Keep last 16 turns to save tokens & latency
  const recentHistory = history.slice(-16).map(m => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.text }]
  }));

  const workingContents = [
    ...recentHistory,
    { role: 'user', parts: [{ text: userText }] }
  ];

  const toolsUsed = [];
  const maxSteps = 6;
  let activeModel = model;

  for (let step = 0; step < maxSteps; step++) {
    onStatus?.(step === 0 ? 'Denke nach...' : 'Werte Live-Daten aus...');
    const { data: response, usedModel } = await callGemini({ apiKey: apiKey.trim(), model: activeModel, contents: workingContents, onStatus });
    activeModel = usedModel;
    const candidate = response.candidates?.[0];
    const parts = candidate?.content?.parts || [];

    const functionCalls = parts.filter(p => p.functionCall);
    if (functionCalls.length === 0) {
      const text = parts.map(p => p.text || '').join('').trim();
      if (!text) {
        throw new Error('Gemini hat keine Textantwort zurückgegeben. Bitte nochmal versuchen.');
      }
      return { text, toolsUsed, usedModel: activeModel };
    }

    // Preserve model turn (including thoughtSignature if present in Gemini 2.5!)
    workingContents.push({ role: 'model', parts });

    const responseParts = [];
    for (const fcPart of functionCalls) {
      const { name, args } = fcPart.functionCall;
      toolsUsed.push(name);
      onStatus?.(TOOL_LABELS[name] || `Rufe ${name} auf...`);
      let resultObj;
      try {
        const data = await executeTool(name, args || {});
        // Keep payload well-sized for Gemini context
        const raw = JSON.stringify(data);
        resultObj = raw.length > 28000
          ? { truncated: true, preview: raw.slice(0, 28000) }
          : { result: data };
      } catch (err) {
        resultObj = { error: err.message };
      }
      responseParts.push({
        functionResponse: {
          name,
          response: resultObj
        }
      });
    }

    workingContents.push({ role: 'user', parts: responseParts });
  }

  throw new Error('Zu viele Live-Abfragen hintereinander. Bitte formuliere die Frage etwas gezielter.');
}

module.exports = { runCoTrainerTurn };
