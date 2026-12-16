// Cada fuente escribe los nombres de los equipos a su manera. Aquí se traducen todos al nombre
// de football-data.co.uk, que es el que usa el modelo.

export function norm(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ').replace(/\b(fc|cf|cd|ud|sd|rcd|sad|club|de|del|futbol|balompie|ad|rc|real club)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

// alias normalizado → nombre canónico
const ALIASES = {
  'atletico madrid': 'Ath Madrid', 'atletico': 'Ath Madrid', 'atl madrid': 'Ath Madrid', 'club atletico madrid': 'Ath Madrid',
  'athletic': 'Ath Bilbao', 'athletic bilbao': 'Ath Bilbao', 'bilbao': 'Ath Bilbao',
  'real betis': 'Betis', 'betis': 'Betis', 'celta vigo': 'Celta', 'celta': 'Celta', 'rc celta': 'Celta',
  'real sociedad': 'Sociedad', 'sociedad': 'Sociedad', 'real sociedad b': 'Sociedad B', 'sociedad b': 'Sociedad B',
  'espanyol': 'Espanol', 'espanol': 'Espanol', 'rayo vallecano': 'Vallecano', 'rayo': 'Vallecano',
  'alaves': 'Alaves', 'deportivo alaves': 'Alaves', 'deportivo la coruna': 'La Coruna', 'deportivo': 'La Coruna', 'la coruna': 'La Coruna', 'depor': 'La Coruna',
  'sporting gijon': 'Sp Gijon', 'sporting': 'Sp Gijon', 'racing santander': 'Santander', 'racing': 'Santander', 'real racing santander': 'Santander', 'real racing': 'Santander',
  'racing ferrol': 'Ferrol', 'cultural leonesa': 'Leonesa', 'leonesa': 'Leonesa', 'real oviedo': 'Oviedo',
  'real zaragoza': 'Zaragoza', 'real valladolid': 'Valladolid', 'real madrid': 'Real Madrid', 'barcelona': 'Barcelona', 'barca': 'Barcelona',
  'villarreal b': 'Villarreal B', 'barcelona b': 'Barcelona B', 'real madrid castilla': 'Real Madrid B',
  'ud las palmas': 'Las Palmas', 'las palmas': 'Las Palmas', 'mallorca': 'Mallorca', 'real mallorca': 'Mallorca',
  'leganes': 'Leganes', 'cadiz': 'Cadiz', 'almeria': 'Almeria', 'malaga': 'Malaga', 'cordoba': 'Cordoba', 'castellon': 'Castellon',
  'mirandes': 'Mirandes', 'eldense': 'Eldense', 'andorra': 'Andorra', 'ceuta': 'Ceuta', 'burgos': 'Burgos', 'huesca': 'Huesca',
  'albacete': 'Albacete', 'tenerife': 'Tenerife', 'cartagena': 'Cartagena', 'eibar': 'Eibar', 'granada': 'Granada', 'elche': 'Elche',
  'levante': 'Levante', 'girona': 'Girona', 'getafe': 'Getafe', 'osasuna': 'Osasuna', 'ca osasuna': 'Osasuna', 'sevilla': 'Sevilla', 'valencia': 'Valencia',
  'villarreal': 'Villarreal', 'amorebieta': 'Amorebieta', 'alcorcon': 'Alcorcon', 'lugo': 'Lugo', 'ponferradina': 'Ponferradina', 'ibiza': 'Ibiza',
  'fuenlabrada': 'Fuenlabrada', 'sabadell': 'Sabadell', 'logrones': 'Logrones', 'numancia': 'Numancia', 'extremadura': 'Extremadura',
};

const CANONICAL = new Set(Object.values(ALIASES));

export function canonicalTeam(name, known) {
  const n = norm(name);
  if (ALIASES[n]) return ALIASES[n];
  for (const c of CANONICAL) if (norm(c) === n) return c;
  if (known) {
    for (const k of known) if (norm(k) === n) return k;
    // coincidencia aproximada por palabras distintivas ("Real Ávila" NO es "Real Madrid")
    const GENERIC = new Set(['real', 'racing', 'sporting', 'atletico', 'deportivo', 'union', 'united', 'city', 'athletic', 'balompie', 'olimpic', 'olimpico', 'cultural', 'gimnastica']);
    const words = new Set(n.split(' ').filter(w => w.length > 2 && !GENERIC.has(w)));
    if (!words.size) return name;
    let best = null, bestScore = 0;
    for (const k of known) {
      const kw = norm(k).split(' ').filter(w => w.length > 2 && !GENERIC.has(w));
      if (!kw.length) continue;
      const inter = kw.filter(w => words.has(w)).length;
      const sc = inter / Math.max(1, Math.max(kw.length, words.size));
      if (sc > bestScore) { bestScore = sc; best = k; }
    }
    if (bestScore >= 0.5) return best;
  }
  return name;
}

// Nombres para mostrar en la app (más reconocibles que los de football-data.co.uk)
const DISPLAY = {
  'Ath Madrid': 'Atlético de Madrid', 'Ath Bilbao': 'Athletic Club', 'Betis': 'Real Betis', 'Celta': 'Celta de Vigo',
  'Sociedad': 'Real Sociedad', 'Sociedad B': 'Real Sociedad B', 'Espanol': 'Espanyol', 'Vallecano': 'Rayo Vallecano', 'Alaves': 'Alavés',
  'La Coruna': 'Deportivo de La Coruña', 'Sp Gijon': 'Sporting de Gijón', 'Santander': 'Racing de Santander', 'Ferrol': 'Racing de Ferrol',
  'Leonesa': 'Cultural Leonesa', 'Oviedo': 'Real Oviedo', 'Zaragoza': 'Real Zaragoza', 'Valladolid': 'Real Valladolid',
  'Leganes': 'Leganés', 'Cadiz': 'Cádiz', 'Almeria': 'Almería', 'Malaga': 'Málaga', 'Cordoba': 'Córdoba', 'Castellon': 'Castellón',
  'Mirandes': 'Mirandés', 'Alcorcon': 'Alcorcón', 'Logrones': 'Logroñés', 'Real Madrid B': 'Real Madrid Castilla',
};
export function displayName(c) { return DISPLAY[c] || c; }
