// ClubElo (clubelo.com): rating ELO gratuito de clubes europeos. Se usa para partidos europeos
// y de Copa contra equipos que no están en los datos de LaLiga/Segunda.
import { parseCsv } from '../lib/csv.js';
import { norm } from '../../app/shared/teams.js';

export async function loadClubElo(date = new Date()) {
  const d = date.toISOString().slice(0, 10);
  let res = null, lastErr = null;
  for (const proto of ['https', 'http']) {
    try { res = await fetch(`${proto}://api.clubelo.com/${d}`, { signal: AbortSignal.timeout(20000) }); if (res.ok) break; }
    catch (e) { lastErr = e; res = null; }
  }
  if (!res?.ok) throw new Error(`ClubElo no responde (${lastErr?.message || res?.status})`);
  const rows = parseCsv(await res.text());
  return rows.map(r => ({ club: r.Club, country: r.Country, elo: Number(r.Elo) })).filter(r => r.elo > 0);
}

const MANUAL = { 'atletico madrid': 'Atletico', 'athletic': 'Bilbao', 'athletic club': 'Bilbao', 'real betis': 'Betis', 'celta vigo': 'Celta', 'real sociedad': 'Sociedad', 'rayo vallecano': 'Rayo Vallecano', 'bayern munchen': 'Bayern', 'bayern munich': 'Bayern', 'paris saint germain': 'Paris SG', 'internazionale': 'Inter', 'inter': 'Inter', 'manchester united': 'Man United', 'manchester city': 'Man City', 'borussia dortmund': 'Dortmund', 'bayer leverkusen': 'Leverkusen', 'sporting cp': 'Sporting', 'ac milan': 'Milan' };

export function findElo(list, name) {
  if (!list?.length) return null;
  const n = norm(name);
  const target = MANUAL[n] ? norm(MANUAL[n]) : n;
  let hit = list.find(r => norm(r.club) === target);
  if (!hit) {
    const words = target.split(' ').filter(w => w.length > 3);
    hit = list.find(r => { const c = norm(r.club); return words.some(w => c.includes(w)) && c.length > 3; });
  }
  return hit ? hit.elo : null;
}
