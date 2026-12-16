# Resultados del backtest (2023/24, 2024/25, 2025/26)

Generado: 2026-12-16T16:00:54.554Z. Competiciones: LaLiga y Segunda. Mercados: 1X2, Más/menos 2,5, Hándicap asiático (línea principal).
Cuotas de apuesta: Bet365 (cuotas de apertura de football-data.co.uk) como sustituto de Winamax. Bankroll inicial: 1000 €.
Criterios: prob. ≥ 65.0 %, EV ≥ 3.0 %, cuota ≥ 1.4, confianza ≥ media, ¼ Kelly con máx. 3 %, una apuesta por partido.

## Calidad del modelo (1X2, menor es mejor)
| Comparación | Log-loss | Brier |
|---|---|---|
| Modelo | 1.0154 | 0.6079 |
| Bet365 apertura (sin margen) | 0.9951 | 0.5946 |
| Pinnacle cierre (sin margen, 2061 partidos) | 0.9970 (modelo en esos partidos: 1.0185) | |

Variantes del modelo:
- Solo goles (Dixon-Coles clásico): 1.0168
- Goles + xG aproximado por tiros: 1.0175
- Goles + xG aprox. + ELO (modelo final): 1.0154

## Escenarios (mismos criterios, distinta forma de calcular la probabilidad)
| Escenario | Apuestas | % acierto | Beneficio | Yield | CLV Pinnacle | Caída máx. |
|---|---|---|---|---|---|---|
| Modelo + Pinnacle (0,7) — por defecto | 1 | 100.0 % | 9.98 € | 57.0 % | 9.0 % | 0.0 % |
| Modelo + Pinnacle (0,5) | 11 | 63.2 % | 4.69 € | 1.9 % | 0.9 % | 4.5 % |
| Solo modelo | 294 | 54.5 % | -556.77 € | -8.5 % | -1.4 % | 61.6 % |

Peso de Pinnacle en la mezcla (solo partidos con cuota de Pinnacle):
| Peso | Apuestas | % acierto | Yield | Yield stake plano | CLV Pinnacle | Brier 1X2 (todas) |
|---|---|---|---|---|---|---|
| 0 | 249 | 56.4 % | -7.0 % | -5.9 % | -1.4 % | 0.2035 |
| 0.5 | 11 | 63.2 % | 1.9 % | 0.8 % | 0.9 % | 0.2007 |
| 0.7 | 1 | 100.0 % | 57.0 % | 57.0 % | 9.0 % | 0.2000 |
| 0.8 | 0 | — | — | — | — | 0.1997 |
| 0.9 | 0 | — | — | — | — | 0.1994 |
| 1 | 0 | — | — | — | — | 0.1993 |

## Detalle del escenario "Solo modelo" (la muestra más grande)
- Apuestas: 294 (acertadas 143.5, falladas 120, nulas 18)
- % de acierto: 54.5 % · cuota media 1.71
- Beneficio: -556.77 € · Yield: -8.5 % · ROI sobre bankroll: -55.7 %
- Bankroll final: 443.23 € · Caída máxima: 61.6 %
- CLV vs Pinnacle cierre: -1.4 % (204 apuestas, mejores que el cierre 31.9 %)
- CLV vs Bet365 cierre: 0.2 % (235 apuestas)
- Rachas: máx. aciertos 11, máx. fallos 13
- Apuestas omitidas por límites de pérdidas: 12

| Temporada | Apuestas | % acierto | Beneficio | Yield | CLV Pinnacle |
|---|---|---|---|---|---|
| 2023/24 | 106 | 62.6 % | -20.55 € | -0.7 % | -1.8 % |
| 2024/25 | 98 | 47.2 % | -394.97 € | -17.7 % | -0.8 % |
| 2025/26 | 90 | 52.6 % | -141.25 € | -10.6 % | -1.6 % |

| Mercado | Apuestas | % acierto | Yield |
|---|---|---|---|
| Más/menos goles | 157 | 61.1 % | -3.7 % |
| Hándicap asiático | 137 | 44.6 % | -13.9 % |

| Competición | Apuestas | % acierto | Yield |
|---|---|---|---|
| Segunda | 174 | 55.7 % | -6.6 % |
| LaLiga | 120 | 52.8 % | -11.3 % |

Calibración (prob. del modelo vs. frecuencia real):
- 65.0 %–70.0 %: esperado 67.2 %, real 53.3 % (197)
- 70.0 %–75.0 %: esperado 71.6 %, real 56.1 % (66)
- 75.0 %–80.0 %: esperado 75.9 %, real 60.0 % (10)
- 80.0 %–85.0 %: esperado 81.9 %, real 50.0 % (2)
- 85.0 %–90.0 %: esperado 85.0 %, real 0.0 % (1)

## Diagnóstico: todas las apuestas con EV ≥ +3 % (sin filtro de probabilidad), stake plano
- 896 apuestas · acierto 40.3 % · yield -11.3 % · CLV Pinnacle -1.1 %
