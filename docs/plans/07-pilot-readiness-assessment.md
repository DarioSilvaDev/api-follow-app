# Plan 07 — Evaluación de readiness del MVP para piloto con talleres reales

> **Fecha:** 2026-12-20
> **Repos revisados:** `api-follow-app` (backend NestJS 11 + Prisma + PostgreSQL) y `web-follow-app` (frontend Next.js).
> **Participantes:** agente principal + `product-manager-hcdv`, `frontend-tech-lead` y `backend-tech-lead-hcdv`.
> **Naturaleza:** evaluación de solo lectura. No se modificó código, schema ni datos.
> **Regla:** los documentos del 2026-11-01 (`01-scope-acceptance.md`, `04-implementation-plan.md`) se tratan como línea de corte histórica: cada gap se contrastó contra el código actual antes de darlo por vigente.

---

## Resumen ejecutivo

**Veredicto: GO condicionado (amarillo).** El MVP está **funcionalmente completo**: el journey de punta a punta existe hoy en código (taller hace check-in → cierra la atención → se emite `care-episode.closed` → se genera el invite → el dueño reclama el historial). Las suites están verdes y ambos repos compilan. Lo que falta **no es producto ni código de feature**: son gates operativos, de seguridad de entorno y de proceso que deben cerrarse antes de invitar talleres reales.

Recomendación: **no arrancar el piloto esta semana**, cerrar los gates P0 (estimado 1–2 semanas) y arrancar con **1–2 talleres**, no 5.

### Lo que ya está resuelto (verificado)

| Área | Evidencia |
|---|---|
| Backend funcional | Existen `care-episodes` (check-in `care-episodes.controller.ts:142`, cierre `:379`), módulo `vehicle-claims`, listener `care-episode.closed` (`vehicle-claims/listeners/care-episode-closed.listener.ts:26`), `ServiceType`, `VehicleClaimInvite`, `phoneE164` y `mileageOut` en `prisma/schema.prisma` |
| Tests backend | `npm test` → **202 suites, 1873 tests passed**, exit 0 |
| Build backend | `npx tsc --noEmit -p tsconfig.build.json` → OK |
| Frontend | Existen login/registro, panel del taller, check-in, cierre, historial y `/reclamo/[token]`; `tsc --noEmit` OK, `npm run build` OK (Next 16.3.4), `vitest` → **109 archivos / 1154 tests**, `lint` → 0 errores (10 warnings) |
| Hallazgos de auditoría ya corregidos | C-1 (IDOR de usuarios), M-2 (helmet), M-4 (throttling auth), M-5, M-10 (trust proxy), M-12, P-1 y P-3 |
| Secretos | Solo `.env.example` está trackeado; `staging.md` y `.env.*` nunca fueron commiteados |

### Lo que bloquea el piloto (P0)

1. **Drift de schema sin migración** (`prisma/schema.prisma` modificado: `PlanFeature`, `Invoice`, `Feature`, campos requeridos en `Subscription`).
2. **CSRF/cookies sin enforce** en el entorno desplegado (`COOKIE_SAMESITE=none` y `CSRF_ORIGIN_ENFORCE=false` por defecto).
3. **Backup/restore no verificado** y healthcheck que no consulta la base.
4. **Disputa del dueño real fuera del piloto** (PR-8) + falta de runbook, criterios de go/no-go y cierre legal de PII.
5. **Sin smoke E2E real** del journey (navegador, cookies, proxy, refresh, uploads) contra staging.

---

## 1. Perspectiva de Producto

**Veredicto:** el piloto está **condicionalmente listo (amarillo)**: el journey end-to-end está definido y ya existe en código, pero faltan condiciones operativo-legales para exponerlo a talleres y dueños reales.

| Prioridad | Hallazgo | Evidencia | Recomendación | Esfuerzo |
|---|---|---|---|---|
| P0 | **Disputa del dueño real fuera del piloto (PR-8).** Si un tercero reclama, el dueño sin relación con el taller solo tiene la revocación manual por admin. | `docs/plans/01-scope-acceptance.md` §D.2 (H-1); endpoint admin en `src/modules/administration/controllers/administration.controller.ts:996` | Aceptar el riesgo por escrito, con runbook de soporte y SLA de resolución <48 h antes del día 1. Sin eso, no arrancar. | M |
| P0 | **Sin criterios de go/no-go ni runbook del piloto escritos.** El plan solo enuncia "Runbook" y "métricas pobladas". | `docs/plans/04-implementation-plan.md` M6 (líneas 118-122) | Aprobar esta sección como paquete de salida y designar dueño de soporte. | S |
| P0 | **Privacidad/PII sin cierre legal.** Retención de intentos pendiente de asesoría legal; no se pudo verificar ToS/consentimiento para talleres y dueños. | `docs/designs/vehicle-claim-technical-design.md:550,658`; `01-scope-acceptance.md` §D.2 | Revisión legal mínima + consentimiento del taller y aviso al dueño antes del piloto. | M |
| P0 | **Supuestos de operación del taller sin validar** (envía WhatsApp, tiene contacto ~90%, dueño recuerda odómetro, captura VIN). | `docs/plans/01-scope-acceptance.md` §E.2 (S-1..S-5) | Kickoff con 3-5 talleres, guion de mostrador y checklist de entrega del link/QR. | M |
| P1 | **Decisiones de producto abiertas** aunque no bloqueen contenido: F-9, F-7, F-11, S-4, OA-07, P-1. | `DECISION-REGISTER.md:5469-5485` | Cerrar F-9 y F-7 antes del piloto; documentar defaults de F-11 ("no"), S-4, P-1 y congelar alcance. OA-07 (especialidad en wizard) sigue sin implementar: `src/modules/workshops/dto/wizard-claim.dto.ts` no tiene `specialtyIds`. | S |
| P1 | **Métricas sin dashboard:** la recomendación es `meta.counts` + consulta SQL manual semanal. | `01-scope-acceptance.md` §C (P-1) | Dejar la consulta SQL fija y la planilla semanal listas antes del día 1. | S |
| P1 | **Verificación débil del odómetro (~76% por azar) y VIN no capturado.** | `04-implementation-plan.md` §7 (R-1, R-2) | Definir expectativa: el reclamo es aviso, no prueba de identidad. Incentivar VIN en mostrador y medir `manual_review`. | M |
| P1 | **Cierre inmutable:** sin reapertura/edición (D-176), un km o tipo mal cargado queda en el historial. | `01-scope-acceptance.md` §D.2; `DECISION-REGISTER.md` §42 (D-176) | Aceptarlo y entrenar: se corrige con atención nueva; protocolo de soporte para el error. | S |
| P1 | **Sin reintento automático del invite si el listener falla** (evento in-process best-effort). | `docs/specs/workshop-checkin-flow.md:223`; `01-scope-acceptance.md` R-5 | Monitorear "cierres sin invite" y habilitar alta manual (`POST /vehicle-claims`). | S |
| P2 | **Roles custom sin `vehicle-claim.*`** y mail automático de invitación. | `DECISION-REGISTER.md` F-11, S-4 | Documentar el límite; post-piloto. | S |

### Métricas del piloto (30 días)

Activación ≥4/5 talleres con al menos 1 check-in y 1 cierre en la semana 1; atenciones cerradas ≥70%; invites con canal (celular) ≥80%; apertura ≥50%; **reclamo efectivo ≥30%** (zona gris 15-30%, rojo <15%); reclamo entre abiertos ≥50%; mediana invite→claim ≤72 h; revisión manual ≤25%; `claim_blocked` ≤5%; VIN capturado ≥30%; 0 incidentes Sev-1 (reclamo a nombre equivocado sin resolver, token/PII filtrados).

### Go/no-go

- **GO** (seguir y sumar talleres): journey completado con dueños reales, reclamo efectivo ≥30%, apertura ≥50%, 0 Sev-1, disputas resueltas <48 h y encuesta del taller ≥4/5 sobre "no frena el mostrador".
- **PAUSA / NO-GO**: reclamo efectivo <15%, talleres cierran <50% de atenciones, ≥1 Sev-1 sin mitigación o apertura <30% (esto último se corrige con operación/capacitación, no con producto).
- **Zona gris:** iterar 2-4 semanas sin sumar talleres.

---

## 2. Perspectiva de Frontend

**Veredicto:** el frontend está listo para un piloto controlado con 1–2 talleres, no para un rollout general. Los journeys críticos existen y build/tsc/tests están en verde; los riesgos son operativos (entorno, recuperación de cuenta, falta de E2E/monitoreo) más que arquitectónicos.

**Cobertura verificada en `web-follow-app`:** login/registro/recuperación (`/login`, `/register`, `/verify-email`, `/forgot-password`), panel del taller (`/workshops/[id]`), check-in (`/atenciones/nueva`), listado (`/atenciones`), cierre (`/vehicles/[id]/servicios/[servicioId]`), reclamo público (`/reclamo/[token]`), reclamos del taller (`/reclamos`, `/reclamos/[id]`) e historial (`/vehicles/[id]`). Loading, empty, error y retry están cubiertos en las pantallas revisadas (p. ej. `atenciones/page.tsx:261-351`; `reclamo/[token]/page.tsx:368-397`).

| Prioridad | Hallazgo | Evidencia (archivo:línea) | Recomendación | Esfuerzo |
|---|---|---|---|---|
| P0 | Config de producción no verificable desde el repo: si `NEXT_PUBLIC_API_URL` no es `/api` o el rewrite apunta mal, la sesión por cookie se cae | `src/lib/api-url.ts:22-28`, `next.config.ts:8-39`, `AGENTS.md:68-72` | Checklist de deploy (`NEXT_PUBLIC_API_URL=/api`, `API_PROXY_TARGET`, HTTPS) + smoke de login/refresh/claim | S |
| P0 | Sin prueba E2E del journey real (proxy, cookies, refresh, uploads) | 109 suites unitarias sin Playwright; no existe `.github`; `package.json:5-11` | Playwright mínimo (login → check-in → cierre → claim) o guion manual firmado contra staging | M |
| P1 | Verificación de email sin salida en UI: el backend expone reenvío y el frontend no lo consume | `api-follow-app/.../auth.controller.ts:145`; `src/lib/api.ts:538-542`; `verify-email/page.tsx:106-107` | Botón "Reenviar verificación" en login/verify-email | S |
| P1 | `?next=` se promete y se descarta en rutas comunes | `(dashboard)/layout.tsx:75-81` vs `auth-redirect.ts:22-33` | Ampliar allowlist a rutas internas o no setear `next` fuera de QR/reclamo | S |
| P1 | Sin CI: nada bloquea regresiones | No existe `.github`; scripts en `package.json:5-11` | Pipeline lint + `tsc --noEmit` + vitest + build | S |
| P1 | Sin monitoreo de errores en producción | `package.json:13-31` (sin Sentry/observabilidad) | Sentry o equivalente + source maps antes del piloto | M |
| P1 | A11y: sin skip-link ni chequeo automatizado; lo manual está bien (roles, focus trap) | `src/app/layout.tsx:39-50`; `mobile-nav-drawer.tsx:46-78` | Skip link + `jest-axe` en shells y formularios críticos | S-M |
| P2 | 10 warnings de lint (0 errores) | `vehicles/new/page.tsx:133`, `servicios/nueva/page.tsx:278`, `role-form-dialog.tsx:73`, `role-row.tsx:28`, tests | Limpiar unused; encapsular `watch()` de RHF | S |
| P2 | Sin script de typecheck | `package.json:5-11` | Agregar `"typecheck": "tsc --noEmit"` y usarlo en CI | S |
| P2 | Upload sin progreso y timeout fijo de 30 s | `src/lib/api.ts:264`, `1171-1176` | Medir en piloto; evaluar lotes/cola | M |
| P2 | Docs de setup incompletas | `README.md:1-36`, `AGENTS.md:108-119` | Documentar entorno, deploy y convenciones | S |
| P2 | i18n: copy hardcodeado, solo español | `src/app/layout.tsx:40`; sin `next-intl` en `package.json` | No bloquea piloto AR; decidir antes de expandir | M |

**Nota positiva:** la integración con el backend está bien resuelta en lo revisado: sesión 100% cookie httpOnly sin tokens en storage (`auth-provider.tsx`), refresh single-flight y manejo de `AUTH_REQUIRED`/`SESSION_INVALID` (`api.ts:288-407`), errores normalizados a `{status,message,code}` y CSRF cubierto por proxy same-origin + guard global del backend (`app.module.ts:182`). Los tipos son manuales, no generados: los contratos de check-in y cierre coinciden con los DTO del backend hoy, pero el drift futuro es un riesgo a vigilar.

---

## 3. Perspectiva de Backend

**Veredicto:** funcionalmente el backend está listo para el piloto, pero **no lo declararía listo para talleres reales hasta cerrar tres gates operativos**: estado de migraciones/drift del schema, CSRF/cookies en el entorno desplegado y backup/restore verificado. No se encontró un blocker funcional de código.

**Comandos ejecutados (2026-12-20, sin tocar la DB):**
- `npm test` → `Test Suites: 202 passed`, `Tests: 1873 passed`, exit 0.
- `npx tsc --noEmit -p tsconfig.build.json` → **OK**.
- `npx tsc --noEmit -p tsconfig.json` → falla **solo en specs** (ej. `create-owner-care-episode.handler.spec.ts:144`, `update-vehicle.handler.spec.ts:30`, `create-role.handler.spec.ts:57`).
- No se ejecutó `prisma migrate status`, seed ni reset (requiere DB / es destructivo).

**Contraste con `AUDIT_BACKEND.md`:** siguen vigentes M-9 (impersonación), M-11 (teléfono en lookup) y P-8 (pool/slow queries). Ya resueltos: C-1, M-2, M-4, M-5, M-10, M-12, P-1 y P-3; existen migraciones de índices P-4/P-5 (`20261210130000_add_missing_fk_indexes`, `20261210140000_user_search_trgm_indexes`) y las de check-in/reclamos (`20261103120000`, `20261104120000`). Incompleto por diseño: PR-8 (disputa), S-4 (roles custom) y la falta de outbox/reintento durable.

| Prioridad | Hallazgo | Evidencia | Recomendación | Esfuerzo |
|---|---|---|---|---|
| **P0** | Drift de schema sin migración | `git status`: `M prisma/schema.prisma`; el diff agrega `PlanFeature`, `Invoice`, `Feature` y campos requeridos en `Subscription`; última migración `20261211120000_add_email_delivery_observability` | Congelar ese trabajo en otra rama/worktree; correr `prisma migrate status` en staging y prod; **no** correr `db:migrate` con el drift (generaría una migración potencialmente destructiva) | S |
| **P0** | CSRF/cookies sin enforce por defecto | `envs.ts:173` (`COOKIE_SAMESITE` default `none`) y `:176-179` (`CSRF_ORIGIN_ENFORCE` default `false`); `.env.staging`/`.env.prod` no definen esas claves | Setear `CSRF_ORIGIN_ENFORCE=true` en staging y ejecutar el checklist de `docs/csrf-cors-rollout.md` §9; `COOKIE_SAMESITE=lax` solo si el frontend usa el proxy `/api` (si llama cross-site directo, mantener `none` y exigir el guard de Origin) | S-M |
| **P0** | Sin backup/restore verificado; health no mira la DB | `app.service.ts:27-39` solo reporta configuración de mail; `staging.md` no documenta backup/restore | Confirmar backups/PITR de PostgreSQL en Render, probar un restore real y agregar readiness con `SELECT 1` | M |
| **P1** | Impersonación residual y sin restricción de target | `impersonate.handler.ts:39-41` solo valida `active`; `jwt.strategy.ts:47,62-63` valida `exp`, no la `ImpersonationSession` | Restringir targets de plataforma (o exigir `super_admin`) y validar la sesión en tokens impersonados; tests de 403 y de token inválido tras `stop` | M |
| **P1** | Lookup por patente expone teléfono del titular | `care-episodes.controller.ts:178-183` (solo throttle 30/min); `lookup-vehicle.handler.ts:90-91,194-195` | Permiso específico y/o mostrar el teléfono recién tras el check-in; auditar cada lookup | S-M |
| **P1** | Invite por evento sin retry durable | `close-care-episode.handler.ts:228-236` emite post-commit; evento in-process (R-5) | Log estructurado con `careEpisodeId` + alerta + consulta de reconciliación; documentar el alta manual `POST /vehicle-claims` | S-M |
| **P1** | Listados pesados sin paginar | M-6/M-7/M-8 de la auditoría (admin vehículos, inventario concesionaria, historial/transferencias) | Paginar antes de que crezca el volumen | M |
| **P2** | Pool y queries lentas sin tuning | P-8; `prisma.service.ts` sin `connection_limit`/slow-query log | Parámetros de pool por instancia y umbral de query lenta | S |
| **P2** | Specs que no typechequean | Errores de `tsc -p tsconfig.json` solo en `*.spec.ts` | Corregir mocks y sumar `tsc --noEmit` de tests al CI | M |
| **P2** | Dependencia con versión wildcard | `package.json:46` `"@nestjs/mapped-types": "*"` | Fijar versión para builds reproducibles | S |

---

## 4. Plan de implementación consolidado

### 4.1 Gates P0 (obligatorios antes del día 1 del piloto)

| ID | Gate | Responsable | Esfuerzo | Depende de | Criterio de verificación |
|---|---|---|---|---|---|
| G0 | **Alcance y operación**: congelar alcance, aceptar PR-8 fuera del piloto por escrito, runbook de soporte, SLA de disputas <48 h, revisión legal/PII, kickoff con talleres | PM + fundador | M | — | Documento firmado + runbook + taller de kickoff agendado |
| G1 | **Entorno y CSRF**: checklist de deploy FE (`NEXT_PUBLIC_API_URL=/api`, `API_PROXY_TARGET`, HTTPS), `CORS_ORIGIN` explícito por entorno, `CSRF_ORIGIN_ENFORCE=true` en staging, smoke de login/refresh/logout/mutación/impersonación | Backend + Frontend | S-M | G0 | Checklist `docs/csrf-cors-rollout.md` §9 completo + smoke en staging |
| G2 | **Base de datos**: separar el trabajo de subscriptions con drift, `prisma migrate status` "up to date" en staging y prod, `migrate deploy` no-op, índices parciales en `pg_indexes`, backup/PITR verificado con un restore real, readiness con `SELECT 1` | Backend | M | — | Restore en una base nueva + `/api/health` degradado con la DB caída |
| G3 | **Smoke E2E del journey**: login → check-in → cierre → invite → reclamo → historial, en navegador contra staging (Playwright mínimo o guion manual firmado) | Frontend + Backend | M | G1, G2 | Acta de ejecución con capturas y resultados por paso |
| G4 | **Paquete de salida**: métricas/dashboard SQL, planilla semanal, criterios go/no-go aprobados, dueño de soporte designado | PM | S | G0 | Documento aprobado |

### 4.2 Secuencia sugerida (2 semanas de hardening)

1. **Semana 1:** G0 y G2 en paralelo; G1 al confirmar el entorno de staging.
2. **Semana 2:** G3 (E2E) sobre staging ya estable; G4; corrección de lo que aparezca.
3. **Semana 3:** piloto con **1–2 talleres** (no 5) durante 2 semanas, métricas semanales.
4. **Semana 5:** revisión go/no-go con los criterios de §1 y decisión de ampliar, pausar o iterar.

### 4.3 Backlog P1 (primeras semanas del piloto, en paralelo)

- Seguridad: impersonación restringida y validada (M), teléfono del lookup protegido (S-M).
- Confiabilidad: alerta + reconciliación de "cierre sin invite" (S-M), monitoreo de errores FE (M), CI en ambos repos (S).
- UX: reenvío de verificación de email (S), `?next=` consistente (S), skip-link + axe (S-M).
- Producto: cerrar F-9/F-7 y documentar defaults (S).

### 4.4 Backlog P2 (post-piloto)

Paginación de listados admin/concesionaria/historial, tuning de pool y slow queries, typecheck de specs, warnings de lint, progreso de upload, i18n, documentación de setup, versión fijada de `@nestjs/mapped-types`, roles custom con permisos de reclamo.

---

## 5. Riesgos y supuestos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Un tercero reclama un vehículo ajeno y el dueño real queda sin resolución automática | Alto | Runbook + SLA <48 h (G0); PR-8 post-piloto |
| Verificación por odómetro débil (~76% por azar) o VIN no capturado | Medio | Comunicar que el reclamo es aviso, no prueba de identidad; incentivar VIN; medir `manual_review` |
| Evento in-process: un cierre puede quedar sin invite | Medio | Alerta + reconciliación + alta manual |
| Drift de schema aplicado por error en prod | Alto | Gate G2: no migrar hasta separar el trabajo |
| Config de cookies/proxy distinta entre staging y prod | Alto | G1: smoke real, no solo tests |
| Tipos FE manuales divergen de los DTO del backend | Medio | E2E de G3 y revisión de contratos por PR |

**Supuestos no verificados en esta evaluación:** que el piloto en staging esté efectivamente desplegado y accesible; que existan ToS/política de privacidad publicadas; que el taller operativo use WhatsApp y tenga el celular del dueño; que el dueño recuerde el odómetro. Los dos primeros son condiciones de G0; los dos últimos se validan en el kickoff.

---

## 6. Anexo — qué se verificó y qué no

**Verificado:** suites backend (202/1873) y frontend (109/1154), build/tsc de producción backend, `tsc`/`build`/`lint` frontend, existencia de módulos y pantallas del journey, estado de los hallazgos de `AUDIT_BACKEND.md` contra el código actual, y que no hay archivos de entorno con credenciales trackeados en git.

**No verificado:** `prisma migrate status` contra la base real, comportamiento en navegador con cookies reales, uploads reales, envío real de emails (Resend), backup/restore de la base, y el despliegue de staging al momento de esta evaluación. Estos puntos están incluidos como gates G1–G3.
