// football-data.co.uk: CSV gratuitos con resultados, estadísticas y cuotas (de apertura y de cierre)
// de Primera (SP1) y Segunda (SP2). Es la base del modelo y del backtest.
import fs from 'node:fs';
import path from 'node:path';
import { parseCsv } from '../lib/csv.js';

const BASE = 'https://www.football-data.co.uk';
export const CACHE_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'cache');

// "2324" = temporada 2023/24
export function seasonCode(startYear) { return String(startYear % 100).padStart(2, '0') + String((startYear + 1) % 100).padStart(2, '0'); }

export function currentSeasonStart(now = new Date()) { return now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1; }

async function fetchText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'apuestas-futbol/1.0 (uso personal)' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
  return await res.text();
}

// Descarga (o lee de la caché) un CSV. Las temporadas cerradas no se vuelven a descargar.
export async function getSeasonCsv(div, startYear, { maxAgeHours = 12 } = {}) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const code = seasonCode(startYear);
  const file = path.join(CACHE_DIR, `${div}_${code}.csv`);
  const closed = startYear < currentSeasonStart();
  if (fs.existsSync(file)) {
    const age = (Date.now() - fs.statSync(file).mtimeMs) / 3600000;
    if (closed || age < maxAgeHours) return fs.readFileSync(file, 'utf8');
  }
  try {
    const txt = await fetchText(`${BASE}/mmz4281/${code}/${div}.csv`);
    fs.writeFileSync(file, txt);
    return txt;
  } catch (e) {
    if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
    throw e;
  }
}

const num = v => (v === '' || v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export function parseDate(d, t) {
  const [dd, mm, yy] = d.split('/').map(Number);
  const year = yy < 100 ? 2000 + yy : yy;
  const [hh, mi] = (t || '12:00').split(':').map(Number);
  // Las horas de football-data.co.uk están en hora del Reino Unido; se aproxima a UTC.
  return Date.UTC(year, mm - 1, dd, hh || 12, mi || 0);
}

export function rowToMatch(r, season) {
  const pick = (...keys) => { for (const k of keys) { const v = num(r[k]); if (v) return v; } return null; };
  return {
    id: `${r.Div}_${r.Date}_${r.HomeTeam}_${r.AwayTeam}`,
    div: r.Div, season, date: parseDate(r.Date, r.Time),
    home: r.HomeTeam, away: r.AwayTeam,
    hg: num(r.FTHG), ag: num(r.FTAG), hthg: num(r.HTHG), htag: num(r.HTAG),
    hs: num(r.HS), as: num(r.AS), hst: num(r.HST), ast: num(r.AST),
    hc: num(r.HC), ac: num(r.AC), hy: num(r.HY), ay: num(r.AY), hr: num(r.HR), ar: num(r.AR),
    hf: num(r.HF), af: num(r.AF),
    odds: {
      // Cuotas "de apertura" (las recoge football-data.co.uk el viernes o martes antes del partido)
      b365: { H: pick('B365H'), D: pick('B365D'), A: pick('B365A'), O25: pick('B365>2.5'), U25: pick('B365<2.5'), AHh: num(r.AHh), AHH: pick('B365AHH'), AHA: pick('B365AHA') },
      pin: { H: pick('PSH'), D: pick('PSD'), A: pick('PSA'), O25: pick('P>2.5'), U25: pick('P<2.5'), AHh: num(r.AHh), AHH: pick('PAHH'), AHA: pick('PAHA') },
      avg: { H: pick('AvgH', 'BbAvH'), D: pick('AvgD', 'BbAvD'), A: pick('AvgA', 'BbAvA'), O25: pick('Avg>2.5', 'BbAv>2.5'), U25: pick('Avg<2.5', 'BbAv<2.5') },
      // Cuotas de cierre
      pinC: { H: pick('PSCH'), D: pick('PSCD'), A: pick('PSCA'), O25: pick('PC>2.5'), U25: pick('PC<2.5'), AHh: num(r.AHCh), AHH: pick('PCAHH'), AHA: pick('PCAHA') },
      b365C: { H: pick('B365CH'), D: pick('B365CD'), A: pick('B365CA'), O25: pick('B365C>2.5'), U25: pick('B365C<2.5'), AHh: num(r.AHCh), AHH: pick('B365CAHH'), AHA: pick('B365CAHA') },
    },
  };
}

export async function loadSeasons(divs, startYears, opts) {
  const out = [];
  for (const div of divs) {
    for (const y of startYears) {
      try {
        const txt = await getSeasonCsv(div, y, opts);
        for (const r of parseCsv(txt)) if (r.HomeTeam && r.Date) out.push(rowToMatch(r, y));
      } catch (e) {
        console.warn(`Aviso: no se pudo cargar ${div} ${seasonCode(y)}: ${e.message}`);
      }
    }
  }
  return out.sort((a, b) => a.date - b.date);
}

// Próximos partidos (con cuotas de referencia) publicados por football-data.co.uk.
export async function loadUpcomingFixtures(divs = ['SP1', 'SP2']) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const file = path.join(CACHE_DIR, 'fixtures.csv');
  let txt;
  try { txt = await fetchText(`${BASE}/fixtures.csv`); fs.writeFileSync(file, txt); }
  catch (e) { if (fs.existsSync(file)) txt = fs.readFileSync(file, 'utf8'); else throw e; }
  return parseCsv(txt).filter(r => divs.includes(r.Div)).map(r => rowToMatch(r, currentSeasonStart()));
}
