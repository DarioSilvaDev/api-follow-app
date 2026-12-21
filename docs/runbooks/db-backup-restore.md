# Runbook: backup y restore de PostgreSQL (Neon) — HCDV

| Campo | Valor |
|---|---|
| Ámbito | Base PostgreSQL de HCDV en Neon (staging; aplica con matices a producción) |
| Owner | DB-TL (ejecuta) / BE-TL (revisa el impacto en la app) |
| Origen | `docs/plans/08-mvp-pilot-hardening-plan.md` P0-07 (ítem 5) y gate G2 |
| Última actualización | 2026-12-21 |
| Estado | Procedimiento documentado. **Restore real: pendiente de ejecución y firma.** |

> **Objetivo:** poder recuperar la base ante un borrado, una migración destructiva
> o una corrupción, y **demostrar** que el mecanismo funciona.
> Un backup no verificado es una hipótesis, no un backup.

> **Reglas de oro**
> 1. El restore **siempre** va a una branch/base nueva. Nunca se restaura sobre
>    `main` ni sobre la branch que atiende staging/producción.
> 2. No se borra ninguna branch durante un incidente. La branch original se
>    conserva hasta el cierre y la firma del post-mortem.
> 3. No se corre `prisma migrate deploy`, `db push`, seed ni reset sobre la
>    branch restaurada sin revisión explícita de DB-TL.
> 4. Las credenciales (`DATABASE_URL`, `NEON_API_KEY`) nunca se escriben en este
>    documento ni se imprimen en consola.

---

## 1. Modelo de recuperación (dos capas)

Neon ofrece **instant restore / branching**: la storage conserva el historial de
cambios y permite crear una branch con los datos tal como estaban en un
timestamp pasado. Es la vía rápida para un incidente reciente (dentro de la
*history window*). No reemplaza a un backup lógico:

| Capa | Cubre | No cubre |
|---|---|---|
| Neon PITR / branching | Borrado accidental, migración destructiva, corrupción reciente | Pérdida del proyecto/cuenta, error fuera de la ventana de historial, objetos externos (R2) |
| `pg_dump` lógico (offsite) | Pérdida del proyecto/cuenta, copia independiente | Cambios posteriores al dump (RPO = frecuencia del dump) |

Regla práctica: **PITR para incidentes dentro de la ventana; dump lógico para
desastres de cuenta/proyecto y para auditoría**.

### Objetos que NO están en la base

- Archivos subidos a Cloudflare R2 (fotos, evidencias, PDFs): el restore de la
  DB recupera las *keys*, no los objetos. Si el incidente también afectó el
  storage, el restore es incompleto: verificar R2 por separado.
- Secretos (`JWT_SECRET`, claves de mail, etc.): viven en el entorno del
  servicio, no en la DB.

---

## 2. Prerrequisitos

1. Acceso a la consola de Neon del proyecto (rol con permiso de crear branches).
2. Para automatizar: Neon CLI (`neon`) o `NEON_API_KEY` en el entorno. Nunca
   commitear la key.
3. `psql` / `pg_dump` / `pg_restore` de la **misma major o superior** a la del
   servidor (ver `SELECT version();` en la consola de Neon). En Windows se puede
   usar el cliente de PostgreSQL instalado o la imagen oficial en Docker.
4. Connection string **directa** (sin pooler) para dump/restore. La URL de
   runtime de la app usa el endpoint `-pooler`; para `pg_dump`/`pg_restore` hay
   que quitar el sufijo `-pooler` del host o copiar la cadena directa desde
   *Connect* en la consola de Neon.
5. `DATABASE_URL` de la branch a validar, disponible como variable de entorno
   del proceso (no en el historial de shell ni en archivos versionados).

---

## 3. Verificación de PITR/branching (read-only)

Esta verificación **no restaura nada**: sólo confirma que el historial está
activo y cuánto alcanza.

### 3.1 Ventana de historial

Consola: **Project → Settings → Postgres → History window**. Registrar:

- valor actual de la ventana (horas o días),
- plan del proyecto,
- fecha/hora UTC de la verificación,
- quién la hizo.

Límites vigentes (Neon, al 2026-12):

| Plan | Default | Máximo |
|---|---|---|
| Free | 6 horas | 6 horas (tope 1 GB de historial) |
| Launch | 1 día | 7 días |
| Scale | 1 día | 30 días |

Cambiar la ventana afecta a **todas** las branches del proyecto y aumenta el
consumo de historial. Sólo se cambia si el RPO acordado lo exige.

Vía API (read-only, alternativa a la consola):

```bash
curl -s "https://console.neon.tech/api/v2/projects/<PROJECT_ID>" \
  -H "Authorization: Bearer $NEON_API_KEY" | jq '.project.history_retention_seconds'
```

### 3.2 Branching disponible

```bash
neon projects list          # confirmar proyecto
neon branches list          # identificar main/default y sus IDs
```

No crear branches en esta etapa: es sólo lectura.

### 3.3 Time Travel (lectura en un punto del pasado)

Permite confirmar que el timestamp elegido cae dentro de la ventana **antes** de
crear la branch de restore:

```bash
# Connection string temporal a main en el timestamp (RFC3339, UTC).
neon connection-string main@2026-12-20T12:00:00Z
```

Con esa URL se puede correr una consulta de lectura (`SELECT count(*) ...`) en la
consola SQL con *Query at timestamp*. La branch temporal que crea Time Travel se
elimina sola: no altera `main`.

**Registrar el timestamp objetivo en UTC** y quién lo eligió. Si el timestamp no
está en la ventana, Neon rechaza la operación: en ese caso PITR no sirve y hay
que evaluar el último dump lógico disponible.

---

## 4. Procedimiento de restore

### Camino A (preferido): PITR a una branch nueva

1. **Declarar el incidente** y congelar el timestamp objetivo (UTC, RFC3339).
   Anotar el último cambio conocido bueno y el primero malo.
2. **Verificar la ventana** con Time Travel (§3.3).
3. **Crear la branch desde el pasado**, sin tocar `main`:
   - Consola: **Branches → New branch → Parent: main → Past data →
     timestamp → Create**.
   - CLI (los flags pueden variar por versión: `neon branches create --help`):
     ```bash
     neon branches create --name restore-YYYYMMDD-HHMM --parent 2026-12-20T12:00:00Z
     ```
   - API: `POST /projects/{project_id}/branches` con
     `{ "branch": { "name": "restore-...", "parent_id": "<main_id>", "parent_timestamp": "<RFC3339>" } }`.
4. **Obtener la connection string directa de la branch nueva**:
   ```bash
   neon connection-string restore-YYYYMMDD-HHMM
   ```
   Para `psql`/`pg_dump` usar la directa (sin `-pooler`).
5. **No apuntar la app todavía.** Primero validar (§5).

### Camino B: restore lógico desde un dump

Sólo si no hay PITR disponible o si se está recuperando de una pérdida de
proyecto/cuenta.

1. Crear una branch nueva (puede ser desde `main` actual o una branch vacía).
2. Obtener la URL directa de la branch nueva.
3. Crear una base destino **dentro de la branch nueva** (nunca en `main`).
   Conectarse a la base que trae la branch (por defecto `neondb`) y crearla:
   ```bash
   psql "<URL_DIRECTA_BRANCH_NUEVA>" -c 'CREATE DATABASE hcdv_restore;'
   ```
4. Restaurar el dump (formato custom) en `hcdv_restore`. `RESTORE_DATABASE_URL`
   es la URL directa de la branch nueva apuntando a esa base (mismo host/usuario,
   path `/hcdv_restore`):
   ```bash
   pg_restore -v --no-owner --no-privileges \
     -d "$RESTORE_DATABASE_URL" backup-YYYYMMDD.dump
   ```
   Errores esperables y aceptables en un restore parcial: `already exists` de
   extensiones o de `_prisma_migrations`. Cualquier error de datos/constraint se
   investiga antes de seguir.
5. Validar (§5) apuntando `DATABASE_URL` a `hcdv_restore`.

### Camino C (sólo investigación): branch de sólo esquema

Para reproducir un problema sin datos reales: **New branch → Schema only**.
No sirve como restore de datos; no confundir con recuperación.

---

## 5. Validación post-restore

Ejecutar todo contra la **branch restaurada** (URL directa), nunca contra
`main`. No **aplicar** migraciones en esta etapa: `prisma migrate status` es
read-only y es lo único que se corre.

### 5.1 Migraciones

```powershell
$env:DATABASE_URL = "<URL_RESTAURADA>"
npx prisma migrate status
```

El entorno del proceso tiene prioridad sobre `.env` (Prisma/dotenv no
sobreescriben una variable ya definida), así que el comando apunta a la branch
restaurada sin editar archivos.

Interpretación:

- `Database schema is up to date`: OK.
- Migraciones pendientes: **esperable** si el timestamp de restore es anterior
  a un deploy. **No aplicar** automáticamente: comparar con el deploy esperado
  y decidir con DB-TL/BE-TL.
- `failed` migrations:

```sql
SELECT migration_name, started_at, finished_at, rolled_back_at, logs
FROM _prisma_migrations
WHERE finished_at IS NULL AND rolled_back_at IS NULL;
```

Debe devolver 0 filas. Si hay una migración fallida, se documenta y se decide
antes de promover.

### 5.2 Extensiones requeridas

```sql
SELECT extname FROM pg_extension
WHERE extname IN ('pgcrypto', 'pg_trgm')
ORDER BY 1;
```

Deben aparecer `pgcrypto` y `pg_trgm` (2 filas). Se usan en migraciones reales
(hash de tokens de reset y búsqueda por trigram).

### 5.3 Conteos clave

Comparar contra el **mismo timestamp** consultado por Time Travel sobre `main`
(no contra "hoy": la diferencia esperada es exactamente lo posterior al
timestamp). Los conteos deben coincidir exactamente; cualquier diferencia se
justifica por escrito.

```sql
SELECT 'users' AS tabla, count(*) FROM users
UNION ALL SELECT 'workshops', count(*) FROM workshops
UNION ALL SELECT 'dealerships', count(*) FROM dealerships
UNION ALL SELECT 'vehicles', count(*) FROM vehicles
UNION ALL SELECT 'vehicle_ownerships', count(*) FROM vehicle_ownerships
UNION ALL SELECT 'care_episodes', count(*) FROM care_episodes
UNION ALL SELECT 'appointments', count(*) FROM appointments
UNION ALL SELECT 'work_orders', count(*) FROM work_orders
UNION ALL SELECT 'estimates', count(*) FROM estimates
UNION ALL SELECT 'service_records', count(*) FROM service_records
UNION ALL SELECT 'vehicle_mileages', count(*) FROM vehicle_mileages
UNION ALL SELECT 'prisma_migrations', count(*) FROM _prisma_migrations
ORDER BY 1;
```

Sanity extra (invariantes de negocio):

```sql
-- Un solo ownership activo primario por vehículo (no debe haber duplicados).
SELECT vehicle_id, count(*) FROM vehicle_ownerships
WHERE ends_at IS NULL AND type <> 'co_owner'
GROUP BY vehicle_id HAVING count(*) > 1;

-- Un solo QR pendiente por vehículo.
SELECT vehicle_id, count(*) FROM vehicle_transfer_qrs
WHERE status = 'pending'
GROUP BY vehicle_id HAVING count(*) > 1;
```

Ambas consultas deben devolver 0 filas.

### 5.4 Índices parciales

```sql
SELECT indexname FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
    'vehicle_ownerships_one_active_primary',
    'vehicle_transfer_qrs_one_active_per_vehicle'
  )
ORDER BY 1;
```

Deben aparecer los dos (2 filas).

### 5.5 Smoke de lectura de la app

Levantar la app con `DATABASE_URL` apuntando a la branch restaurada y un
`PORT` alternativo, y consultar sólo:

```powershell
$env:DATABASE_URL = "<URL_RESTAURADA>"
$env:PORT = "3099"
npm run start
# en otra terminal:
Invoke-WebRequest "http://127.0.0.1:3099/api/health" -UseBasicParsing
Invoke-WebRequest "http://127.0.0.1:3099/api/health/live" -UseBasicParsing
```

Esperado: `/api/health` → 200 con `"database":{"status":"up"}`; `/api/health/live`
→ 200.

Advertencia: al arrancar, `SuperadminBootstrapService` puede escribir si no
encuentra un superadmin (en una branch restaurada de staging ya existe y sólo
lee). No hacer login ni mutaciones en esta etapa: el login puede actualizar
contadores/intentos. Los sweepers in-process escriben por intervalo: el de QR
vencidos corre cada 5 minutos. Apagar la app apenas termine la verificación.

El smoke funcional completo (login → historial) se corre **después** de
promover, sobre staging, o en una branch descartable aceptando que queda sucia.

### 5.6 Contrato del healthcheck

- `GET /api/health` (readiness): consulta `SELECT 1` con timeout de 2 s.
  Devuelve **503** si la DB no responde; el mail no configurado es
  `degraded` con **200** (capacidad, no dependencia del request).
- `GET /api/health/live` (liveness): 200 mientras el proceso atienda HTTP, sin
  consultar dependencias.

Si la plataforma (Render) usa `/api/health` como healthcheck de reinicio,
evaluar apuntarla a `/api/health/live`: una caída de DB no se arregla
reiniciando el proceso.

---

## 6. Promoción y rollback

1. Con la validación firmada, actualizar `DATABASE_URL` del servicio de
   staging (entorno de la plataforma) a la URL **de runtime** (pooled) de la
   branch restaurada. En `.env.staging` sólo si ese archivo es la fuente local.
2. Reiniciar/redeployar el servicio.
3. Verificar `GET /api/health` y un smoke de lectura real.
4. **Rollback:** volver `DATABASE_URL` a la branch anterior y reiniciar. La
   branch anterior no se borra hasta el cierre, así que el rollback es
   inmediato.
5. Al cerrar: documentar, y recién entonces borrar la branch temporal (contiene
   PII). Si se conserva por auditoría, restringir su acceso.

---

## 7. Criterios de aceptación (checklist firmable)

- [ ] Ventana de historial verificada y registrada (valor, plan, fecha, operador).
- [ ] Timestamp objetivo dentro de la ventana, confirmado por Time Travel.
- [ ] Branch de restore creada sin modificar `main`.
- [ ] `prisma migrate status` ejecutado; pendientes/failed explicados por escrito.
- [ ] `_prisma_migrations` sin migraciones fallidas (0 filas).
- [ ] `pgcrypto` y `pg_trgm` presentes.
- [ ] Conteos clave idénticos al Time Travel del mismo timestamp (o diferencia justificada).
- [ ] Invariantes de negocio sin duplicados (0 filas en ambas consultas).
- [ ] Los 2 índices parciales presentes.
- [ ] `/api/health` 200 con `database.status = up` contra la branch restaurada.
- [ ] Smoke de lectura OK (y smoke completo post-promoción, si aplica).
- [ ] Branch original preservada; rollback documentado.
- [ ] Branch temporal con PII eliminada o protegida al cierre.
- [ ] Registro de ejecución (§8) completo.

---

## 8. Registro de ejecución (plantilla)

| Campo | Valor |
|---|---|
| Fecha/hora (UTC) | |
| Operador | |
| Incidente / motivo | |
| Timestamp objetivo | |
| Branch origen / branch creada | |
| Ventana de historial vigente | |
| Resultado de migraciones | |
| Conteos (diferencias) | |
| Índices / extensiones | |
| Smoke | |
| Promovido (sí/no) / rollback | |
| Branch temporal eliminada | |
| Firma DB-TL / BE-TL | |

---

## 9. Riesgos y límites conocidos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| RPO = ventana de historial (en Free, 6 h por default) | Pérdida de datos fuera de la ventana | Dump lógico periódico offsite; registrar la ventana vigente |
| PITR no cubre pérdida de proyecto/cuenta | Pérdida total | Dump lógico en almacenamiento externo |
| El storage R2 no se restaura con la DB | Historial con archivos faltantes | Verificar R2 por separado; documentar keys huérfanas |
| La branch restaurada es una copia con PII | Exposición de datos | Acceso restringido; borrar/proteger al cierre |
| Restore anterior a una migración → schema viejo con código nuevo | App rota al promover | `migrate status` obligatorio; no promover sin decisión |
| Restaurar sobre `main` | Pérdida del estado actual | Regla: sólo branch nueva; `main` intacta |
| Borrar branches durante el incidente | Pérdida del punto de recuperación | No borrar nada hasta el cierre firmado |
| `/api/health` público consulta la DB en cada request | Consumo de conexiones si se abusa | Evaluar throttle/caché del chequeo (decisión pendiente) |
| Dump con cliente de versión menor al servidor | Falla o dump incompleto | Usar cliente ≥ major del servidor |

---

## Apéndice A: verificación `pg_dump --schema-only` (registro real)

**Fecha:** 2026-12-21. **Objetivo:** comprobar que un dump de sólo esquema contra
staging funciona, sin restaurar ni borrar nada.

**Comando previsto** (cuando el cliente esté disponible; la URL no se imprime):

```powershell
# URL directa (sin -pooler) de staging en una variable de entorno, nunca en el historial.
pg_dump --schema-only --no-owner --no-privileges `
  --dbname $env:STAGING_DATABASE_URL_DIRECT `
  --file "$env:TEMP\schema-staging.sql"
```

**Resultado: NO EJECUTADO.**

- `pg_dump` no está en el `PATH` de la máquina de trabajo.
- Docker está instalado, pero el daemon no está disponible
  (`docker info` falla: no se encuentra el pipe `dockerDesktopLinuxEngine`).
- No se creó ningún archivo ni se conectó a la base.

**Cómo completarlo:**

1. Instalar el cliente de PostgreSQL (o iniciar Docker Desktop).
2. Ejecutar el comando de arriba con la URL directa de staging.
3. Reportar: comando usado (sin credenciales), código de salida y tamaño del
   archivo:
   ```powershell
   Get-Item "$env:TEMP\schema-staging.sql" | Select-Object Length, LastWriteTime
   (Select-String -Path "$env:TEMP\schema-staging.sql" -Pattern '^CREATE TABLE').Count
   ```
4. Criterio de éxito: exit 0, archivo no vacío y cantidad de `CREATE TABLE`
   mayor a 0.
5. Borrar el archivo temporal al terminar (no contiene datos, sólo esquema).

## Apéndice B: comandos de referencia

```bash
# Dump completo comprimido (backup lógico offsite)
pg_dump -Fc -v -d "$DATABASE_URL_DIRECT" -f backup-$(date +%Y%m%d).dump

# Dump sólo esquema (verificación rápida)
pg_dump --schema-only --no-owner --no-privileges -d "$DATABASE_URL_DIRECT" -f schema.sql

# Migraciones sobre una branch (read-only)
DATABASE_URL="<branch_url>" npx prisma migrate status

# Branch de restore desde un timestamp
neon branches create --name restore-YYYYMMDD-HHMM --parent 2026-12-20T12:00:00Z

# URL directa de una branch
neon connection-string restore-YYYYMMDD-HHMM
```
