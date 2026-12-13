# EX-4 · Velas de BTCUSDT perpetuo

El [contrato de Bitget](https://www.bitget.com/docs/catalog/classic-contract-market/classic-contract-market) y la [consulta diaria](https://api.bitget.com/api/v2/mix/market/candles?symbol=BTCUSDT&productType=USDT-FUTURES&granularity=1Dutc&kLineType=MARKET&limit=15) se contrastaron el 13/12/2026. Se usa Last Price, con tick 0,1 USDT. La extensión solo descarga las 15 velas diarias. Las otras dos consultas se hicieron por separado para verificar los resultados.

El cliente exige un GET fijo sin credenciales, redirecciones ni caché HTTP. El cálculo recibe la hora en milisegundos. Exige código 00000 y fecha de Bitget del mismo día UTC. Ordena por apertura y rechaza fechas ambiguas, duplicadas, futuras o sin alinear. Una fila sin los siete campos o con OHLC incoherente, no positivo o fuera de tick deja un hueco. Los dos volúmenes no intervienen. Cada regla exige sus fechas exactas. Para la semana anterior se exigen los siete días completos.

| Regla | Origen UTC en la consulta del domingo | USDT |
|---|---|---:|
| PDH / PDL | Máximo y mínimo del sábado 12/12 | 48278.6 / 46915.5 |
| MH / ML | Máximo y mínimo del último lunes cerrado, 07/12 | 48743.3 / 45836.7 |
| MEQ | Media de MH y ML | 47290.0 |
| DO | Apertura del 13/12 | 47603.3 |
| WO | Apertura del lunes 07/12 | 46400.1 |
| PWH / PWL | Extremos del 30/11 al 06/12 | 61486.1 / 40791.6 |

La amplitud del lunes fue 2906.6 USDT. El lunes se mantiene el rango del lunes anterior. El martes a las 00:00 UTC cambia el rango. Los cálculos usan ticks enteros. Si MEQ cae entre dos ticks se conserva su valor exacto y se dibuja y copia el tick superior. DO y WO pueden usar la apertura del día en curso.

## Contraste reproducible

- [Respuesta real de 15 filas](../tests/bitget-2026-12-13.json) a las 19:49:26 UTC. Los 14 días cerrados coincidieron en OHLC con la agregación de 24 filas por día de una consulta de 360 velas 1H a las 19:50:03 UTC.
- PWH difiere del 61922.6 indicado en EX-4. El máximo del 01/12 fue 61486.1 y ningún otro día de esa semana lo superó. La consulta 1Wutc de tres filas a las 19:50:15 UTC devolvió para el 30/11 apertura 59980.3, máximo 61486.1, mínimo 40791.6 y cierre 46400.1. Las tres granularidades concuerdan.
- `npm test` reproduce la respuesta guardada y, por separado, el vector de nueve precios de EX-4 con un máximo simulado a las 19:43. Se comprueba también el orden invertido. No se presupone equivalencia con indicadores de terceros ni con una sesión diaria de otro huso.
