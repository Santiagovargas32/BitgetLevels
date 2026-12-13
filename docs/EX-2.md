# EX-2 · Línea anclada al precio

**Resultado del 13 de diciembre de 2026** · Método A validado en el [gráfico público de Bitget](https://www.bitget.com/futures/usdt/BTCUSDT). El widget dibuja EX-TEST, mantiene su precio en las transformaciones y permite retirarla sin afectar a la referencia manual. Se cumplieron los criterios de EX-2. La prueba cubre BTCUSDT perpetuo, Last Price y un solo nivel.

## Entorno y reproducción

Fedora 44 KDE, Chrome for Testing 160.0.8195.19 en modo headless con sandbox de Chrome, perfiles temporales sin sesión, idioma en-US, 1700 × 1050 y DPR 1. Node 24.22.3, npm 11.19.1, TypeScript 7.0.2, esbuild 0.28.2 y Playwright 1.66.0. La página informó TradingView TT v29.4.0, compilación del 25 de junio de 2025. No se usó el perfil personal ni se verificó Chrome estable con ventana en KDE.

Seguir el [README](../README.md) para cargar la extensión o ejecutar la comprobación real. En los ensayos con Playwright se utilizó el mismo sitio con datos en vivo, sin interceptar respuestas. Se comprobó primero el gráfico sin extensión y después con los scripts de `dist/` y el popup de Chrome. Los controles del exchange ajenos al gráfico y al cambio de contrato quedan fuera de las pruebas.

## Investigación y decisión

1. **API del gráfico.** Se encontró un iframe visible `Financial Chart` de 1063 × 476 con URL `blob:https://www.bitget.com/…`. En esta versión el documento superior expuso `window.tvWidget`. La igualdad de `_iFrame` con el nodo visible permitió asociarlo con esa instancia. El campo es privado y puede cambiar. Se observó que `activeChart()` puede lanzar durante el arranque aunque el global ya exista. El adaptador espera marco único, origen y URL coincidentes, API, `dataReady()`, rango temporal y escala válidos. Contrasta ruta, `symbol()`, `symbolExt()`, exchange Bitget, tipo futures, descripción inglesa de Last Price, `minmov=1` y `pricescale=10`. Rechaza precios fuera del tick sin redondearlos.
2. **Herramientas nativas.** El menú *Trend line tools* mostró *Horizontal Line* (Alt+H), *Horizontal Ray* (Alt+J) y *Trend Line* (Alt+T). Se verificaron los atajos anunciados en el menú, sin enviar pulsaciones globales. La referencia se creó con *Horizontal Line*, doble clic y *Coordinates*. La lectura de puntos confirmó el decimal exacto tras editarlo. Este mecanismo depende del idioma y del foco. Al funcionar A no se automatiza como alternativa en la extensión.
3. **Canvas o SVG.** No se necesitó una capa superpuesta. No se acredita una transformación propia en todos los redibujados. Los píxeles solo se leen en la prueba de aceptación. No hay conversión aproximada ni captura de clics en producción.

Los [content scripts de Chrome](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts) se limitan al documento superior de futuros USDT. MAIN accede al widget, ISOLATED comunica el diagnóstico con el popup y solicita al worker el precio de su pestaña. Se omiten `all_frames` y `match_origin_as_fallback` porque la API está en el padre y el segundo exigiría ampliar la ruta a `*`. El popup escribe [storage.session](https://developer.chrome.com/docs/extensions/reference/api/storage). Los eventos DOM se pueden falsificar desde la página y solo transportan precio o diagnóstico. No permiten invocar comandos arbitrarios, escoger IDs ni escribir preferencias desde la página.

La [API de dibujos](https://www.tradingview.com/charting-library-docs/latest/api/interfaces/Charting_Library.IChartWidgetApi/) funcionó con `activeChart().createShape`, `horizontal_line`, `lock`, `disableSave`, `disableSelection` y `disableUndo`. Se verificaron texto, precio, bloqueo y exclusión del guardado. `getShapeById`, `getPoints` y `setPoints` permiten verificar y actualizar la misma entidad. `removeEntity` recibe exclusivamente el ID creado y se comprueba identidad del objeto. Las peticiones se serializan y se vuelve a comprobar el destino al resolver una creación. Se observaron callbacks reales de `onIntervalChanged`, `onSymbolChanged` y `onVisibleRangeChanged` (2, 1 y 4 en una secuencia de intervalos y fuentes). Se liberan al cambiar de instancia. Una revisión cada 500 ms cubre inicialización, navegación SPA y recreación de marco.

**Fallo descubierto y corregido.** Al pasar a ETH, `getAllShapes()` devolvió una lista vacía aunque `getShapeById` aún resolvía la línea BTC original. Descartar el ID por ausencia en la lista causó dos líneas al regresar. Se reprodujo el fallo en una prueba aislada. Ahora se comprueba directamente el ID y la referencia de la instancia antes y después de retirar. Se repitió el recorrido en perfiles nuevos y el ID anterior dejó de resolverse en ETH.

## Pruebas sobre Bitget real

Para repetir la matriz, colocar la línea manual azul en un precio visible, fijarlo en *Coordinates* y crear la rosa al mismo precio. Verificar los puntos y el número de entidades después de cada operación. En las pruebas de escala se usaron los ejes, el panel, el botón log y la API de la escala principal. Las resoluciones se seleccionaron con `setResolution` y se comprobaron con `resolution()`. Para cambiar de contrato se pulsó el símbolo en la banda superior de Bitget, en la misma pestaña.

| Caso | Esperado | Observado |
| --- | --- | --- |
| Referencia y etiqueta | Mismo tick y diferencia ≤ 1 px CSS | Ambas en 47850.1, filas 281–282. Las etiquetas del eje muestran 47,850.1. |
| Crear, actualizar, retirar | Una entidad propia y precio exacto | 47850.1 → 50000.2 → 47850.1 con el mismo ID. Eliminar dejó solo la azul. También se ensayó un cambio de un tick en la prueba automática. |
| Zoom X | Mantener precio | Arrastre del eje temporal, rango de 224640 a 380160 minutos. Ambas en 47850.1. |
| Zoom Y y arrastre del panel | Mover ambas juntas | Filas 248–249 y luego 276–277. Sin cambio de precio. |
| Autoescala | Recalcular y alinear | Auto activado, vuelta a 281–282. |
| Lineal → log → lineal | Mismo anclaje en ambos modos | Modos 0 → 1 → 0, filas 281–282 → 264–265 → 281–282. |
| Salida y reentrada | Sin trazos fuera de escala, una línea propia al volver | Escala 60000–80000 sin trazos, estado Fuera de rango. Escala 46000–49000, filas 135–136 y estado Sincronizada. |
| Redimensionar | Reajuste sin duplicados | 1700 × 1050 → 1550 × 950 → tamaño inicial. Un dibujo propio y uno manual. |
| Pantalla completa | Mantener alineación al entrar y salir | Expandir gráfico de Bitget a 1700 × 978, filas 665–666. También se verificó Fullscreen API del iframe, filas 718–719. |
| 1m, 3m, 15m, 1H, 4H y 1D | Mismo precio y una EX-TEST estable al terminar cada cambio | Las seis disponibles. Lectura 47850.1 en ambas entidades, filas rosas 119–120, 222–223, 116–117, 199–200, 274–275 y 281–282 respectivamente. Puede cambiar el ID propio durante la carga. |
| BTC → ETH → BTC | Cero niveles BTC en ETH y uno al volver | En el mismo marco, ETH sin dibujos y estado Suspendida. De vuelta en BTC una EX-TEST y la manual original `c95qMy`. |
| Last → Mark o Index → Last | Suspender ante fuente distinta | Símbolos ~BTCUSDT y *BTCUSDT sin línea propia. Recuperada una en Last. |
| Recreación del iframe | Esperar sin dibujar y recuperar una sola línea | TradingView → Standard dejó cero marcos Financial Chart. Al volver cambió de `tradingview_59abc` a `tradingview_d99ae` y sobrevivió la manual. |
| Recarga y eliminación | Recuperar solo una propia y conservar manual | Tras recargar, dos líneas en total. Eliminar mantuvo ID, precio y propiedades de la manual. |

**Medición independiente.** En `npm run test:bitget`, a 60960.2, la media de índices de las filas del trazo azul antes de crear y del rosa después fue 199,5 en ambos casos. Diferencia **0 px CSS**. El test exige dos filas con más de un 40 % del ancho del canvas en el color exacto. Actualizó a 60960.3, verificó el mismo ID, ETH, BTC, recarga y retirada selectiva. Al ensayar el diálogo se detectó que reescribir el valor ya redondeado en pantalla podía dejar decimales internos. La prueba fuerza un cambio de valor y verifica su lectura. La matriz ampliada a 47850.1 se ejecutó por separado. Los rótulos del eje pueden desplazarse verticalmente para evitar solaparse, por lo que la comparación geométrica usa los trazos.

[Coincidencia lineal](evidencias/both.png) · [Escala logarítmica](evidencias/log.png) · [Referencia tras retirar EX-TEST](evidencias/manual.png)

## Pruebas locales y límites

- `npm ci --offline --no-audit --no-fund` con caché poblada, `npm run typecheck` y `npm run build` correctos. Los siete archivos de dist coincidieron por SHA-256 antes y después de reinstalar.
- `npm test` pasó 8/8. Dos pruebas de validación pura y seis con gráfico simulado cubren concurrencia, actualización, cancelación tardía, reinicialización con creación pendiente, pérdida y recuperación de acceso, ID reutilizado e inventario filtrado por símbolo.
- El acceso depende de la versión de Bitget. Cambios del global, del enlace privado al iframe, de los metadatos de fuente o de la identidad de objetos pueden dejar la integración suspendida o exigir revalidación. Un error de la API al retirar se informa como error. La página controla el renderizado. El estado sincronizado comprueba datos y puntos, sin auditar píxeles en tiempo real.
- Validación acotada a esta versión y configuración. Sin garantía sobre otros idiomas, perfiles autenticados, monitores con otra escala, sesiones prolongadas o futuros cambios del sitio. No se persisten niveles entre reinicios de Chrome.

## Continuación

**EX-4** es la siguiente entrega en el orden de Jira. Separar velas públicas, validación de huecos y cálculos puros en UTC para Last Price. **EX-3** puede avanzar en paralelo sobre A. Generalizar la propiedad por marco, contrato, fuente y regla. Probar varios niveles coincidentes, diez cambios rápidos, suspensión, desconexión y liberación de suscripciones. Ninguna de esas ampliaciones forma parte de este prototipo.

## Corrección 0.1.1 · Brave y trade-swap

Se reprodujo «Sin conexión al gráfico» en Brave 159.1.101.63 con 0.1.0. El mismo perfil temporal detectó correctamente `/futures/usdt/BTCUSDT`. El manifiesto y el detector excluían `/trade-swap/usdt/BTCUSDT`. Esta segunda página carga TT 31.1.0 y expone `tradingViewApi.activeChart()` en el iframe visible, sin el global del padre utilizado por TT 29. Su atributo src apunta a `/cdnstatic/charting_library/sameorigin.html` y el documento activo tiene una URL de trade-swap del mismo origen. Se validan ambos antes de usar la API. Se mantiene la inyección solo en el padre.

Se acreditó Last Price con `FUTURES:BTCUSDT_UMCBL`, tanto en symbol como en ticker. TT 31 muestra el texto EX-TEST sin devolver la propiedad showLabel. Se acepta que falte y se sigue rechazando un valor falso. [Captura real de Brave](evidencias/brave.png).

- 10/10 pruebas locales, typecheck y compilación correctos.
- Brave headless, perfil temporal en inglés, sin modificar Shields. La prueba real en trade-swap midió 47654.1 y 199,5 en los dos trazos, diferencia de 0 px CSS. Pasaron la actualización de un tick, navegación directa BTC → ETH → BTC, recarga y retirada conservando la referencia manual.
- Comprobación adicional en Brave con una línea a 47900.1. Mark e Index suspendieron la línea. Last recuperó una sola. En vista ampliada de 1700 × 978 se actualizó a 47900.2 conservando el ID.
- Chrome for Testing, regresión en futures. Pasó la prueba automática con diferencia de 0 px CSS a 60960.2. La matriz ampliada original corresponde a futures. No se accedió al perfil habitual del usuario.
