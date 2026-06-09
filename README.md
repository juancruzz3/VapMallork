# VM Stock en Vercel

Esta version guarda los datos en una base Postgres conectada a Vercel mediante `/api/state`.

## Paso a paso

1. Entra a Vercel y abre tu proyecto.
2. Ve a `Storage`.
3. Confirma que tienes una base `Postgres` conectada al proyecto.
4. Si no existe, crea una base Postgres desde `Storage > Create Database > Postgres`.
5. En `Settings > Environment Variables`, verifica que Vercel haya creado variables como `POSTGRES_URL`. Normalmente Vercel las agrega solo.
6. Sube esta carpeta del proyecto a Vercel.
7. Vercel instalara `@vercel/postgres` usando `package.json`.
8. Abre la app desplegada.
9. Si arriba ves `Vercel`, ya esta conectada a la base.
10. Abre la misma URL en otro dispositivo: los cambios se sincronizan automaticamente cada pocos segundos.

## Como funciona

- `api/state.js` crea la tabla `app_state` si no existe.
- La app guarda todo el estado en esa tabla.
- Cuando haces una venta, gasto, retiro o cambio de stock, se guarda en Vercel.
- Otros dispositivos consultan cambios cada 5 segundos.

## Importante

Vercel Postgres no envia eventos realtime directos al navegador. Por eso esta version usa sincronizacion automatica cada 5 segundos. Para una app personal administrativa es suficiente y evita agregar otro servicio.

Si la app no detecta Vercel, sigue funcionando en modo local.
