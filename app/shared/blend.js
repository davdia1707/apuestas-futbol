// Mezcla de la probabilidad del modelo con la probabilidad sin margen de una casa "afilada"
// (Pinnacle). El backtest muestra que el modelo solo es peor que el mercado, así que la
// probabilidad final se apoya en el mercado y el modelo solo la corrige.
// prob: probabilidad condicionada a que no sea nula; pp: prob. de devolución (hándicaps enteros).
export function blendProb(modelProb, sharpProb, weight) {
  if (sharpProb == null || !(weight > 0)) return modelProb;
  return weight * sharpProb + (1 - weight) * modelProb;
}

export function blendedSelection({ prob, pp = 0 }, sharpProb, weight) {
  const p = blendProb(prob, sharpProb, weight);
  return { prob: p, pw: p * (1 - pp), pp };
}
