# EX-3 · Colección de dibujos nativos

Versión 0.2.0 · 13 de diciembre de 2026

Se conserva el método A de [EX-2](EX-2.md) para BTCUSDT perpetuo, Last Price y tick de 0,1 USDT. La página recibe únicamente la colección visible con datos válidos. El gestor y la migración se describen en [EX-9](EX-9.md).

## Propiedad, concurrencia y compatibilidad

- `detect.ts` comprueba el documento superior, la ruta, un único marco Financial Chart visible, su origen, la API, serie, fuente, tick, disponibilidad de datos y rangos. Una inspección devuelve los límites de precios para toda la colección.
- `main.ts` agrupa eventos en una microtarea, mantiene tres suscripciones por gráfico y un único sondeo de 500 ms. Al sustituir el gráfico o salir de la página libera las suscripciones. Un alta o retirada asíncrona puede pedir otra inspección al terminar.
- `level.ts` conserva la relación entre el ID estable de cada definición, el marco, el gráfico, el ID nativo y la referencia de la figura. Cada ID serializa sus propias operaciones. Los cambios de instancia o la desactivación invalidan las altas pendientes. La reconciliación vuelve a comprobar la identidad antes de escribir y tras retirar. El inventario visible puede omitir dibujos de otros símbolos.
- El alta usa `horizontal_line`, `lock`, `disableSave`, `disableSelection` y `disableUndo`. Las modificaciones usan `setPoints` y `setProperties` solo cuando difieren los valores. Si el estilo no se aplica, se intenta recrear únicamente la figura afectada. Si tampoco funciona al crearla, se retira y se informa **Estilo incompatible**. Un fallo de retirada conserva la referencia para reintentar.
- `isolated.ts` lee almacenamiento y escucha cambios. `protocol.ts` valida formato, versión 1, secuencia, ámbito, IDs, propiedades y estados. Se admiten 64 manuales y nueve reglas. Las cadenas JSON están limitadas a 65 536 unidades UTF-16 de petición y 16 384 de respuesta. Se ignoran secuencias antiguas. Los eventos DOM se pueden falsificar y no autorizan escrituras, comandos privilegiados ni peticiones de red.

| Gráfico observado | Resultado de la inspección y la edición |
| --- | --- |
| `/futures/usdt/` · TT 29.4.0 · `tvWidget` | `setProperties` cambió texto, `linecolor`, `textcolor`, `linewidth` y `linestyle`. Se verificó el mismo ID y `showLabel` verdadero. |
| `/trade-swap/usdt/` · TT 31.1.0 · `tradingViewApi` del marco | Mismas propiedades y actualización en sitio. El texto se ve aunque `getProperties()` omite `showLabel`. Se rechaza un valor explícitamente falso. |

El trazo continuo usa 0, el punteado 1 y el discontinuo 2. La verificación visual y la lectura del canvas a DPR 1 confirmaron trazos de 1, 2, 3 y 4 px. En las capturas, los puntos amarillos ocupan 3 px seguidos y los segmentos turquesa 20 px. El trazo continuo rosa puede quedar parcialmente tapado por velas. La prueba distingue la longitud de los segmentos y la cobertura total.

[Chrome · futures](evidencias/ex3-futures.png) · [Brave · trade-swap](evidencias/ex3-trade-swap.png)

## Matriz de Bitget real

Fedora, Node 24.22.3, npm 11.19.1, Playwright 1.66.0, Chrome for Testing 160.0.8195.19 y Brave 159.1.101.63 con Chromium 159.0.8154.59. Perfiles temporales en inglés, sin sesión, headless, 1700 × 1050, DPR 1. Reproducción en el [README](../README.md) con `npm run test:bitget`, la opción `--trade-swap` y `BRAVE_PATH`.

| Prueba | Esperado | Observado |
| --- | --- | --- |
| Referencia de Bitget creada con Horizontal Line y Coordinates | Centros separados como máximo 1 px CSS | En futures a 60960.2 y en trade-swap a 47654.1, ambos centros en 199,5. Diferencia de 0 px en los dos navegadores. |
| Tres líneas de la extensión, dos coincidentes | Una entidad por ID y referencia ajena intacta | Cuatro entidades con la referencia. Edición de un tick, cambio de nombre y estilos parciales conservan IDs. El borrado final deja la referencia ajena. |
| Intervalos | Mantener precios y cantidad | 1m, 3m, 15m, 1H, 4H y 1D verificados por resolución y puntos. |
| Zoom X/Y, arrastre y autoescala | Cambiar escala sin mover precios | Cambiaron los rangos temporal y vertical. Se confirmó autoescala y se conservaron puntos y estilos. |
| Lineal, log y vuelta | Conservar puntos | Modos 0 → 1 → 0 confirmados. Al sacar las tres líneas de rango se informaron tres estados Fuera de rango. Al recuperar la escala no hubo duplicados. |
| Tamaño y pantalla completa | Mantener la colección | 1550 × 950 y vuelta, ampliar y reducir con el botón de Bitget y entrar y salir de pantalla completa del iframe. |
| Mark, Index y Last | Retirar niveles incompatibles | Sin niveles propios en las dos fuentes alternativas. Al recuperar Last se verificaron las tres manuales y la referencia. |
| Desconectar y recrear el marco | Liberar la instancia anterior y recuperar una sola colección | Standard dejó cero marcos Financial Chart. Al volver a TradingView el anterior estaba desconectado y el nuevo contenía la colección correcta. |
| BTC → ETH → BTC | Cero niveles BTC en ETH | Inventario vacío en ETH. Al volver se recuperaron precios, nombres, estilos y referencia manual. Se usó el selector del sitio en futures y navegación directa en trade-swap. |
| Recarga y reinicio | Recuperar solo lo visible | Se verificaron las preferencias del mismo perfil, la línea oculta y su reactivación, sin duplicados. |

El ensayo se ejecutó en las dos rutas en cada navegador. La medición de centros corresponde al caso de referencia inicial. En las transformaciones se comprobaron propiedades y precios nativos. No hay auditoría continua de píxeles en producción.

## Casos controlados y límites

- Sobre el gráfico real se escribieron diez precios rápidos en almacenamiento de prueba y se recuperó el último con los mismos IDs. Se añadieron retardos artificiales de 600 ms a las respuestas de creación y a la retirada nativa. Se alternó visibilidad con tres operaciones pendientes. Solo quedó la referencia al ocultar y reapareció una figura por ID al activar. No se interceptó tráfico de mercado.
- Se ejecutaron `npm ci`, `npm run typecheck`, `npm test` y `npm run build`. Los siete archivos de `dist/` coincidieron por SHA-256 con los probados antes de reinstalar.
- `npm test` pasó 18/18 en la entrega conjunta. Los gráficos simulados cubren ID reutilizado, inventario filtrado, alta tardía, pérdida de acceso, sustitución de instancia, estilo ignorado, reintento de retirada, cambio de periodo de PDH visible y ausencia de recreaciones repetidas. La prueba de MAIN con 12 líneas contó diez inspecciones en diez sondeos, tres suscripciones activas y cero en la instancia retirada.
- Las pruebas iniciales detectaron que un arrastre sobre el borde inferior no movía el rango temporal. Se tomó el eje del canvas real. También se corrigió la comprobación de trazo continuo por solapamiento de velas y se identificó el botón de ampliar por su SVG y su posición junto al menú del gráfico.
- Una ejecución de Brave en futures superó los 30 s de espera de datos al reiniciar. Se añadió diagnóstico del gráfico y se amplió la espera a 60 s. El recorrido completo pasó al repetirlo.
- La compatibilidad depende de la estructura de Bitget y de estas versiones del widget. Las etiquetas pueden superponerse. No se validaron perfiles autenticados, otros idiomas, otras escalas de pantalla ni Chrome estable con ventana.
