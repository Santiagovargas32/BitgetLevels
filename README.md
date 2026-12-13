# Bitget Levels · 0.3.0

Extensión MV3 para Chrome y Brave. Gestiona líneas horizontales sobre el gráfico original de **BTCUSDT perpetuo · Last Price** en [futures](https://www.bitget.com/futures/usdt/BTCUSDT) y [trade-swap](https://www.bitget.com/trade-swap/usdt/BTCUSDT). Las dos rutas comparten los niveles del perfil. Combina líneas manuales con nueve niveles calculados a partir de las velas públicas de Bitget en UTC. Las descargas son opcionales y empiezan desactivadas.

![Gestor de líneas conectado](docs/evidencias/ex5-gestor.png)

## Instalar o recargar

Desde la raíz del proyecto, con Node.js 24 y npm 11, ejecuta

```sh
npm ci
npm run typecheck
npm test
npm run build
```

1. Usa un perfil nuevo sin sesión de Bitget. Abre `brave://extensions` o `chrome://extensions` y activa **Modo de desarrollador**.
2. Pulsa **Cargar descomprimida** y elige la carpeta `dist/` generada en la raíz del proyecto. Si ya estaba instalada desde esa carpeta, pulsa **Recargar** en la ficha de Bitget Levels y verifica **0.3.0**. Evita quitar la extensión para actualizarla, pues perderías sus preferencias.
3. Recarga también cada pestaña abierta de Bitget. Usa una de las rutas anteriores, sin prefijo regional, con la interfaz en inglés, gráfico **TradingView** y **Last price**.
4. Abre **Bitget Levels**. Si aún existe un precio de EX-TEST válido en la sesión de esa pestaña, puedes **Conservar** la línea como manual o **Descartar** la oferta. El navegador puede vaciar la sesión al recargar la extensión. Apunta antes el precio si lo necesitas.

## Actualizar niveles

- **Actualizar ahora** consulta una vez las velas de BTCUSDT, incluso en modo manual. **Automática** permite que el navegador recupere datos pendientes y actualice después de medianoche UTC. El primer uso solicita acceso a `https://api.bitget.com/*`. Si lo rechazas, puedes seguir gestionando las manuales y volver a solicitar acceso con el botón.
- **Automáticas** despliega las nueve reglas con precio y fecha UTC. Una instalación nueva ofrece visibles PDH, PDL, MH y ML. Al actualizar desde 0.2.0 se respetan los ojos, estilos, grupos y manuales anteriores. La primera descarga conserva esa configuración. El ojo controla el dibujo, incluso cuando la descarga está apagada.
- PDH/PDL son los extremos de ayer. DO y WO son las aperturas del día y la semana. PWH/PWL abarcan la semana anterior de lunes a domingo. MH/ML y MEQ son los extremos y el punto medio del último lunes cerrado. El lunes sigue visible el rango anterior hasta el martes a las 00:00 UTC. El resumen muestra su amplitud.
- Una coincidencia como **PDH · MH** comparte rótulo y precio de eje. Puedes ocultar y editar cada regla por separado. La copia crea una manual independiente al precio de dibujo. Cuando MEQ cae entre ticks, la lista indica el valor exacto y el dibujo al tick superior.
- Comprueba **Último éxito** y las fechas. Si falla la red, solo se conservan en el gráfico los periodos todavía vigentes. Una regla caducada desaparece y no admite copia. Reintenta con **Actualizar ahora** cuando vuelva la red o termine la espera de Bitget. Apagar **Automática** cancela la programación y conserva el último lote válido y las manuales.

## Uso

- Con **Conectado**, pulsa **Añadir línea**. Indica un nombre de hasta 64 caracteres y un precio positivo con hasta un decimal, por ejemplo `47850,1`. No uses separador de miles. Elige un estilo y guarda. Puedes repetir el precio. Hay espacio para 64 manuales.
- Usa el lápiz para editar, los dos cuadrados para duplicar y la papelera para eliminar una manual. El ojo individual conserva la configuración y el precio. Los ojos de grupo y **Ocultar todas** actúan por encima de esa preferencia. Al reactivarlos siguen ocultas las líneas que hayas ocultado individualmente.
- Marca casillas y abre **Estilo**. Elige selección, grupo o todas. Solo cambian los campos que pulses o escribas, incluidas las líneas ocultas. **Restablecer estilo** elige los tres campos. **Estilo inicial** define el aspecto de nuevas manuales. El borrado múltiple pide confirmación.
- **Fuera de rango** indica que el precio queda fuera de la escala visible. **Suspendida** indica que no se ha podido confirmar la combinación de ruta, gráfico, fuente, tick y escala. Al volver a un gráfico compatible se recuperan los niveles. Con **Sin conexión**, revisa el permiso de acceso al sitio y recarga Bitget. El gestor permite editar las preferencias sin tener abierto el gráfico.
- Para desinstalar, pulsa **Ocultar todas**, espera a que se retiren los trazos, pulsa **Quitar** en la ficha de la extensión y recarga Bitget.

## Privacidad y límites

Solo se inyecta en el documento superior de `https://www.bitget.com/futures/usdt/*` y `https://www.bitget.com/trade-swap/usdt/*`. El permiso `storage` conserva la configuración y la caché en el perfil local, y `alarms` programa las actualizaciones. Con el permiso opcional de mercado, solo el worker consulta por GET el [endpoint público de velas](https://www.bitget.com/docs/catalog/classic-contract-market/classic-contract-market) con parámetros fijos, sin credenciales ni redirecciones. No se accede a cookies, cuenta, posiciones, saldos ni órdenes. No hay servidor propio, WebSocket de la extensión, código remoto ni telemetría. La página puede ver los datos visibles enviados al gráfico. Evita nombres confidenciales.

Los dibujos de Bitget se conservan. Los trazos coincidentes pueden cubrirse y los rótulos cercanos pueden solaparse con manuales o velas. El detector suspende los niveles en ETH, Mark, Index o cuando pierde acceso al marco. El navegador cerrado no ejecuta actualizaciones. Las alarmas pueden retrasarse al suspender el equipo.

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

`test:manager` usa perfiles temporales sin conexión e incluye respuestas simuladas. `test:bitget` necesita Internet, abre la web pública en inglés, crea una referencia manual, prueba el popup, contrasta nueve precios con las velas del gráfico y reinicia el navegador con el mismo perfil temporal. Guarda capturas en `.local/`. El permiso de mercado se prepara en un perfil desechable para evitar el diálogo nativo en headless. Se restaura y verifica el manifiesto original antes de la prueba. El martes, la alarma adelantada, el fallo de red y la latencia se simulan.

[Velas y cálculos de EX-4](docs/EX-4.md) · [Caché y alarmas de EX-10](docs/EX-10.md) · [Matriz de EX-5](docs/EX-5.md)

[Decisión de EX-2](docs/EX-2.md) · [Motor y matriz de EX-3](docs/EX-3.md) · [Gestor y persistencia de EX-9](docs/EX-9.md)
