// Distribución de Poisson y matriz de marcadores con la corrección de Dixon-Coles.
// Este archivo se usa tanto en el servidor (Node) como en el móvil (navegador).

const LOG_FACT = [0];
for (let i = 1; i <= 40; i++) LOG_FACT[i] = LOG_FACT[i - 1] + Math.log(i);

export function logFactorial(k) {
  if (Number.isInteger(k) && k <= 40) return LOG_FACT[k];
  return lgamma(k + 1);
}

// Aproximación de Lanczos para log(Gamma(x)); necesaria para "goles" no enteros (mezcla con xG).
export function lgamma(x) {
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

export function poissonPmf(k, lambda) {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  return Math.exp(k * Math.log(lambda) - lambda - logFactorial(k));
}

// Factor tau de Dixon-Coles: corrige la frecuencia de 0-0, 1-0, 0-1 y 1-1.
export function dcTau(h, a, lh, la, rho) {
  if (h === 0 && a === 0) return 1 - lh * la * rho;
  if (h === 0 && a === 1) return 1 + lh * rho;
  if (h === 1 && a === 0) return 1 + la * rho;
  if (h === 1 && a === 1) return 1 - rho;
  return 1;
}

// Matriz P[h][a] de probabilidad de cada marcador (normalizada a 1).
export function scoreMatrix(lh, la, rho = 0, maxGoals = 10) {
  const ph = [], pa = [];
  for (let i = 0; i <= maxGoals; i++) { ph[i] = poissonPmf(i, lh); pa[i] = poissonPmf(i, la); }
  const m = [];
  let total = 0;
  for (let h = 0; h <= maxGoals; h++) {
    m[h] = [];
    for (let a = 0; a <= maxGoals; a++) {
      const p = Math.max(0, ph[h] * pa[a] * dcTau(h, a, lh, la, rho));
      m[h][a] = p;
      total += p;
    }
  }
  for (let h = 0; h <= maxGoals; h++) for (let a = 0; a <= maxGoals; a++) m[h][a] /= total;
  return m;
}
