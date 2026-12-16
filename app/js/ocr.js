// OCR en el propio móvil con Tesseract.js (se descarga la primera vez, ~10 MB, y queda en caché).
// La imagen NO se envía a ningún servidor. Lee las cuotas en orden de arriba abajo / izquierda a derecha.
const CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let loading = null;

function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = CDN; s.async = true;
    s.onload = () => resolve(window.Tesseract);
    s.onerror = () => { loading = null; reject(new Error('No se pudo descargar el motor de OCR (¿sin conexión?)')); };
    document.head.appendChild(s);
  });
  return loading;
}

// Mejora el contraste para capturas con fondo oscuro (como la app de Winamax).
async function preprocess(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(2, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext('2d');
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  let sum = 0;
  for (let i = 0; i < img.data.length; i += 4) sum += img.data[i] * 0.3 + img.data[i + 1] * 0.59 + img.data[i + 2] * 0.11;
  const dark = sum / (img.data.length / 4) < 128;
  for (let i = 0; i < img.data.length; i += 4) {
    let g = img.data[i] * 0.3 + img.data[i + 1] * 0.59 + img.data[i + 2] * 0.11;
    if (dark) g = 255 - g;
    g = g > 150 ? 255 : g < 90 ? 0 : g;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function extractOdds(text) {
  const out = [];
  for (const m of text.matchAll(/(?<![\d.,])(\d{1,2})[.,](\d{2})(?![\d.,%])/g)) {
    const v = Number(`${m[1]}.${m[2]}`);
    if (v >= 1.01 && v <= 50) out.push(v);
  }
  return out;
}

export async function readOddsFromImage(file, onProgress) {
  if (!file) throw new Error('No se ha elegido imagen');
  const T = await loadTesseract();
  const canvas = await preprocess(file);
  const { data } = await T.recognize(canvas, 'eng', {
    logger: m => { if (m.status === 'recognizing text' && onProgress) onProgress(m.progress); },
  });
  return extractOdds(data.text || '');
}
