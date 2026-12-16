// "¿Qué significa?": glosario muy sencillo.
const TERMS = [
  ['🎯', 'Probabilidad', 'Cuántas veces de cada 100 sale esa apuesta.', '70 % = de cada 10 partidos así, aciertas unos 7.'],
  ['💶', 'Cuota', 'Lo que multiplica tu dinero si aciertas.', 'Apuestas 10 € a cuota 1,50 → cobras 15 € (ganas 5).'],
  ['📏', 'Cuota mínima', 'La cuota a partir de la cual la apuesta merece la pena. Si Winamax paga más, bien; si paga menos, mal.', 'Probabilidad 50 % → cuota mínima 2,00.'],
  ['⚖️', 'Valor', 'Si la cuota paga lo que debería según la probabilidad.<br><span class="val good">▲ Buena</span> paga de más · <span class="val ok">● Justa</span> más o menos lo correcto · <span class="val bad">▼ Mala</span> paga de menos', '+5 % = a la larga ganas 5 € por cada 100 apostados.'],
  ['⭐', 'Con valor', 'Apuestas muy probables <b>y</b> bien pagadas a la vez. Son las que la app recomienda. Muchos días no hay ninguna.', null],
  ['💰', 'Apostar (cantidad)', 'Cuánto dinero meter. La app lo calcula según tu banca: más cuanto mejor es la apuesta, y nunca más del 3 %.', 'Banca 500 € → como mucho 15 € por apuesta.'],
  ['🏦', 'Banca', 'El dinero que tienes apartado solo para apostar. Se cambia en Ajustes.', null],
  ['🎟️', 'Combinada', 'Varias apuestas juntas en un solo boleto. Hay que acertarlas <b>todas</b>. Las cuotas se multiplican, y la probabilidad también baja.', '1,50 × 1,60 = cuota 2,40.'],
  ['🟢', 'Riesgo bajo / medio / alto', 'Lo fácil que es acertar la combinada entera.<br>🟢 Bajo: más de 55 de cada 100 · 🟡 Medio: 35-55 · 🔴 Alto: 15-35', null],
  ['1️⃣', '1 · X · 2', 'Gana el de casa · Empate · Gana el de fuera.', null],
  ['🛡️', '"No pierde" (doble oportunidad)', 'Aciertas si ese equipo gana <b>o</b> empata.', '"Barcelona no pierde": vale si gana o empata.'],
  ['⚽', 'Más / Menos de 2,5 goles', 'Si en el partido habrá 3 goles o más, o 2 o menos (contando los de los dos equipos).', '2-1 = 3 goles → "Más de 2,5" acertada.'],
  ['🤝', 'Marcan los dos', 'Aciertas si los dos equipos meten al menos un gol.', null],
  ['🙅', 'Empate devuelve (empate no válido)', 'Apuestas a que gana un equipo, pero si empatan te devuelven el dinero.', null],
  ['🥅', 'Marca / no marca', 'Si ese equipo mete al menos un gol (o ninguno).', null],
  ['🧱', 'Gana sin recibir gol', 'El equipo gana y el rival no marca nada.', '1-0, 2-0, 3-0… sí. 2-1 no.'],
  ['🎯', 'Resultado exacto', 'Aciertas el marcador justo. Paga mucho porque es muy difícil.', null],
  ['⏱️', 'Descanso', 'Apuestas sobre lo que pasa solo en la 1.ª parte (hasta el minuto 45).', '"Gol en la 1.ª parte": vale si hay algún gol antes del descanso.'],
  ['🚩', 'Córners', 'Los saques de esquina del partido (de los dos equipos juntos, o de uno solo).', 'Media en LaLiga: unos 9-10 por partido.'],
  ['🟨', 'Tarjetas', 'Amarillas y rojas del partido. Ojo: cada casa las cuenta a su manera; mira las reglas en Winamax.', 'Media en LaLiga: unas 5 por partido.'],
  ['📉', 'Fiabilidad baja', 'En córners y tarjetas no hay cuotas de referencia gratis para afinar, así que la probabilidad es solo una estimación de la app. Úsala como orientación.', null],
  ['➖', 'Hándicap', 'Se suma o resta goles a un equipo antes de empezar.', '"Barcelona −1,5": tiene que ganar por 2 o más.'],
  ['●●○', 'Datos', 'Cuánta información tiene la app de esos equipos. Con menos puntos, más dudas.', null],
  ['📊', 'Pinnacle', 'Una casa de apuestas que calcula muy bien las probabilidades. La app la usa para afinar las suyas.', null],
  ['🇫🇷', 'Winamax FR', 'Las cuotas de Winamax Francia. Suelen ser casi iguales a las de España. Para estar seguro, escribe en el partido la que ves en tu Winamax.', null],
];

export function renderHelp(view) {
  view.innerHTML = `
    <div class="sec-title">❓ ¿Qué significa?</div>
    ${TERMS.map(([ic, t, d, ex]) => `<details class="card gl"><summary><span class="ic">${ic}</span>${t}</summary>
      <div class="body">${d}${ex ? `<div class="ex">${ex}</div>` : ''}</div></details>`).join('')}`;
}
