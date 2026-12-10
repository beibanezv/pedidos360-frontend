# Evidencia — botón Agregar al carrito (EFT)

**Fecha:** 2026-12-10. **Entorno:** frontend local (`ng serve`, `http://localhost:4200`),
sesión Cognito **simulada** en `sessionStorage` y respuestas HTTP controladas con
Playwright. No se usaron tokens reales, credenciales ni datos de tarjeta.

## Qué se verificó

| Escenario | Resultado visible | Captura 1280×800 | Captura 390×844 |
|---|---|---|---|
| Éxito (POST 201) | "Agregado al carrito." tras la respuesta | `agregar-carrito-exito-escritorio.png` | `agregar-carrito-exito-movil.png` |
| Fallo (POST 500) | Mensaje de error + botón **Reintentar**, sin confirmación | `agregar-carrito-error-escritorio.png` | `agregar-carrito-error-movil.png` |
| Reintento (500 → 201) | Segunda petición y confirmación final | `agregar-carrito-reintento-escritorio.png` | `agregar-carrito-reintento-movil.png` |

El doble clic que envía una sola petición se cubre con la prueba unitaria
`BotonAgregar > un doble clic envía una sola petición mientras la primera está en curso`;
la ficha (dialog) se cierra solo al confirmar y queda abierta al fallar, cubierto en
`Catalogo (recomendaciones)`.

## Reproducción

```powershell
npm ci
npm test -- --watch=false --browsers=ChromeHeadless
npm run build -- --configuration production --base-href /desarrollo/
npm start -- --port 4200
python docs/evidencias/capturar-agregar-carrito.py
```

**Resultado de la corrida:** 60/60 pruebas Angular SUCCESS, 0 fallidas, 0 omitidas;
build de producción exit 0 (`$LASTEXITCODE=0`).

> Las respuestas `GET /productos` y `POST /carrito/items` son fixtures del script.
> Esto prueba la interfaz y su manejo de estados, no la disponibilidad del backend
> ni la compra real en AWS.
