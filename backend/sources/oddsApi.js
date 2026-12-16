// The Odds API (the-odds-api.com): cuotas de referencia de Pinnacle y Winamax FR.
// OJO: Winamax España NO está disponible; Winamax FR es solo una referencia aproximada.
// Coste: 1 crédito por mercado y por grupo de hasta 10 casas. Plan gratuito: 500 créditos/mes.

const BASE = 'https://api.the-odds-api.com/v4';

export const SPORTS = {
  'LaLiga': 'soccer_spain_la_liga',
  'Champions League': 'soccer_uefa_champs_league',
  'Copa del Rey': 'soccer_spain_copa_del_rey',
};

export class OddsApi {
  constructor(key, { markets = 'h2h,totals', bookmakers = 'pinnacle,winamax_fr' } = {}) {
    this.key = key; this.markets = markets; this.bookmakers = bookmakers; this.remaining = null; this.used = null; this.calls = 0;
  }

  async odds(sportKey) {
    const url = new URL(`${BASE}/sports/${sportKey}/odds`);
    url.searchParams.set('apiKey', this.key);
    url.searchParams.set('bookmakers', this.bookmakers);
    url.searchParams.set('markets', this.markets);
    url.searchParams.set('oddsFormat', 'decimal');
    const res = await fetch(url);
    this.calls++;
    this.remaining = res.headers.get('x-requests-remaining') ?? this.remaining;
    this.used = res.headers.get('x-requests-used') ?? this.used;
    if (res.status === 404 || res.status === 422) return []; // competición no disponible
    if (!res.ok) throw new Error(`The Odds API HTTP ${res.status} (${sportKey})`);
    return await res.json();
  }
}

// Resultados de los últimos 3 días (2 créditos por competición).
OddsApi.prototype.scores = async function (sportKey) {
  const url = new URL(`${BASE}/sports/${sportKey}/scores`);
  url.searchParams.set('apiKey', this.key);
  url.searchParams.set('daysFrom', '3');
  const res = await fetch(url);
  this.calls++;
  this.remaining = res.headers.get('x-requests-remaining') ?? this.remaining;
  if (res.status === 404 || res.status === 422) return [];
  if (!res.ok) throw new Error(`The Odds API scores HTTP ${res.status} (${sportKey})`);
  return await res.json();
};

// Convierte un evento de The Odds API a { bookmaker: { selKey: cuota } } con nuestras claves.
export function eventToSelections(ev, canon) {
  const home = canon(ev.home_team), away = canon(ev.away_team);
  const out = {};
  for (const bk of ev.bookmakers || []) {
    const sel = {};
    for (const m of bk.markets || []) {
      for (const o of m.outcomes || []) {
        if (m.key === 'h2h') {
          const n = canon(o.name);
          if (o.name === 'Draw') sel['1X2:D'] = o.price;
          else if (n === home) sel['1X2:H'] = o.price;
          else if (n === away) sel['1X2:A'] = o.price;
        } else if (m.key === 'totals' && o.point != null) {
          sel[`OU:${o.point}:${o.name === 'Over' ? 'O' : 'U'}`] = o.price;
        } else if (m.key === 'spreads' && o.point != null) {
          const n = canon(o.name);
          if (n === home) sel[`AH:${o.point}:H`] = o.price;
          else if (n === away) sel[`AH:${o.point}:A`] = o.price;
        } else if (m.key === 'btts') {
          sel[`BTTS:${o.name === 'Yes' ? 'Y' : 'N'}`] = o.price;
        }
      }
    }
    out[bk.key] = sel;
  }
  return { home, away, kickoff: Date.parse(ev.commence_time), books: out };
}
