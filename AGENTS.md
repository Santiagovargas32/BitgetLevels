# Bitget Levels

- Consultar antes de trabajar la épica EX-1 y la tarea activa en el tablero EX. Registrar allí resultados y estado reales. Mantener el alcance de cada iteración.
- Leer [la decisión de EX-2](docs/EX-2.md) antes de tocar dibujos. La referencia es el gráfico de futuros integrado en Bitget. Revalidar cada supuesto de versión.
- TypeScript estricto en `src/`. `detect.ts` comprueba la instancia, `level.ts` controla propiedad y concurrencia y `main.ts` observa el widget. Permisos y preferencias quedan fuera de MAIN. Tratar los eventos DOM como datos de página sin autoridad sobre almacenamiento o llamadas privilegiadas.
- Validar origen, ruta, marco, serie, fuente y tick antes de dibujar. Suspender ante dudas. Conservar IDs y referencias por instancia. Nunca borrar por precio o texto, borrar en masa ni simular atajos globales.
- Solo mercado público y perfil limpio sin sesión. No leer datos de cuenta, credenciales ni formularios de operación. Sin órdenes, código remoto ni telemetría. Única red de la extensión con permiso opcional del usuario, desde el worker, GET fijo de velas públicas https://api.bitget.com/api/v2/mix/market/candles para BTCUSDT USDT-FUTURES MARKET 1Dutc limit=15. Omitir credenciales, rechazar redirecciones y no aceptar parámetros ni peticiones de página.
- Usar Node 24, `npm ci`, `npm run typecheck`, `npm test` y `npm run build`. No editar `dist/`. Para cambios de integración, repetir `npm run test:bitget` según README y los casos afectados de la matriz. Separar simulación y evidencia real.
- Conservar cambios ajenos, hacer commits locales pequeños y no publicar sin autorización.
- Para varias líneas consultar [EX-3](docs/EX-3.md) y [EX-9](docs/EX-9.md). Mantener una sola inspección periódica por gráfico. Verificar identidad antes de mutar y al retirar. No usar el inventario del símbolo como única prueba de propiedad.
- Mantener separados los datos de mercado y las preferencias de `model.ts`. Escribir preferencias desde el worker con cambios parciales y base de edición. Las reglas tienen IDs estables y precio de solo lectura. Los datos de prueba quedan en `tests/`.
- Para cambios de popup o persistencia ejecutar también `npm run test:manager`. En integración cubrir ambas rutas y navegadores disponibles según README. Identificar simulaciones de periodos y latencia incluso sobre el gráfico real.
