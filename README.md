# Apuestas de valor — fútbol español

App para el móvil (PWA) que analiza partidos de **LaLiga, Champions League (equipos españoles) y Copa del Rey**, compara la probabilidad estimada con las cuotas de Winamax España, solo recomienda apuestas que cumplan **todos** tus criterios y lleva el historial de aciertos y fallos.

> **Léelo antes de apostar.** El backtest (ver [BACKTEST.md](BACKTEST.md) o la pestaña *Historial → Backtest*) muestra que **el modelo estadístico por sí solo pierde dinero** frente a las casas (en LaLiga, yield −11,9 % en 3 temporadas). Por eso, por defecto, la probabilidad final se apoya en Pinnacle (la casa más precisa) y el modelo solo la corrige. Con esa configuración salen **muy pocas** recomendaciones, y casi todos los días verás «Hoy no hay apuestas recomendadas». Es lo esperado. Ningún modelo garantiza beneficios.

---

## 1. Qué hay en cada carpeta

| Carpeta | Qué es |
|---|---|
| `app/` | La aplicación del móvil (HTML + JavaScript, sin compilar). |
| `app/shared/` | El modelo: Poisson / Dixon-Coles, ELO, mercados, cuotas, criterios y estadísticas. Lo usan tanto el móvil como el servidor. |
| `app/data/` | Los datos que genera el servidor cada hora (partidos, resultados, backtest). |
| `backend/` | El *pipeline* (descarga datos, ajusta el modelo, recoge cuotas, resuelve partidos, envía notificaciones) y el backtest. |
| `config/settings.json` | Umbrales que usa el servidor para decidir si te envía una notificación. |
| `.github/workflows/` | La tarea automática que GitHub ejecuta cada hora, gratis. |
| `tests/` | Pruebas automáticas del modelo. |

Tu **historial se guarda solo en el móvil** (no sale del teléfono). Haz copias desde *Ajustes → Exportar copia*.

## 2. Probarlo en tu ordenador (5 minutos)

Ya tienes Node.js instalado. Abre PowerShell en la carpeta `apuestas-futbol` y ejecuta:

```powershell
npm test
```
Deben salir 10 pruebas en verde (`pass 10`).

```powershell
npm run backtest
```
Descarga 7 temporadas de LaLiga y Segunda (Segunda solo para entrenar el modelo) y simula los partidos de LaLiga de 2023/24, 2024/25 y 2025/26. Tarda menos de un minuto. El resumen queda en `BACKTEST.md`.

```powershell
npm run demo
```
Genera datos de **demostración**: partidos reales ya jugados con la fecha movida a los próximos días, para poder probar la app aunque no haya jornada.

```powershell
npm run serve
```
Abre <http://localhost:8080> en el navegador. Prueba a entrar en un partido y escribir cuotas en la columna «Winamax ES».

Para simular que los partidos de la demo terminan y ver cómo se resuelve el historial:
```powershell
node backend/pipeline.js --demo --resolve
```
Después pulsa ↻ en la app.

## 3. Publicarla en internet gratis con GitHub

1. Crea una cuenta en <https://github.com> (gratis).
2. Crea un repositorio nuevo, por ejemplo `apuestas-futbol`. Tiene que ser **público** para usar GitHub Pages gratis. Lo que se publica son los partidos y las predicciones; tus apuestas no, porque viven en el móvil. Las claves de las APIs van en *secretos* y nunca se ven.
3. Sube el proyecto desde PowerShell, dentro de la carpeta `apuestas-futbol`. Cambia `TU_USUARIO` por tu usuario de GitHub:
   ```powershell
   git init -b main
   ```
   ```powershell
   git add .
   ```
   ```powershell
   git commit -m "Primera versión"
   ```
   ```powershell
   git remote add origin https://github.com/TU_USUARIO/apuestas-futbol.git
   ```
   ```powershell
   git push -u origin main
   ```
4. En GitHub, dentro del repositorio:
   - **Settings → Pages → Source: GitHub Actions**.
   - **Settings → Actions → General → Workflow permissions: Read and write permissions** → Save.
5. Ve a la pestaña **Actions → «Actualizar datos y publicar la app» → Run workflow**. Al terminar (unos 2 minutos), la app estará en `https://TU_USUARIO.github.io/apuestas-futbol/`.

Sin claves funciona en **modo básico**: solo LaLiga, sin lesiones y **sin recomendaciones**, porque falta la referencia de Pinnacle. Para el modo completo sigue el paso 4.

## 4. Claves de las APIs (secretos de GitHub)

En el repositorio: **Settings → Secrets and variables → Actions → New repository secret**.

| Secreto | Dónde conseguirlo | Para qué |
|---|---|---|
| `API_FOOTBALL_KEY` | <https://dashboard.api-football.com> (regístrate y copia tu *API key*) | Champions y Copa del Rey; lesiones, alineaciones, árbitro, xG real y resultados rápidos |
| `ODDS_API_KEY` | <https://the-odds-api.com> (plan gratuito, tu clave llega por email) | Cuotas de Pinnacle (referencia y cierre para el CLV) y de Winamax **Francia** |

Variables opcionales (**Settings → Secrets and variables → Actions → Variables**):
- `ODDS_MARKETS`: por defecto `h2h,totals`. Añade `,spreads` para hándicap asiático, que gasta más créditos.
- `ODDS_REFRESH_HOURS`: por defecto `12`.

### Límites y costes (compruébalos en sus webs, cambian)

| Fuente | Gratis | De pago | Notas |
|---|---|---|---|
| football-data.co.uk | Sí, sin clave | — | Resultados, tiros, córners, tarjetas y cuotas históricas de Primera y Segunda. Se actualiza unas 2 veces por semana. No tiene xG. |
| ClubElo | Sí, sin clave | — | ELO de clubes europeos (para partidos europeos). |
| API-Football | 100 peticiones/día, **temporadas limitadas** (puede que no incluya la actual) | Pro ≈ 19 $/mes, 7.500/día | El pipeline gasta entre 30 y 80 peticiones al día. Si el plan gratuito no da la temporada actual, verás el error en *Ajustes → Estado del servidor*. |
| The Odds API | 500 créditos/mes | desde ≈ 30 $/mes | Cada consulta cuesta 1 crédito por mercado. Con `h2h,totals` y LaLiga + Champions + Copa se gastan unos 400–900 al mes según la jornada. Con 500 gratis te quedarás corto algunos meses: sube `ODDS_REFRESH_HOURS` a 24. |

**Winamax España no está en ninguna API legal que haya encontrado.** The Odds API solo tiene Winamax Francia (`winamax_fr`). Por eso la cuota buena la metes tú: a mano o con una captura (OCR en el propio móvil). No hay scraping de Winamax.

## 5. Instalarla en el Android

1. Abre `https://TU_USUARIO.github.io/apuestas-futbol/` en **Chrome**.
2. Menú ⋮ → **Instalar aplicación** (o «Añadir a pantalla de inicio»).
3. Ábrela desde el icono. Funciona a pantalla completa y sin conexión, con los últimos datos.
4. En **Ajustes** pon tu bankroll y tus límites de pérdidas.

## 6. Notificaciones push (opcional)

Sirven para recibir avisos con la app cerrada: candidatas según Winamax FR y partidos terminados.

1. En PowerShell, en tu ordenador:
   ```powershell
   npx web-push generate-vapid-keys
   ```
   Te pedirá instalar `web-push` (es el paquete estándar para esto). Copia las dos claves.
2. Crea los secretos `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` en GitHub y lanza el workflow una vez (*Run workflow*).
3. En el móvil: *Ajustes → Activar notificaciones* → acepta → **Copiar**.
4. Pega ese texto en un secreto nuevo llamado `PUSH_SUBSCRIPTION`.

Además, la app te avisa en el propio móvil cuando la abres y se ha resuelto alguna apuesta.

## 7. Uso diario

1. **Partidos**: los próximos (hoy, mañana, semana), con la probabilidad 1X2 y filtros por competición.
2. Entra en un partido y mira el análisis: goles esperados, forma en casa y fuera, xG, H2H, bajas, descanso y rotaciones, árbitro e importancia.
3. Abre Winamax ES y **escribe las cuotas** que te interesen (o pulsa *Leer captura* y elige el mercado). Para quitar el margen de la casa, escribe todas las opciones del mercado (1, X y 2, por ejemplo).
4. Si una selección cumple **todos** los criterios (✅), se guarda sola en el historial y aparece en **Recomendadas**, con probabilidad, EV, confianza, stake sugerido (¼ de Kelly, máximo 3 %) y el motivo.
5. Si apuestas de verdad, pulsa **Marcar como apostada** y corrige el stake o la cuota reales si hace falta.
6. Cuando el partido termina, el resultado se actualiza solo. Si quieres, escribe en el historial la **cuota de cierre de Winamax ES** para tu CLV. La de Pinnacle se guarda automáticamente.
7. **Historial → Estadísticas**: aciertos, ROI, yield, bankroll, desglose, calibración, CLV y rachas. Cuando haya 40 o más selecciones resueltas, verás propuestas de ajuste de umbrales, que nunca se aplican solas.

## 8. Cómo funciona el modelo

1. **Dixon-Coles** con decaimiento temporal (vida media de unos 12 meses) sobre los 3 últimos años de LaLiga y Segunda. Los «goles» mezclan al 50 % goles reales y xG: real si viene de API-Football, aproximado a partir de tiros si no.
2. **ELO** propio, con un 25 % de peso en la superioridad. En partidos europeos se usa ClubElo, y entonces la confianza máxima es «media».
3. **Contexto** (heurístico): bajas confirmadas (−1,5 % de ataque por baja, máximo −10 %), menos de 3 días de descanso y partido europeo en los 3 días siguientes (rotaciones).
4. **Mercados**: 1X2, doble oportunidad, más/menos 1,5, 2,5 y 3,5, ambos marcan y hándicap asiático (incluidas líneas de cuarto y medias ganancias o pérdidas).
5. **Margen de la casa** eliminado con el método de Shin (3 opciones) o proporcional (2 opciones).
6. **Probabilidad final** = 70 % Pinnacle sin margen + 30 % modelo (ajustable en *Ajustes*). Para la doble oportunidad se usa el 1X2 de Pinnacle.
7. **EV** = probabilidad × cuota − 1.
8. **Confianza**: alta, media o baja según los datos del equipo, las dudas por lesión sin alineación confirmada, si el cálculo es solo con ELO y si hay referencia de Pinnacle.

## 9. Lo que no se puede hacer (o no es fiable)

- **Cuotas de Winamax ES automáticas**: no existe una vía legal; se meten a mano o con OCR.
- **Alineaciones probables**: ninguna API fiable las da. La oficial llega 40–60 min antes.
- **Copa del Rey contra equipos modestos** (Primera RFEF o inferiores): no hay datos suficientes y la app no da predicción para esos partidos.
- **Backtest de Copa, Champions, doble oportunidad y ambos marcan**: no hay cuotas históricas gratuitas, así que el backtest cubre solo 1X2, más/menos 2,5 y hándicap asiático de LaLiga, con Bet365 en lugar de Winamax.
- **Cuota de cierre**: es la última foto antes del partido (GitHub ejecuta la tarea cada hora y a veces se retrasa), no la cuota exacta del pitido inicial.
- **Importancia del partido y efecto de las bajas**: son heurísticas sencillas, no un modelo validado.
- **GitHub** desactiva las tareas programadas de repositorios sin actividad durante 60 días. Como el pipeline hace *commits* de datos, no debería pasar, pero si se para, reactívala en *Actions*.
- Si ganas de forma constante, Winamax puede **limitar tu cuenta**.

## 10. Juego responsable

Solo mayores de 18 años. Apuesta solo lo que puedas permitirte perder y respeta los límites de pérdidas. Las ganancias se declaran en el IRPF. Si el juego deja de ser un entretenimiento, pide ayuda: <https://www.jugarbien.es> · FEJAR 900 200 225.
