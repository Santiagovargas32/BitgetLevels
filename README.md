# Bitget Levels · 0.2.0

Extensión MV3 para Chrome y Brave. Gestiona líneas horizontales sobre el gráfico original de **BTCUSDT perpetuo · Last Price** en [futures](https://www.bitget.com/futures/usdt/BTCUSDT) y [trade-swap](https://www.bitget.com/trade-swap/usdt/BTCUSDT). Las dos rutas comparten los niveles del perfil. Las reglas automáticas admiten configuración de estilo y visibilidad. El suministro de precios está pendiente de EX-4, EX-10 y EX-5.

![Gestor de líneas conectado](docs/evidencias/ex9-gestor.png)

## Instalar o recargar

Desde la raíz del proyecto, con Node.js 24 y npm 11, ejecuta

```sh
npm ci
npm run typecheck
npm test
npm run build
```

1. Usa un perfil nuevo sin sesión de Bitget. Abre `brave://extensions` o `chrome://extensions` y activa **Modo de desarrollador**.
2. Pulsa **Cargar descomprimida** y elige la carpeta `dist/` generada en la raíz del proyecto. Si ya estaba instalada desde esa carpeta, pulsa **Recargar** en la ficha de Bitget Levels y verifica **0.2.0**. Evita quitar la extensión para actualizarla, pues perderías sus preferencias.
3. Recarga también cada pestaña abierta de Bitget. Usa una de las rutas anteriores, sin prefijo regional, con la interfaz en inglés, gráfico **TradingView** y **Last price**.
4. Abre **Bitget Levels**. Si aún existe un precio de EX-TEST válido en la sesión de esa pestaña, puedes **Conservar** la línea como manual o **Descartar** la oferta. El navegador puede vaciar la sesión al recargar la extensión. Apunta antes el precio si lo necesitas.

## Uso

- Con **Conectado**, pulsa **Añadir línea**. Indica un nombre de hasta 64 caracteres y un precio positivo con hasta un decimal, por ejemplo `47850,1`. No uses separador de miles. Elige un estilo y guarda. Puedes repetir el precio. Hay espacio para 64 manuales.
- Usa el lápiz para editar, los dos cuadrados para duplicar y la papelera para eliminar una manual. El ojo individual conserva la configuración y el precio. Los ojos de grupo y **Ocultar todas** actúan por encima de esa preferencia. Al reactivarlos siguen ocultas las líneas que hayas ocultado individualmente.
- Marca casillas y abre **Estilo**. Elige selección, grupo o todas. Solo cambian los campos que pulses o escribas, incluidas las líneas ocultas. **Restablecer estilo** elige los tres campos. **Estilo inicial** define el aspecto de nuevas manuales. El borrado múltiple pide confirmación.
- Despliega **Automáticas** para preparar las nueve reglas. **Sin datos** indica que no hay un valor para dibujar. El precio de una regla es de solo lectura. La copia como manual necesita un valor disponible.
- **Fuera de rango** indica que el precio queda fuera de la escala visible. **Suspendida** indica que no se ha podido confirmar la combinación de ruta, gráfico, fuente, tick y escala. Al volver a un gráfico compatible se recuperan los niveles. Con **Sin conexión**, revisa el permiso de acceso al sitio y recarga Bitget. El gestor permite editar las preferencias sin tener abierto el gráfico.
- Para desinstalar, pulsa **Ocultar todas**, espera a que se retiren los trazos, pulsa **Quitar** en la ficha de la extensión y recarga Bitget.

## Privacidad y límites

Solo se inyecta en el documento superior de `https://www.bitget.com/futures/usdt/*` y `https://www.bitget.com/trade-swap/usdt/*`. El único permiso es `storage`. Las preferencias se guardan en `chrome.storage.local` y se comparten entre pestañas del mismo perfil. La página puede ver los datos visibles enviados al gráfico. Evita nombres confidenciales. No hay solicitudes de red de la extensión, cuenta, claves, telemetría, órdenes, alarmas ni servidor.

Los dibujos de Bitget se conservan. TradingView puede superponer etiquetas al coincidir los precios. El detector suspende los niveles en ETH, Mark, Index o cuando pierde acceso al marco. Los detalles de cada versión pueden cambiar.

## Validación reproducible

`npm test` funciona sin navegador ni red. Para los ensayos de navegador instala Chrome for Testing en el proyecto y usa Brave si está disponible.

```sh
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.local/browsers"
./node_modules/.bin/playwright install chromium --no-shell
npm run test:manager
BRAVE_PATH=/usr/bin/brave-browser npm run test:manager
npm run test:bitget
npm run test:bitget -- --trade-swap
BRAVE_PATH=/usr/bin/brave-browser npm run test:bitget
BRAVE_PATH=/usr/bin/brave-browser npm run test:bitget -- --trade-swap
```

`test:manager` usa un perfil temporal sin conexión. `test:bitget` necesita Internet, abre la web pública en inglés, crea una referencia manual, prueba el popup y reinicia el navegador con el mismo perfil temporal. Guarda capturas de gráfico y popup en `.local/`. La simulación de MH y los retardos de API pertenecen solo a las pruebas.

[Decisión de EX-2](docs/EX-2.md) · [Motor y matriz de EX-3](docs/EX-3.md) · [Gestor y persistencia de EX-9](docs/EX-9.md)
