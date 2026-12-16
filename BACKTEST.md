# Resultados del backtest (2023/24, 2024/25, 2025/26)

Generado: 2026-12-16T18:10:34.465Z. Competición: LaLiga (Segunda solo se usa para entrenar el modelo). Mercados: 1X2, Más/menos 2,5, Hándicap asiático (línea principal).
Cuotas de apuesta: Bet365 (cuotas de apertura de football-data.co.uk) como sustituto de Winamax. Bankroll inicial: 1000 €.
Criterios: prob. ≥ 65.0 %, EV ≥ 3.0 %, cuota ≥ 1.4, confianza ≥ media, ¼ Kelly con máx. 3 %, una apuesta por partido.

## Calidad del modelo (1X2, menor es mejor)
| Comparación | Log-loss | Brier |
|---|---|---|
| Modelo | 0.9764 | 0.5800 |
| Bet365 apertura (sin margen) | 0.9529 | 0.5649 |
| Pinnacle cierre (sin margen, 948 partidos) | 0.9476 (modelo en esos partidos: 0.9724) | |

Variantes del modelo:
- Solo goles (Dixon-Coles clásico): 0.9749
- Goles + xG aproximado por tiros: 0.9792
- Goles + xG aprox. + ELO (modelo final): 0.9764

## Escenarios (mismos criterios, distinta forma de calcular la probabilidad)
| Escenario | Apuestas | % acierto | Beneficio | Yield | CLV Pinnacle | Caída máx. |
|---|---|---|---|---|---|---|
| Modelo + Pinnacle (0,7) — por defecto | 0 | — | 0 € | — | — | 0.0 % |
| Modelo + Pinnacle (0,5) | 1 | 100.0 % | 13.95 € | 62.0 % | 10.2 % | 0.0 % |
| Solo modelo | 121 | 52.3 % | -341.02 € | -11.9 % | -1.1 % | 37.5 % |

Peso de Pinnacle en la mezcla (solo partidos con cuota de Pinnacle):
| Peso | Apuestas | % acierto | Yield | Yield stake plano | CLV Pinnacle | Brier 1X2 (todas) |
|---|---|---|---|---|---|---|
| 0 | 110 | 53.3 % | -10.9 % | -9.6 % | -1.1 % | 0.1927 |
| 0.5 | 1 | 100.0 % | 62.0 % | 62.0 % | 10.2 % | 0.1895 |
| 0.7 | 0 | — | — | — | — | 0.1885 |
| 0.8 | 0 | — | — | — | — | 0.1881 |
| 0.9 | 0 | — | — | — | — | 0.1877 |
| 1 | 0 | — | — | — | — | 0.1874 |

## Detalle del escenario "Solo modelo" (la muestra más grande)
- Apuestas: 121 (acertadas 57.5, falladas 52.5, nulas 5)
- % de acierto: 52.3 % · cuota media 1.73
- Beneficio: -341.02 € · Yield: -11.9 % · ROI sobre bankroll: -34.1 %
- Bankroll final: 658.98 € · Caída máxima: 37.5 %
- CLV vs Pinnacle cierre: -1.1 % (88 apuestas, mejores que el cierre 34.1 %)
- CLV vs Bet365 cierre: 0.5 % (94 apuestas)
- Rachas: máx. aciertos 5, máx. fallos 5
- Apuestas omitidas por límites de pérdidas: 6

| Temporada | Apuestas | % acierto | Beneficio | Yield | CLV Pinnacle |
|---|---|---|---|---|---|
| 2023/24 | 35 | 58.3 % | -41.37 € | -4.4 % | -2.7 % |
| 2024/25 | 53 | 47.0 % | -250.67 € | -19.5 % | 0.3 % |
| 2025/26 | 33 | 55.0 % | -48.98 € | -7.4 % | -1.5 % |

| Mercado | Apuestas | % acierto | Yield |
|---|---|---|---|
| Más/menos goles | 62 | 61.3 % | -3.1 % |
| Hándicap asiático | 59 | 40.6 % | -19.6 % |

| Competición | Apuestas | % acierto | Yield |
|---|---|---|---|
| LaLiga | 121 | 52.3 % | -11.9 % |

Calibración (prob. del modelo vs. frecuencia real):
- 65.0 %–70.0 %: esperado 67.3 %, real 52.2 % (92)
- 70.0 %–75.0 %: esperado 71.2 %, real 56.5 % (23)
- 75.0 %–80.0 %: esperado 76.8 %, real 0.0 % (1)

## Diagnóstico: todas las apuestas con EV ≥ +3 % (sin filtro de probabilidad), stake plano
- 842 apuestas · acierto 39.1 % · yield -12.0 % · CLV Pinnacle -1.4 %
