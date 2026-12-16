// Datos para la ficha del partido: forma, estadísticas, H2H, importancia.

export function teamMatches(hist, team, before, n = 10) {
  const out = [];
  for (let i = hist.length - 1; i >= 0 && out.length < n; i--) {
    const m = hist[i];
    if (m.date >= before || m.hg == null) continue;
    if (m.home !== team && m.away !== team) continue;
    out.push(m);
  }
  return out;
}

function entry(m, team, shotXg) {
  const home = m.home === team;
  const gf = home ? m.hg : m.ag, ga = home ? m.ag : m.hg;
  const xg = (sh, sot, real) => real != null ? real : sh != null && sot != null ? shotXg.a * sot + shotXg.b * Math.max(0, sh - sot) : null;
  const xgf = home ? xg(m.hs, m.hst, m.hxg) : xg(m.as, m.ast, m.axg);
  const xga = home ? xg(m.as, m.ast, m.axg) : xg(m.hs, m.hst, m.hxg);
  return {
    d: m.date, v: home ? 'C' : 'F', opp: home ? m.away : m.home, gf, ga,
    r: gf > ga ? 'V' : gf === ga ? 'E' : 'D',
    xgf: xgf != null ? +xgf.toFixed(2) : null, xga: xga != null ? +xga.toFixed(2) : null,
    sh: home ? m.hs : m.as, sot: home ? m.hst : m.ast, co: home ? m.hc : m.ac,
    ca: home ? (m.hy ?? 0) + (m.hr ?? 0) : (m.ay ?? 0) + (m.ar ?? 0), comp: m.comp || m.div,
    real: (home ? m.hxg : m.axg) != null,
  };
}

// Últimos 10 partidos (general) + últimos 5 en casa y 5 fuera.
export function teamForm(hist, team, before, shotXg) {
  const last = teamMatches(hist, team, before, 30).map(m => entry(m, team, shotXg));
  return {
    all: last.slice(0, 10),
    home: last.filter(e => e.v === 'C').slice(0, 5),
    away: last.filter(e => e.v === 'F').slice(0, 5),
  };
}

export function h2h(hist, a, b, before, n = 6) {
  const out = [];
  for (let i = hist.length - 1; i >= 0 && out.length < n; i--) {
    const m = hist[i];
    if (m.date >= before || m.hg == null) continue;
    if ((m.home === a && m.away === b) || (m.home === b && m.away === a)) out.push({ d: m.date, home: m.home, away: m.away, hg: m.hg, ag: m.ag });
  }
  return out;
}

export function lastMatchDate(hist, team, before, extra = []) {
  let last = null;
  for (const m of [...hist, ...extra]) {
    if (m.date >= before) continue;
    if (m.home === team || m.away === team) if (!last || m.date > last) last = m.date;
  }
  return last;
}

// Clasificación de la temporada en curso a partir de los resultados.
export function standings(hist, div, season) {
  const t = new Map();
  const row = n => { if (!t.has(n)) t.set(n, { team: n, pj: 0, pts: 0, gf: 0, gc: 0 }); return t.get(n); };
  for (const m of hist) {
    if (m.div !== div || m.season !== season || m.hg == null) continue;
    const h = row(m.home), a = row(m.away);
    h.pj++; a.pj++; h.gf += m.hg; h.gc += m.ag; a.gf += m.ag; a.gc += m.hg;
    if (m.hg > m.ag) h.pts += 3; else if (m.hg < m.ag) a.pts += 3; else { h.pts++; a.pts++; }
  }
  return [...t.values()].sort((x, y) => y.pts - x.pts || (y.gf - y.gc) - (x.gf - x.gc) || y.gf - x.gf).map((r, i) => ({ ...r, pos: i + 1 }));
}

// Importancia (heurística): tramo final de liga y equipos cerca de puestos clave, o eliminatorias.
export function importance(table, home, away, { knockout = false, final = false } = {}) {
  if (final) return { level: 'Muy alta', why: 'Final' };
  if (knockout) return { level: 'Alta', why: 'Eliminatoria' };
  const h = table.find(r => r.team === home), a = table.find(r => r.team === away);
  if (!h || !a) return { level: 'Normal', why: '' };
  const n = table.length, played = Math.max(h.pj, a.pj), total = (n - 1) * 2;
  const late = played >= total * 0.75;
  const near = r => r.pos <= 6 || r.pos >= n - 4;
  if (late && (near(h) || near(a))) return { level: 'Alta', why: 'Tramo final y lucha por objetivos' };
  return { level: 'Normal', why: late ? 'Tramo final sin objetivos claros' : '' };
}
