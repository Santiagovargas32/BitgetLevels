# EX-5 · Gestor de Bitget Levels 0.3.0

El [README](../README.md) explica instalación, actualización sin desinstalar, permisos, uso y retirada. Las secciones Manuales y Automáticas comparten el editor de EX-9. El botón de mercado, la programación y los ojos tienen funciones separadas. La llegada de datos conserva el borrador y la selección. Los precios de las reglas son de solo lectura y solo se copian si siguen vigentes. La copia recibe un ID manual y conserva su precio y estilo aunque cambie la regla.

[Resumen del popup](evidencias/ex5-gestor.png) · [Reglas y fechas de origen](evidencias/ex5-reglas.png) · [Gráfico diario real](evidencias/ex5-diario.png) · [Martes simulado](evidencias/ex5-martes.png)

Para dos o más automáticas al mismo tick, la primera visible lleva los nombres y el precio del eje. Cada una conserva su figura y estilo. Al ocultar la primera, otra recupera la etiqueta. Se separó el texto del trazo tras observar que una segunda línea cruzaba el rótulo. El último trazo puede cubrir los anteriores. El agrupamiento no altera manuales ni figuras del usuario. La compatibilidad depende de la API de Bitget y del idioma del sitio.

## Matriz del 13/12/2026

Fedora 44 KDE, Node 24.22.3, npm 11.19.1, Chrome for Testing 160.0.8195.19 y Brave 159.1.101.63 con Chromium 159.0.8154.59. Perfiles desechables en inglés, sin cuenta, headless, 1700 × 1050 y DPR 1. Se ensayó la extensión compilada y se verificó el manifiesto original después de preparar el permiso de mercado.

| Navegador | Ruta y versión de TradingView | Reglas frente a OHLC diario Last Price | Referencia manual y diferencia | GET de velas |
|---|---|---|---|---:|
| Chrome | futures · 29.4.0 | 9/9 | 60960.2 · 0 px | 5 |
| Chrome | trade-swap · 31.1.0 | 9/9 | 47654.1 · 0 px | 5 |
| Brave | futures · 29.4.0 | 9/9 | 60960.2 · 0 px | 5 |
| Brave | trade-swap · 31.1.0 | 9/9 | 47654.1 · 0 px | 5 |

- Se exportaron las velas 1D del gráfico en la prueba. Las fechas y precios coincidieron con [los resultados de EX-4](EX-4.md), incluido el máximo semanal 61486.1. La hora local del eje puede ser distinta. La diferencia en píxeles compara los centros de los trazos de referencia a igual precio. Los nueve valores se contrastaron numéricamente.
- Cada recorrido creó una referencia de Bitget y tres manuales de la extensión. Se comprobaron precios, nombres, estilos individuales y en lote, copia, edición de un tick, visibilidad y retirada selectiva. Se preservaron ID y propiedades de la referencia ajena. Diez pulsaciones rápidas produjeron una descarga y tres actualizaciones sucesivas otras tres. Los IDs se mantuvieron sin duplicados. Se guardó un cambio durante la descarga y se mantuvo abierto un segundo borrador al llegar el lote.
- Con el popup cerrado se adelantó la alarma tras quitar un valor de caché. La quinta descarga real completó el lote. Se comprobó un fallo simulado con caché vigente. Se ocultaron MH y PDL antes de recargar y reiniciar el navegador con el mismo perfil. El martes simulado se reactivó MH con el precio nuevo y su color violeta. PDL siguió oculta. La pareja PDH y MH tenía dos figuras y una etiqueta. Las pruebas unitarias verifican también PDL y ML.
- Pasaron 1m, 3m, 15m, 1H, 4H y 1D, zoom X/Y, autoescala, arrastre, log, fuera de rango, tamaño, ampliación y pantalla completa. Last Price → Mark → Index → Last Price, cambio de marco y BTC → ETH → BTC retiraron y restauraron la colección sin duplicarla. Se usó el selector del sitio en futures y navegación directa en trade-swap. No se añadieron descargas por estas operaciones.
- El recuento de las cuatro ejecuciones completas fue de 20 GET reales, sin reintentos de red. Dos recorridos previos de diagnóstico de Chrome sumaron 10 antes de corregir el foco del popup y el reloj simulado. Un arranque de Brave sin conexión al gráfico hizo cero y se repitió llevando la pestaña al frente. Sumando las tres consultas externas de EX-4 se obtuvieron 33 respuestas públicas de velas. La primera tentativa aislada falló en DNS antes de conectar. Se excluyen tráfico propio de la web y dobles de prueba.

## Evidencia local y simulaciones

- Pasaron `npm ci`, `npm run typecheck`, `npm test` (31/31), `npm run build`, `npm run test:manager` en los dos navegadores y las cuatro ejecuciones de `npm run test:bitget`. Los siete SHA-256 de dist coincidieron después de reinstalar. Se mantuvieron los 18 casos anteriores, adaptando reloj, caché v2 y ojos iniciales.
- Para comprobar la actualización se compiló por separado v0.2.0 y se sustituyó en la misma ruta de un perfil temporal de Chrome. Se conservó íntegra una configuración con una manual y MH oculta. En la recarga de la extensión descomprimida en modo de desarrollador, sin preferencias guardadas, se conservaron los nueve ojos iniciales de 0.2.0. Si se carga por línea de órdenes entre arranques sin recibir un evento de actualización ni tener preferencias guardadas, se usan los cuatro ojos de instalación nueva.
- En headless el diálogo nativo de permiso quedó pendiente. Para la prueba con red, `tests/permission.mjs` prepara el permiso en una copia temporal antes de restaurar el manifiesto con host opcional. Se comprobaron la ausencia y retirada real del permiso. La respuesta negativa del diálogo se simuló. No se probó la interacción visual con ese diálogo ni un perfil personal.
- Son simulados el reloj del martes y su lote de precios, los retardos de red y de operaciones nativas, el error de conexión, 429 y la suspensión. La alarma de Chrome fue real con fecha adelantada. [EX-10](EX-10.md) detalla caducidad, caché y reintentos. Un ensayo de suspensión reveló retiradas repetidas entre varias líneas caducadas. La generación de cada figura cambia ahora solo cuando cambia su activación o instancia.
