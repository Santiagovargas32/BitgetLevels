# Bitget Levels

Extensión local de Chrome MV3 para probar una línea horizontal **EX-TEST** sobre el
[gráfico original de BTCUSDT](https://www.bitget.com/futures/usdt/BTCUSDT).
Esta primera versión permite crear, actualizar y retirar una línea de precio sin modificar los dibujos manuales.

## Preparar y cargar

Fedora, Node.js 24 y npm 11. Desde la raíz del proyecto ejecuta

```sh
npm ci
npm run typecheck
npm test
npm run build
```

1. Usa un perfil nuevo de Chrome sin iniciar sesión en Bitget. Abre `chrome://extensions` y activa **Modo de desarrollador**.
2. Pulsa **Cargar descomprimida** y elige la carpeta `dist/` generada en la raíz del proyecto.
3. Abre la URL anterior sin prefijo regional, con la interfaz en inglés, gráfico **TradingView** y **Last price**. Recarga si la pestaña ya existía.
4. Abre **Bitget Levels** desde Extensiones. Espera a que aparezcan BTCUSDT, intervalo, API nativa y tick 0.1. El intervalo se expresa en minutos o con sufijo, por ejemplo 60 equivale a 1h.
5. Introduce un precio dentro de la escala visible, positivo y con un decimal como máximo. Admite coma o punto decimal, sin separadores de miles. Pulsa **Crear línea**. Debes ver EX-TEST en rosa y el estado **Sincronizada**.
6. Cambia el precio y pulsa **Actualizar**. **Eliminar** retira únicamente la línea de la extensión. Para comparar, crea antes una *Horizontal Line* manual y fija el mismo valor con doble clic → *Coordinates*.

Si indica **Fuera de rango**, acerca la escala al precio o actualízalo. Si indica **Suspendida**, comprueba contrato, fuente, marco y método. Al volver a BTCUSDT se recupera el precio en esa pestaña. Para actualizar la extensión, elimina EX-TEST, recompila, pulsa **Recargar** en la ficha de la extensión y recarga Bitget. Para desinstalarla, elimina EX-TEST y pulsa **Quitar** en Chrome.

## Límites y privacidad

Solo se ejecuta en `https://www.bitget.com/futures/usdt/*`. El permiso `storage` permite recordar un precio por pestaña en `chrome.storage.session` durante las recargas. Se descarta al cerrar la pestaña o terminar la sesión del navegador. La página puede ver el precio dibujado. No requiere cuenta, claves, servidor, API de mercado, acceso a cookies ni suscripciones. No actúa sobre órdenes. Indicadores, alertas, sesiones de mercado e históricos quedan fuera de EX-2.

## Prueba real opcional

Con acceso a Internet, desde la raíz y tras `npm ci`, ejecuta

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.local/browsers"
./node_modules/.bin/playwright install chromium --no-shell
npm run test:bitget
```

Se abre Chrome for Testing en modo headless con perfil temporal y la extensión cargada. La prueba usa el menú de dibujo, el diálogo de coordenadas del iframe y el popup real. Verifica píxeles, actualización, cambio de contrato, recarga y retirada. Los selectores dependen de la versión inglesa de Bitget. El resto de la matriz y las capturas están en [docs/EX-2.md](docs/EX-2.md). `npm test` funciona sin navegador ni red.
