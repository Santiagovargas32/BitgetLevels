# EX-9 · Gestor de líneas

Versión 0.2.0 · 13 de diciembre de 2026

![Tres líneas en el popup real de Chrome](evidencias/ex9-gestor.png)

## Uso y modelo

**Añadir línea** abre el mismo editor que el lápiz. El selector, el HEX y las muestras actualizan la vista previa local. Guardar aplica la edición. Cancelar descarta el borrador. El ajuste inicial se usa al crear manuales. Una copia recibe un ID nuevo y conserva precio y estilo. El nombre se limita a 64 unidades UTF-16 y el popup muestra el nombre completo al pasar el puntero. Los precios se validan como cadenas, con coma o punto en la entrada, hasta nueve dígitos enteros y un decimal. No se redondean al tick.

**Estilo** aplica los campos elegidos a los IDs de la selección, de un grupo o de toda la colección, incluso a los ocultos. **Restablecer estilo** selecciona los tres campos del estilo inicial. En el editor de estilo inicial recupera los valores de fábrica. El ojo individual, el ojo de grupo y el interruptor general se combinan sin reescribirse. Mostrar todas restablece los grupos e individuos que estaban visibles antes de apagar el conjunto. El borrado múltiple solo incluye manuales y requiere confirmación.

En `chrome.storage.local` la clave común a ambas rutas empieza por `USDT-FUTURES:BTCUSDT:LAST`. El modelo de `src/model.ts` separa cuatro responsabilidades.

| Datos | Ubicación y alcance |
| --- | --- |
| Preferencias | Sufijo `:preferences`, versión 1 y revisión. Estilo inicial, manuales con UUID, nombre y precio introducido, reglas con ID fijo y estilos. |
| Visibilidad | `enabled`, `groups` y lista `hidden` en la misma escritura de preferencias. Mantener el ID oculto no congela su precio. |
| Mercado | Sufijo `:values`, versión 1 y revisión independiente, periodo y precio de dibujo por regla. Las pruebas inyectan esta clave. Esta versión no descarga ni produce datos de mercado. |
| Gráfico | Instancia, marco, figura, ID nativo, operaciones pendientes y diagnóstico por ID en memoria. Cada pestaña reconstruye sus referencias. |

El popup lee el modelo y manda cambios al worker. Solo se aceptan mensajes de la URL del popup de la propia extensión. El worker serializa escrituras, relee la última versión y compara los campos editados con la base del editor. Conserva ediciones independientes y rechaza conflictos sobre el mismo campo. Cancelar permite revisar el estado actual. Una eliminación concurrente no se revierte al guardar un borrador antiguo. Los observadores de almacenamiento actualizan las demás pestañas. Las preferencias incompatibles suspenden los dibujos y requieren confirmación para restablecerlas.

Si existe una EX-TEST válida para la pestaña en `storage.session`, el popup permite conservarla o descartarla. Tras resolver la oferta se retira la clave temporal. La migración depende de que el navegador conserve la sesión. No se importan precios en silencio.

## Evidencia

Seguir los comandos del [README](../README.md). [EX-3](EX-3.md) detalla navegadores, geometría, API y controles negativos. Las cifras de las pruebas sirven para comprobar el dibujo.

| Prueba | Resultado observado |
| --- | --- |
| Popup real con Bitget, ambas rutas en Chrome for Testing y Brave | Tres manuales, dos al mismo precio. Duplicar, editar nombre y precio, aplicar 4 px a todas y HEX a dos seleccionadas. Lectura de puntos, texto y estilos correcta. El dibujo manual de Bitget conservó ID, propiedades y precio. |
| Entrada, cancelación y nombres | Coma aceptada. El valor 0.01 bloqueó el guardado. Cancelar conservó el dibujo. Una etiqueta de 64 caracteres se leyó completa en el gráfico. |
| Visibilidad y persistencia | Ocultar una, apagar y encender todas mantuvo la primera oculta. La recarga y el cierre y reapertura del navegador con el mismo perfil conservaron las preferencias. El borrado confirmado dejó únicamente la referencia de Bitget. |
| MH simulada sobre ambos gráficos reales | La prueba insertó un valor para 2026-12-07, eligió violeta y ocultó MH. Reemplazó la caché por el periodo 2026-12-14 con otro precio. Al reactivar, una sola MH tenía el nuevo precio, color #ad86ff y grosor 4. Las manuales y la referencia siguieron intactas. Al retirar la caché desapareció MH. |
| `npm run test:manager` sin conexión, Chrome y Brave | Oferta EX-TEST sembrada en sesión, importación única, estilo inicial, edición concurrente desde dos páginas de la extensión, ojos de grupo, estilos sobre ocultas, precio automático de solo lectura y copia manual independiente. Preferencias incompatibles conservadas al cancelar y recuperadas al confirmar. Cero solicitudes HTTP(S) observadas por Playwright. |
| Pruebas puras | Se rechazaron IDs duplicados, estilos inválidos, fechas inexistentes, nombres fuera del límite y escrituras conflictivas. Se conservó la configuración al cambiar el periodo de prueba. |

PDH, PDL, MH, ML, MEQ, DO, WO, PWH y PWL se muestran sin precios hasta recibir datos. La selección de periodos válidos y la actualización de la caché corresponden a EX-4 y EX-10. No hay botón de actualización de mercado ni reloj de cierre UTC en esta entrega.
