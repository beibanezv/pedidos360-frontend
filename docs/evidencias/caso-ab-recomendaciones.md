# Caso reproducible A/B — recomendaciones (EFT)

**Preparado:** 2026-12-10 · **Para probar en:** entorno C1, con sesión real.
La rama `feature/matias-eft-agregar-carrito` **no cambia** el algoritmo ni el refresco
de recomendaciones: conserva lo verificado en `4ba2149` (refresco acotado tras abrir
una ficha). Este documento es el guion para repetir la corrección ante el profesor.

## Precondiciones

- Usuario de ensayo **sin historial** (Cognito y, en otro pase, Entra Admin/Cliente).
- Dos categorías con al menos tres artículos **con stock** cada una:
  - A = `vinilo`: A1, A2, A3.
  - B = `tornamesa`: B1, B2, B3.
- URL pública: `https://vnvm0n7p9a.execute-api.us-east-1.amazonaws.com/desarrollo/`
- API: `https://c402mdrbjb.execute-api.us-east-1.amazonaws.com/desarrollo`
- `KAFKA_ENABLED=true` en analytics; consumidores `p360-recomendaciones-v1` activos.

## Secuencia y resultado esperado

| Paso | Acción | Resultado esperado |
|---|---|---|
| 1 | Ingresar con el usuario sin historial y abrir `/catalogo` | Lista "Recomendados para ti" vacía o acorde al historial previo; sin error. |
| 2 | Abrir la ficha de **A1** (sin pulsar **Actualizar**) | Aparecen A2/A3 de la categoría A. Se excluye A1 por ya visto. |
| 3 | Abrir la ficha de **B1** | Aparecen B2/B3 de la categoría B; pueden seguir apareciendo artículos de A por historial reciente. |
| 4 | Volver a abrir otra ficha de la misma categoría B | Caso legítimo de **lista estable**: el resultado puede no cambiar. No es un fallo. |
| 5 | Elegir una categoría sin candidatos con stock | Mensaje de "sin coincidencias", distinto del mensaje de error. |
| 6 | Forzar error del servicio de recomendaciones (503) | Mensaje de error y botón **Actualizar** sigue accionable. |
| 7 | Repetir 2–4 con sesión Entra y luego Cognito | Ninguna cuenta hereda el historial de la otra. Abrir una ficha anónima no rompe el catálogo público. |

**Espera máxima:** el refresco posterior a la ficha hace hasta 4 consultas en
`450 / 1800 / 3150 / 4500 ms` con `timeout` de 3,5 s por consulta. En condiciones
normales la lista cambia antes de ~5 s; si una consulta agota el timeout, el caso
puede extenderse hasta ~8 s. No se marca fallo antes de ese límite.

## Correlación para la defensa

Para cada ficha abierta, anotar:

1. `usuarioId` (oid/sub) y `eventoId` del evento `DETALLE_PRODUCTO` en Angular → Gateway →
   `ms-productos` → outbox → tópico `p360.interacciones.v1`.
2. Grupo `p360-recomendaciones-v1`: offsets y lag en las tres particiones; el lag debe bajar
   después de la navegación.
3. `p360.analytics.historial` en DynamoDB (un registro por `eventoId`) y la proyección en
   PostgreSQL detrás de `GET /recomendaciones`.
4. Comparar la respuesta directa de `GET /recomendaciones` con lo que aparece en pantalla;
   si el backend responde distinto, el problema está en el refresco del frontend, no en Kafka.

## Evidencia a capturar en el lab

- A1 → sugerencias A y B1 → sugerencias B, con sesión auténtica, a 1280×800 y 390×844.
- Tiempo transcurrido hasta que cambia la lista.
- Kafka UI con grupos/offsets/lag y el registro en DynamoDB.
- Capturas ya existentes del 7-12: `eft-recomendaciones-escritorio.png`,
  `eft-recomendaciones-movil.png` (se repiten si el build cambia).

> **Límite:** este caso está preparado, no ejecutado en AWS desde esta rama. La ejecución
> en C1 y las capturas las hace Benjamín cuando el conjunto esté desplegado.
