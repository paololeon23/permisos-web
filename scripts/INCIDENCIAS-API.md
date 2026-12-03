# API Incidencias (ACUMULADOS + SEGUIMIENTO + HISTORIAL)

## Qué hace
- **ACUMULADOS**: igual que antes (app de campo escribe actas).
- **SEGUIMIENTO**: estado RR.HH. actual por `Código` (panel web).
- **HISTORIAL**: cada guardado del modal queda enlazado al mismo `Código`.

## Cómo actualizar el Apps Script
1. Abre el Excel **INCIDENCIAS** → Extensiones → Apps Script.
2. Reemplaza el contenido por `scripts/incidencias-api.gs`.
3. Ejecuta una vez la función `crearHojasRrhh` (autoriza permisos).
4. **Implementar** → Nueva implementación (o nueva versión) de la web app.
5. Deja acceso: Ejecutar como *tú* / Quién tiene acceso: *Cualquier persona*.
6. Si la URL del `/exec` cambia, actualízala en `js/campo.js` (`API`).

## Endpoints
- `GET` → lista **solo ACUMULADOS** (array; app campo no se rompe).
- `GET ?panel=1` (o `?rrhh=1`) → **junta todo** para el panel:
  - `data` / `records`: cada acta + `estadoRrhh`, `accionRrhh`, `fechaAtencion`, `observacionRrhh`, `historial[]`
  - `cases` + `historial` (mapas por Código)
- `POST { action:"seguimiento", ... }` → SEGUIMIENTO + HISTORIAL.
- `POST` acta / delete → igual para la app móvil.

## Flujo de estados (3 solo; no se regresa)
`Pendiente → En revisión → Cerrada`

- **Pendiente**: automático al crear. **No se elige** en el modal.
- En el select solo aparecen **En revisión** y **Cerrada**.
- **En revisión**: exige observación; no vuelve a Pendiente.
- **Cerrada**: fin (acción = «Cierre del caso» + observación + fecha). Solo lectura.
