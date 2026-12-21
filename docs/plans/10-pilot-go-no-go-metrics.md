# 10 — Métricas y criterios go/no-go del piloto (Gate G4)

> **Fecha:** 2026-12-21
> **Origen:** `docs/plans/08-mvp-pilot-hardening-plan.md` P0-09 (G4) y `docs/plans/07-pilot-readiness-assessment.md` §1/§4.1.
> **Alcance:** piloto de Autentia Workshop, 1–2 talleres, 30 días.
> **Naturaleza:** definición de métricas y consultas. No ejecuta nada contra la base.
> **Estado:** **PROPUESTA PARA APROBACIÓN.** Los umbrales vienen del plan 07; su aprobación final es del fundador (`[PENDIENTE]`).

---

## 1. Objetivo y cadencia

- Medir si el journey funciona con dueños reales y si el piloto puede ampliarse.
- **Cadencia:** semanal (lunes), ventana de 7 días + acumulado desde el día 1. Revisión final a los 30 días.
- **Responsable:** PM ejecuta las consultas (modo lectura) y completa la planilla; el fundador decide.
- **Regla:** con 1–2 talleres los porcentajes son ruidosos → reportar **siempre el numerador y el denominador**, no solo el porcentaje.

---

## 2. Fuentes de datos verificadas

Nombres de tabla y columna tomados de `prisma/schema.prisma`:

| Tabla | Columnas usadas |
|---|---|
| `care_episodes` | `id`, `vehicle_id`, `workshop_id`, `status` (`open`/`delivered`/`cancelled`), `created_at`, `closed_at` |
| `vehicle_claim_invites` | `id`, `vehicle_id`, `workshop_id`, `care_episode_id`, `status`, `owner_phone`, `opened_at`, `verified_at`, `used_at`, `claim_outcome`, `created_at` |
| `vehicle_claim_attempts` | `invite_id`, `outcome`, `created_at` |
| `vehicle_claim_disputes` | `status`, `opened_at`, `resolved_at` (hoy sin write path) |
| `vehicle_ownerships` | `vehicle_id`, `user_id`, `type`, `starts_at`, `ends_at`, `acquired_by_claim_invite_id` |
| `vehicles` | `id`, `vin`, `license_plate` |
| `workshops` | `id`, `name`, `is_active`, `status`, `deleted_at` |

**Zona horaria:** Prisma guarda los `DateTime` sin `@db.Timestamptz` como `timestamp(3)` en UTC. `care_episodes.closed_at` es `timestamptz`. Las consultas asumen que `:desde` y `:hasta` se pasan como `timestamptz` en UTC: para columnas `timestamp` se usa `(:desde AT TIME ZONE 'UTC')`; para `closed_at` se compara directo. Al mostrar resultados, convertir a `America/Argentina/Buenos_Aires`.

**Fuera de SQL:** Sev-1 y SLA de disputas se miden con el log de soporte (`docs/plans/09-pilot-operations-runbook.md` §5.4), porque `vehicle_claim_disputes` todavía no se escribe desde la aplicación.

---

## 3. Definiciones y umbrales

Las fórmulas se calculan sobre **invites y episodios creados en la ventana**, salvo que se indique otra cosa.

| # | Métrica | Definición | Verde | Gris | Rojo |
|---|---|---|---|---|---|
| M1 | Activación del taller | En la semana 1, taller con ≥1 check-in **y** ≥1 cierre | 100 % de talleres del piloto | — | <100 % |
| M2 | Atenciones cerradas | `delivered` / episodios creados | ≥70 % | 50–70 % | <50 % |
| M3 | Invites con canal (celular) | `owner_phone` no vacío / invites | ≥80 % | 60–80 % | <60 % |
| M4 | Apertura | `opened_at IS NOT NULL` / invites | ≥50 % | 30–50 % | <30 % |
| M5 | Reclamo efectivo | `status='claimed'` / invites | ≥30 % | 15–30 % | <15 % |
| M6 | Reclamo entre abiertos | `claimed` con `opened_at` / abiertos | ≥50 % | 30–50 % | <30 % |
| M7 | Mediana invite→claim | mediana de `used_at - created_at` en claimed | ≤72 h | 72–168 h | >168 h |
| M8 | Revisión manual | `status='manual_review'` / invites (snapshot) | ≤25 % | 25–40 % | >40 % |
| M9 | `claim_blocked` | `status='claim_blocked'` / invites | ≤5 % | 5–10 % | >10 % |
| M10 | VIN capturado | vehículos con `vin` / vehículos con actividad | ≥30 % | 15–30 % | <15 % |
| M11 | Cierres sin invite | episodios `delivered` sin invite asociado | 0 | 1 | ≥2 o >5 % de cierres |
| M12 | Sev-1 | Incidentes Sev-1 abiertos | 0 | — | ≥1 |
| M13 | Disputas resueltas <48 h | Disputas resueltas dentro de 48 h / resueltas (log) | 100 % | 80–100 % | <80 % |
| M14 | Encuesta del taller | “No frena el mostrador” (1–5) | ≥4 | 3–4 | <3 |

**Discrepancia a resolver:** el plan 07 fija M1 como “≥4/5 talleres”, pero el plan 08 limita el piloto a 1–2 talleres. Se propone 100 % de los talleres del piloto y volver a “≥4/5” al ampliar. **Requiere aprobación del fundador.**

---

## 4. Consultas SQL

> Ejecutar en una réplica o conexión de solo lectura. Reemplazar `:desde` y `:hasta` por el rango UTC de la semana (por ejemplo `2026-01-05T00:00:00Z` a `2026-01-12T00:00:00Z`).

### Q0 — Talleres del piloto (contexto)

```sql
SELECT id, name, status, is_active, deleted_at, created_at
FROM workshops
WHERE deleted_at IS NULL
ORDER BY name;
```

Filtrar las demás consultas por los `workshop_id` del piloto si la base tiene más talleres.

### Q1 — Check-ins y cierres por taller (M1, M2, base)

```sql
SELECT
  w.id AS workshop_id,
  w.name,
  COUNT(*) FILTER (WHERE ce.created_at >= (:desde AT TIME ZONE 'UTC')
                     AND ce.created_at <  (:hasta AT TIME ZONE 'UTC')) AS episodios_creados,
  COUNT(*) FILTER (WHERE ce.status = 'delivered'
                     AND ce.closed_at >= :desde AND ce.closed_at < :hasta) AS episodios_cerrados,
  COUNT(*) FILTER (WHERE ce.status = 'cancelled'
                     AND ce.closed_at >= :desde AND ce.closed_at < :hasta) AS episodios_cancelados
FROM care_episodes ce
JOIN workshops w ON w.id = ce.workshop_id
WHERE ce.workshop_id IS NOT NULL
  AND ( (ce.created_at >= (:desde AT TIME ZONE 'UTC') AND ce.created_at < (:hasta AT TIME ZONE 'UTC'))
     OR (ce.closed_at >= :desde AND ce.closed_at < :hasta) )
GROUP BY w.id, w.name
ORDER BY w.name;
```

### Q2 — Tasa de cierre de atenciones (M2)

```sql
WITH ep AS (
  SELECT status
  FROM care_episodes
  WHERE created_at >= (:desde AT TIME ZONE 'UTC')
    AND created_at <  (:hasta AT TIME ZONE 'UTC')
)
SELECT
  COUNT(*) AS creados,
  COUNT(*) FILTER (WHERE status = 'delivered') AS cerrados,
  COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelados,
  COUNT(*) FILTER (WHERE status = 'open')      AS abiertos,
  ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'delivered') / NULLIF(COUNT(*), 0), 1) AS pct_cerrados
FROM ep;
```

> Los episodios abiertos al corte subestiman la tasa. Reportar también la ventana anterior.

### Q3 — Embudo de invites (M3–M9)

```sql
WITH inv AS (
  SELECT *
  FROM vehicle_claim_invites
  WHERE created_at >= (:desde AT TIME ZONE 'UTC')
    AND created_at <  (:hasta AT TIME ZONE 'UTC')
)
SELECT
  COUNT(*) AS invites,
  COUNT(*) FILTER (WHERE owner_phone IS NOT NULL AND owner_phone <> '') AS con_celular,
  COUNT(*) FILTER (WHERE opened_at IS NOT NULL)                          AS abiertos,
  COUNT(*) FILTER (WHERE status = 'claimed')                             AS reclamados,
  COUNT(*) FILTER (WHERE status = 'claimed' AND opened_at IS NOT NULL)   AS reclamados_entre_abiertos,
  COUNT(*) FILTER (WHERE status = 'manual_review')                       AS revision_manual,
  COUNT(*) FILTER (WHERE status = 'claim_blocked')                       AS bloqueados,
  COUNT(*) FILTER (WHERE status = 'expired')                             AS expirados,
  COUNT(*) FILTER (WHERE status = 'revoked')                             AS revocados,
  COUNT(*) FILTER (WHERE claim_outcome = 'ownership_created')            AS titularidad_creada,
  COUNT(*) FILTER (WHERE claim_outcome = 'already_owner')                AS ya_era_titular,
  ROUND(100.0 * COUNT(*) FILTER (WHERE owner_phone IS NOT NULL AND owner_phone <> '') / NULLIF(COUNT(*), 0), 1) AS pct_con_celular,
  ROUND(100.0 * COUNT(*) FILTER (WHERE opened_at IS NOT NULL) / NULLIF(COUNT(*), 0), 1)                         AS pct_apertura,
  ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'claimed') / NULLIF(COUNT(*), 0), 1)                            AS pct_reclamo_efectivo,
  ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'claimed' AND opened_at IS NOT NULL)
              / NULLIF(COUNT(*) FILTER (WHERE opened_at IS NOT NULL), 0), 1)                                  AS pct_reclamo_entre_abiertos,
  ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'manual_review') / NULLIF(COUNT(*), 0), 1)                      AS pct_revision_manual,
  ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'claim_blocked') / NULLIF(COUNT(*), 0), 1)                      AS pct_bloqueados
FROM inv;
```

Variante por taller: agregar `workshop_id` al `SELECT` y `GROUP BY workshop_id`.

> `status` es un snapshot: un invite `manual_review` puede cambiar después. Para el acumulado, usar el valor final del cierre de semana.

### Q4 — Mediana invite→claim (M7)

```sql
SELECT
  COUNT(*) AS n,
  ROUND(percentile_cont(0.5) WITHIN GROUP (
    ORDER BY EXTRACT(EPOCH FROM (used_at - created_at)) / 3600
  )::numeric, 1) AS mediana_horas,
  ROUND(percentile_cont(0.9) WITHIN GROUP (
    ORDER BY EXTRACT(EPOCH FROM (used_at - created_at)) / 3600
  )::numeric, 1) AS p90_horas
FROM vehicle_claim_invites
WHERE status = 'claimed'
  AND used_at IS NOT NULL
  AND created_at >= (:desde AT TIME ZONE 'UTC')
  AND created_at <  (:hasta AT TIME ZONE 'UTC');
```

> `used_at` se setea al consumir el invite en el commit del claim (single-use); `verified_at` es la verificación previa y no consume. Usar `used_at`.

### Q5 — Cierres sin invite (M11, alerta de reconciliación)

```sql
SELECT ce.id AS care_episode_id, ce.workshop_id, ce.vehicle_id, ce.closed_at
FROM care_episodes ce
WHERE ce.status = 'delivered'
  AND ce.closed_at >= :desde
  AND ce.closed_at <  :hasta
  AND NOT EXISTS (
    SELECT 1 FROM vehicle_claim_invites vci WHERE vci.care_episode_id = ce.id
  )
ORDER BY ce.closed_at;
```

> Correr a diario. Cada fila se trata con el playbook P-02 del runbook. Un invite creado manualmente después del cierre deja de aparecer.

### Q6 — Resultado de intentos de reclamo (fricción, M8/M9)

```sql
SELECT outcome, COUNT(*) AS intentos
FROM vehicle_claim_attempts
WHERE created_at >= (:desde AT TIME ZONE 'UTC')
  AND created_at <  (:hasta AT TIME ZONE 'UTC')
GROUP BY outcome
ORDER BY intentos DESC;
```

Sirve para distinguir si la fricción viene de `verification_failed`, `lockout_started` o `manual_review`.

### Q7 — VIN capturado (M10, proxy)

```sql
WITH v AS (
  SELECT DISTINCT vehicle_id
  FROM care_episodes
  WHERE created_at >= (:desde AT TIME ZONE 'UTC')
    AND created_at <  (:hasta AT TIME ZONE 'UTC')
)
SELECT
  COUNT(*) AS vehiculos,
  COUNT(*) FILTER (WHERE veh.vin IS NOT NULL AND veh.vin <> '') AS con_vin,
  ROUND(100.0 * COUNT(*) FILTER (WHERE veh.vin IS NOT NULL AND veh.vin <> '') / NULLIF(COUNT(*), 0), 1) AS pct_vin
FROM v
JOIN vehicles veh ON veh.id = v.vehicle_id;
```

> Es un proxy a nivel vehículo: si el VIN se cargó después, cuenta para episodios anteriores. Para saber si se capturó *en el mostrador* haría falta un campo por episodio que hoy no existe.

### Q8 — Titularidad creada por claim (control cruzado de M5)

```sql
SELECT
  COUNT(*) FILTER (WHERE acquired_by_claim_invite_id IS NOT NULL) AS por_claim,
  COUNT(*) AS total,
  COUNT(*) FILTER (WHERE ends_at IS NULL) AS vigentes
FROM vehicle_ownerships
WHERE starts_at >= (:desde AT TIME ZONE 'UTC')
  AND starts_at <  (:hasta AT TIME ZONE 'UTC');
```

### Q9 — Disputas (validar que la tabla siga vacía)

```sql
SELECT status, COUNT(*) AS n, MIN(opened_at) AS primera, MAX(opened_at) AS ultima
FROM vehicle_claim_disputes
GROUP BY status;
```

> Mientras no exista endpoint que la escriba, un resultado distinto de vacío es un hallazgo. El SLA de disputas se mide con el log de soporte.

---

## 5. Planilla semanal

Una fila por taller y semana; una fila de totales. Pestañas sugeridas: `Metricas` e `Incidentes` (log del runbook).

| Semana | Taller | Check-ins | Cierres | % cierre | Invites | % celular | % apertura | Reclamos | % efectivo | % entre abiertos | Mediana h | % manual_review | % blocked | Cierres sin invite | Sev-1 abiertos | Disputas abiertas | Disputas resueltas <48 h | Notas |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| S1 | | | | | | | | | | | | | | | | | | |
| S1 | Total | | | | | | | | | | | | | | | | | |

Encabezado CSV:

```csv
semana,taller_id,taller,checkins,cierres,pct_cierre,invites,pct_celular,pct_apertura,reclamos,pct_efectivo,pct_entre_abiertos,mediana_horas,pct_manual_review,pct_blocked,cierres_sin_invite,sev1_abiertos,disputas_abiertas,disputas_resueltas_48h,encuesta_taller,notas
```

Reglas de la planilla:
- Cada celda con porcentaje lleva al lado el par `n/N` (por ejemplo `30 % (3/10)`).
- Los incidentes se referencian por ID del log, no se describen en la planilla.
- No se cargan datos personales (patentes, teléfonos, nombres de dueños): solo IDs seudónimos.

---

## 6. Criterios go/no-go

La decisión es del fundador. Estos criterios son la recomendación del PM.

### Precondición técnica (gate del plan 08 §11)

Sin esto no hay GO aunque las métricas estén bien:

- [ ] F-01/F-02 cerrados con test de regresión; F-03/F-16 cerrado.
- [ ] F-06 con decisión firmada e implementada (o riesgo aceptado por escrito).
- [ ] `prisma migrate status` limpio, `migrate deploy` no-op y restore probado.
- [ ] CSRF/cookies enforceados en staging.
- [ ] E2E del journey ejecutado y firmado.
- [ ] Runbook, go/no-go y dueño de soporte aprobados.
- [ ] Cero CRÍTICOS abiertos; cero ALTOS sin decisión firmada.

### Decisión de producto (30 días)

| Decisión | Condición |
|---|---|
| **GO** (seguir y sumar talleres) | Journey completado con dueños reales; M5 ≥30 %; M4 ≥50 %; M12 = 0; M13 = 100 %; M14 ≥4; precondición técnica completa |
| **ZONA GRIS** (iterar 2–4 semanas sin sumar talleres) | M5 entre 15 y 30 %; o M4 entre 30 y 50 %; o M2 entre 50 y 70 % |
| **PAUSA / NO-GO** | M5 <15 %; M2 <50 %; M12 ≥1 sin mitigación; M4 <30 % (se corrige con operación/capacitación, no con producto) |

### Reglas adicionales

- Un Sev-1 de reclamo a nombre equivocado **sin resolver** es NO-GO aunque el resto esté verde.
- Una disputa que supera 48 h sin resolución cuenta como Sev-1 para la decisión.
- Si una métrica no se puede medir (dato faltante), se reporta como “sin dato”, no como verde.
- NO-GO por M4 bajo no cierra el producto: se ajusta capacitación, guion de mostrador y entrega del link/QR.

---

## 7. Dueño de soporte designado

| Rol | Persona | Estado |
|---|---|---|
| Dueño de soporte del piloto | `[PENDIENTE APROBACIÓN DEL FUNDADOR]` | No designado |
| Backend on-call | `[PENDIENTE]` | No designado |
| Decisión final | Fundador | — |

El runbook operativo (`docs/plans/09-pilot-operations-runbook.md` §4) define las responsabilidades; la designación nominal la hace el fundador antes del día 1.

---

## 8. Aprobaciones pendientes

| Ítem | Aprobador | Estado |
|---|---|---|
| Umbrales M1–M14 | Fundador | `[PENDIENTE]` |
| Ajuste de M1 a 1–2 talleres | Fundador | `[PENDIENTE]` |
| Criterios go/no-go §6 | Fundador | `[PENDIENTE]` |
| Dueño de soporte | Fundador | `[PENDIENTE]` |
| Ventana y cadencia de reporte | Fundador | `[PENDIENTE]` |
| Acceso de solo lectura a la base para métricas | Backend on-call | `[PENDIENTE]` |

---

## 9. Limitaciones conocidas

- No hay dashboard ni endpoint de métricas: todo es SQL manual + planilla.
- `vehicle_claim_disputes` existe pero no se escribe desde la aplicación: disputas y SLA se miden con el log de soporte.
- `vehicle_claim_invites.status` es un snapshot semanal, no el estado final garantizado.
- Los porcentajes con 1–2 talleres tienen baja significancia: se reportan con numerador y denominador.
- M10 (VIN) es un proxy a nivel vehículo, no por episodio.
- M14 (encuesta) es manual y subjetiva; se registra con fecha y taller.
- La entrega efectiva del invite (mail/WhatsApp) no está en la base: `owner_phone` presente no implica entregado.
