// API-Football (api-sports.io): calendario, resultados, estadísticas (con xG), lesiones,
// alineaciones y árbitro. Necesita la variable de entorno API_FOOTBALL_KEY.
// Plan gratuito: 100 peticiones/día y temporadas limitadas. Plan Pro: 7.500/día.

const BASE = 'https://v3.football.api-sports.io';

export const LEAGUES = [
  { id: 140, name: 'LaLiga', spanishOnly: false },
  { id: 141, name: 'Segunda', spanishOnly: false },
  { id: 143, name: 'Copa del Rey', spanishOnly: false },
  { id: 556, name: 'Supercopa', spanishOnly: false, neutral: true },
  { id: 2, name: 'Champions League', spanishOnly: true },
  { id: 3, name: 'Europa League', spanishOnly: true },
  { id: 848, name: 'Conference League', spanishOnly: true },
];

export class ApiFootball {
  constructor(key) { this.key = key; this.calls = 0; this.remaining = null; }

  async get(pathname, params = {}) {
    const url = new URL(BASE + pathname);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await fetch(url, { headers: { 'x-apisports-key': this.key } });
    this.calls++;
    this.remaining = res.headers.get('x-ratelimit-requests-remaining') ?? this.remaining;
    if (!res.ok) throw new Error(`API-Football HTTP ${res.status} en ${pathname}`);
    const json = await res.json();
    const errs = json.errors && (Array.isArray(json.errors) ? json.errors : Object.values(json.errors));
    if (errs && errs.length) throw new Error(`API-Football: ${JSON.stringify(json.errors)}`);
    return json.response || [];
  }

  async fixtures(leagueId, season, from, to) { return this.get('/fixtures', { league: leagueId, season, from, to, timezone: 'Europe/Madrid' }); }

  // Hasta 20 partidos por llamada, con eventos, alineaciones y estadísticas incluidas.
  async fixturesByIds(ids) {
    const out = [];
    for (let i = 0; i < ids.length; i += 20) out.push(...await this.get('/fixtures', { ids: ids.slice(i, i + 20).join('-'), timezone: 'Europe/Madrid' }));
    return out;
  }

  async injuries(fixtureId) { return this.get('/injuries', { fixture: fixtureId }); }

  async teams(leagueId, season) { return this.get('/teams', { league: leagueId, season }); }
}

const FINAL = new Set(['FT', 'AET', 'PEN']);
export function isFinished(fx) { return FINAL.has(fx.fixture?.status?.short); }
export function isVoidStatus(fx) { return ['PST', 'CANC', 'ABD', 'AWD', 'WO'].includes(fx.fixture?.status?.short); }

// Resultado a los 90 minutos (las apuestas se resuelven así, sin prórroga ni penaltis).
export function fullTimeScore(fx) {
  const ft = fx.score?.fulltime;
  if (ft && ft.home != null) return { hg: ft.home, ag: ft.away };
  if (fx.goals?.home != null && fx.fixture?.status?.short === 'FT') return { hg: fx.goals.home, ag: fx.goals.away };
  return null;
}

export function statValue(fx, teamId, type) {
  const s = (fx.statistics || []).find(x => x.team?.id === teamId);
  const v = s?.statistics?.find(x => x.type === type)?.value;
  if (v == null) return null;
  const n = parseFloat(String(v).replace('%', ''));
  return Number.isFinite(n) ? n : null;
}

export function penaltiesFromEvents(fx) {
  return (fx.events || []).filter(e => (e.type === 'Goal' && /Penalty/i.test(e.detail || '')) || /Missed Penalty/i.test(e.detail || '')).length;
}
