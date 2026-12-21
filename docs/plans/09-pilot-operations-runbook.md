# 09 — Runbook operativo del piloto (Gate G0)

> **Fecha:** 2026-12-21
> **Origen:** `docs/plans/08-mvp-pilot-hardening-plan.md` P0-09 (G0) y `docs/plans/07-pilot-readiness-assessment.md` §1/§4.1.
> **Alcance:** piloto de Autentia Workshop con 1–2 talleres reales. No incluye Fleet, Organization ni funciones empresariales.
> **Naturaleza:** documento operativo. No implementa código ni cambia schema.
> **Estado:** **BORRADOR PARA APROBACIÓN.** Todo lo marcado `[PENDIENTE]` requiere decisión del fundador o de legal; este documento no las da por tomadas.

---

## 1. Alcance congelado del piloto

### 1.1 Dentro del piloto

- Journey completo del taller: check-in → atención abierta → cierre → invite → reclamo del dueño → historial del vehículo.
- Panel personal del dueño (consulta de historial y vehículos propios).
- Reclamo público por link/QR (`/reclamo/[token]`).
- Registro de atenciones desde el contexto WORKSHOP, con los permisos existentes.
- 1–2 talleres, 30 días, revisión semanal y go/no-go al final.
- Soporte manual por canal único (ver §5).

### 1.2 Fuera del piloto (explícito)

| Excluido | Motivo | Referencia |
|---|---|---|
| Resolución automática de disputa del dueño real (PR-8) | No implementada; se cubre con runbook + SLA <48 h | Plan 08 P0-09; plan 07 §1 |
| Administración organizacional de vehículos (F-15) | Fuera de alcance Fleet/P3 | Plan 08 §14 |
| `Organization`, `Fleet`, `MaintenancePlan` | Sin necesidad comercial validada | Plan 08 §14 |
| RLS / middleware de tenant | Solo spike de diseño P1-01 | Plan 08 F-05 |
| Reapertura o edición de un `CareEpisode` cerrado | Decisión D-176: cierre inmutable | `DECISION-REGISTER.md` §42 |
| Reintento automático durable del invite | Evento in-process best-effort | Plan 07 R-5 |
| Modelo `Customer` completo | Solo semántica mínima de `customerId` | Plan 08 P0-06 / P1-07 |
| Roles custom con permisos `vehicle-claim.*` | Limitación conocida | Plan 07 F-11/S-4 |
| Mail automático de invitación al dueño | Post-piloto | Plan 07 S-4 |
| Facturación / suscripciones del piloto | El trabajo con drift se separa del piloto | Plan 08 P0-07 |

### 1.3 Regla de congelamiento

- A partir de la aprobación de este documento, el alcance no cambia durante el piloto.
- Solo se permiten: fixes P0 del plan 08, correcciones de bugs Sev-1/Sev-2 y cambios operativos (config, soporte, datos).
- Cualquier funcionalidad nueva, cambio de contrato o de modelo requiere **aprobación escrita del fundador** y se registra como post-piloto.
- Los cambios de alcance no se aceptan por pedido verbal del taller ni por conveniencia técnica.

### 1.4 Acta de alcance congelado

Este documento y el §2 constituyen el acta. **No está firmada.**

| Rol | Nombre | Decisión | Fecha | Firma |
|---|---|---|---|---|
| Fundador | `[PENDIENTE]` | Congela alcance §1.1–1.2 | | |
| Fundador | `[PENDIENTE]` | Acepta riesgos §2 | | |
| Legal / asesoría | `[PENDIENTE]` | Consentimiento, aviso y retención §6 | | |
| PM | `[PENDIENTE]` | Redacta y mantiene runbook | | |
| Backend on-call | `[PENDIENTE]` | Operación técnica del piloto | | |

---

## 2. Riesgos aceptados por escrito

Cada fila debe ser aceptada explícitamente por el fundador. “Aceptado” abajo significa *propuesto para aceptación*, no decidido.

| ID | Riesgo | Impacto | Mitigación operativa | Quién acepta | Estado |
|---|---|---|---|---|---|
| R-1 | **Disputa del dueño real fuera del piloto:** un tercero reclama y el dueño sin relación con el taller solo tiene revocación manual por admin | Alto | Runbook P-01 + SLA <48 h + canal de soporte | Fundador | `[PENDIENTE]` |
| R-2 | **Verificación débil:** odómetro adivinable (~76 % por azar) y VIN opcional; el reclamo **no prueba identidad** | Medio | Comunicar que el reclamo es aviso, no prueba; incentivar VIN; medir `manual_review` | Fundador | `[PENDIENTE]` |
| R-3 | **Cierre inmutable:** un km o tipo mal cargado queda en el historial | Medio | Corrección con atención nueva (P-03); no se edita ni reabre | Fundador | `[PENDIENTE]` |
| R-4 | **Invite best-effort:** si el listener falla, el cierre queda sin invite | Medio | Reconciliación diaria (doc 10 Q5) + alta manual (P-02) | Fundador | `[PENDIENTE]` |
| R-5 | **Aislamiento solo de aplicación:** no hay RLS ni middleware de tenant | Alto | Fixes P0 con test de regresión; monitoreo; playbook P-05 | Fundador | `[PENDIENTE]` |
| R-6 | **`customerId` con fallback:** si el vehículo no tiene titular, se usa el usuario del taller | Medio | Documentado y testeado (P0-06); `Customer` en P1-07 | Fundador | `[PENDIENTE]` |
| R-7 | **Sin dashboard de métricas:** SQL manual + planilla | Bajo | Doc 10 con consultas fijas y planilla semanal | Fundador | `[PENDIENTE]` |
| R-8 | **PII/legal sin cierre:** consentimiento, aviso y retención pendientes | Alto | §6; no arrancar sin al menos aviso al dueño y consentimiento del taller | Fundador + Legal | **NO aceptado aún** |
| R-9 | **Backup/restore no verificado** | Alto | Gate G2 (P0-07), no es aceptable como riesgo | Fundador | **NO aceptado: se exige G2** |

**Riesgos que no se aceptan:** R-8 y R-9. Son condiciones de arranque, no riesgos tolerables.

---

## 3. Supuestos operativos y kickoff con talleres

Antes del día 1 se valida con cada taller:

- [ ] Usa WhatsApp para contactar al dueño y tiene el celular en el mostrador.
- [ ] El dueño suele recordar (o puede consultar) el odómetro.
- [ ] Puede capturar VIN o al menos patente + marca/modelo.
- [ ] Entiende que la atención **no se edita después del cierre**.
- [ ] Sabe que el dueño recibe un link/QR y que el taller **no queda como dueño** del vehículo.
- [ ] Tiene el guion de mostrador y el checklist de entrega del link/QR.

Guion mínimo de mostrador: (1) abrir atención con km de ingreso; (2) al cerrar, cargar km de salida y tipo de servicio; (3) entregar el link/QR al dueño; (4) si el dueño no tiene celular, registrar el canal alternativo y avisar a soporte.

---

## 4. Dueño de soporte y horario

| Rol | Persona | Responsabilidad |
|---|---|---|
| Dueño de soporte | `[PENDIENTE APROBACIÓN DEL FUNDADOR]` | Único responsable de triage, SLA y registro |
| Soporte N1 | `[PENDIENTE]` | Recepción, datos mínimos, comunicación con el taller/dueño |
| Backend on-call | `[PENDIENTE]` | Revocación admin, diagnóstico de invites, datos |
| Decisión final | Fundador | Casos R-1/R-8 y excepciones |

- **Canal único:** `[PENDIENTE: email/WhatsApp/número]`. No se atiende soporte por canales informales.
- **Horario propuesto:** días hábiles 9–18 (hora Argentina). Fuera de horario, solo Sev-1 con acuse al día hábil siguiente.
- **Registro obligatorio:** todo contacto entra al log de incidentes (§4.5).

---

## 5. Runbook de soporte

### 5.1 Severidades y SLA (propuestos, requieren aprobación)

| Sev | Ejemplo | Acuse | Contención | Resolución |
|---|---|---|---|---|
| **Sev-1** | Reclamo a nombre equivocado sin resolver; token/PII filtrados; sospecha de fuga cross-tenant | ≤ 2 h hábiles | ≤ 8 h | ≤ 48 h |
| **Sev-2** | Taller no puede operar (invite no llega, error en cierre) | ≤ 1 día hábil | ≤ 1 día | ≤ 3 días |
| **Sev-3** | Consulta, dato a corregir, UX | ≤ 2 días hábiles | — | ≤ 5 días |

**Disputa del dueño real (Compromiso G0):** acuse ≤ 4 h hábiles y **resolución < 48 h**. Si no se puede cumplir, se escala al fundador el mismo día.

### 5.2 Playbooks

#### P-01 Disputa del dueño real (SLA <48 h)

1. **Intake** (datos mínimos, sin más): patente, VIN si lo tiene, nombre y contacto del reclamante, titular que figura, link/token del invite si lo tiene, evidencia (título, cédula, foto del odómetro), fecha y hora.
2. **Triage:** identificar vehículo y titularidad vigente (`vehicle_ownerships` con `ends_at IS NULL`) y qué invite la creó (`acquired_by_claim_invite_id`).
3. **Contención:** si hay daño en curso (datos privados expuestos), el backend on-call revoca el claim con el endpoint admin `POST /api/admin/vehicle-claims/:id/revoke` (permiso `admin.vehicle-claims.manage`, motivo `by_admin`). Registrar quién y cuándo. Verificar en DB el resultado sobre la titularidad.
4. **Verificación:** pedir evidencia a ambas partes. **No** compartir datos de una parte con la otra.
5. **Resolución:** restituir la titularidad correcta. Si hace falta intervención de DB, la hace el backend on-call con acta y backup; **nunca** un `UPDATE` manual sin revisión.
6. **Comunicación:** avisar a ambas partes qué se resolvió y qué sigue.
7. **Registro:** abrir fila en el log (§4.5) con `abierto_en` y `resuelto_en` (base del SLA).
8. **Escalamiento:** a las 24 h sin resolución, avisar al fundador; a las 48 h, incidente Sev-1.

> **Nota técnica:** existe el modelo `VehicleClaimDispute` (`vehicle_claim_disputes`) pero hoy **ningún flujo lo escribe**. Hasta que exista endpoint, el registro oficial de disputas es el log de soporte, no la tabla.

#### P-02 Invite fallido (cierre sin invite)

1. **Detección:** consulta Q5 del doc 10 (episodios `delivered` sin invite asociado) una vez por día + reporte del taller.
2. **Verificación:** confirmar que el episodio está cerrado y revisar logs del listener por `careEpisodeId`.
3. **Alta manual:** crear el invite con `POST /vehicle-claims` desde contexto taller (permisos del taller) o pedirle al taller que lo haga desde la UI. No se reabre el episodio.
4. **Entrega:** confirmar el canal (celular/QR) y avisar al dueño.
5. **Registro:** log con episodio, taller, timestamp de cierre y de alta manual.

#### P-03 Cierre inmutable (error de km/tipo)

1. No se edita ni reabre el episodio (D-176).
2. Se abre **atención nueva** con la corrección y una nota tipo “Corrección de la atención del <fecha>: km/tipo correcto es …”.
3. Se avisa al dueño y, si el error afectó un invite/claim, se escala a P-04.
4. Errores de PII o de titularidad: Sev-1, no se toca la DB sin acta.

#### P-04 Verificación débil / reclamo a nombre equivocado

- Tratar como **Sev-1**: el reclamo es un aviso, no una prueba de identidad.
- Revocar el claim (endpoint admin), comunicar a las partes y re-invitar al dueño correcto.
- Si la titularidad quedó creada, el backend on-call evalúa el handler de revocación antes de cualquier cambio manual.
- Registrar el caso y la evidencia; sirve para el indicador `manual_review`.

#### P-05 Sospecha de fuga cross-tenant

1. **Sev-1 inmediato.** No borrar datos ni “limpiar” logs.
2. Preservar request id, usuario, taller, timestamp y respuesta observada.
3. Avisar al fundador y al backend on-call; no hacer cambios de DB.
4. Contención: revocar sesiones/permisos si aplica; documentar.
5. Post-mortem en 5 días.

#### P-06 `customerId` con fallback

- Si un dueño aparece como “cliente” de un taller o al revés, explicar que es un fallback temporal (cuando no hay titular) y registrarlo.
- **No** se cambian datos de PII ni de titularidad para “arreglarlo” durante el piloto; se resuelve con P1-07.

### 5.3 Escalamiento

Fundador → decisión final en R-1/R-8, alcance y comunicación pública. Backend on-call → revocaciones, DB y diagnóstico. El PM no ejecuta cambios de datos.

### 5.4 Log de incidentes (campos mínimos)

```text
ID | abierto_en | cerrado_en | Sev | Título | Taller | Vehículo (patente) |
Reportado por | Descripción | Invite/Claim ID | Acción tomada | Resultado |
SLA cumplido (S/N) | Escalado a | Evidencia (links) | Notas
```

Planilla sugerida: una pestaña del mismo spreadsheet del doc 10 (§5).

---

## 6. Checklist legal / PII

**Estado:** abierto. Nada de esta sección está aprobado por legal.

### 6.1 Inventario de PII relevante

| Dato | Dónde vive | Para qué | Retención propuesta |
|---|---|---|---|
| Nombre, email, teléfono, credenciales de usuarios | `users`, `user_credentials`, `user_sessions` | Operación y acceso | Mientras exista la cuenta |
| Celular del dueño en invite | `vehicle_claim_invites.owner_phone` | Enviar el link/QR | 12 meses tras expirar/cerrar (`[PROPUESTA]`) |
| IP y user-agent de intentos | `vehicle_claim_attempts.ip`, `user_agent` | Seguridad y antialuso | 12 meses (`[PROPUESTA]`) |
| Evidencia de disputa | `vehicle_claim_disputes.evidence_keys` | Resolver disputa | Hasta resolver + 12 meses (`[PROPUESTA]`) |
| Contacto del dueño registrado por el taller | `vehicle_owner_contacts` | Historial y contacto | Mientras exista el vehículo (`[PROPUESTA]`) |
| Historial de atenciones | `care_episodes`, `service_records`, etc. | Producto (historial) | Mientras exista el vehículo (`[PROPUESTA]`) |
| Log de soporte | Planilla del piloto | Operación y SLA | 12 meses (`[PROPUESTA]`) |

### 6.2 Consentimiento del taller

- [ ] Acuerdo de piloto y términos de tratamiento de datos para el taller.
- [ ] Texto que declare que el taller carga datos de dueños con su consentimiento y base legal.
- [ ] Responsabilidad de cada parte (taller vs. Autentia).
- Aprobación: **Legal `[PENDIENTE]`**.

### 6.3 Aviso al dueño

Debe cubrir, como mínimo: quién trata los datos, finalidad (historial del vehículo), qué se guarda (atención, km, invitación, intentos), retención, derechos y canal de contacto. Dónde se muestra: página de reclamo `/reclamo/[token]` y mensaje del invite. Texto y ubicación: **Legal `[PENDIENTE]`**.

### 6.4 Retención

- Lo de §6.1 es **propuesta del PM**, no una decisión.
- Regla de producto: el historial del vehículo es el producto y se conserva mientras exista el vehículo; datos de seguridad (invites, intentos, disputas) se conservan 12 meses por defecto.
- Borrado/anonimización: proceso, responsable y excepciones: **Legal `[PENDIENTE]`**.

### 6.5 Minimización y manejo

- No pedir más datos que los de §6.1.
- No loggear tokens, credenciales ni PII completa; los tokens de invite se guardan hasheados (`token_hash`).
- No compartir datos entre taller y dueño durante una disputa.
- Acceso a la base: solo backend on-call; consultas de métricas en modo lectura.

### 6.6 Derechos del titular

Pedidos de acceso, rectificación o eliminación: entran por soporte, se registran y escalan al backend on-call. Las capacidades de admin existentes son parciales; lo que no exista se resuelve manualmente con acta, no con `UPDATE` directo.

### 6.7 Aprobaciones pendientes

| Ítem | Aprobador | Estado |
|---|---|---|
| Congelamiento de alcance | Fundador | `[PENDIENTE]` |
| Aceptación de riesgos R-1..R-7 | Fundador | `[PENDIENTE]` |
| Consentimiento del taller y términos | Legal | `[PENDIENTE]` |
| Aviso al dueño | Legal | `[PENDIENTE]` |
| Retención y borrado | Legal | `[PENDIENTE]` |
| Dueño de soporte designado | Fundador | `[PENDIENTE]` |
| SLA y severidades §5.1 | Fundador | `[PENDIENTE]` |

---

## 7. Criterios de salida de G0

- [ ] Alcance §1 congelado y firmado por el fundador.
- [ ] R-1..R-7 aceptados por escrito; R-8 y R-9 cerrados (no aceptados).
- [ ] Dueño de soporte designado y canal único publicado.
- [ ] SLA de disputa <48 h aprobado y playbook P-01 probado con un caso simulado.
- [ ] Playbooks P-02..P-06 revisados por backend on-call.
- [ ] Checklist legal/PII con al menos consentimiento del taller y aviso al dueño aprobados.
- [ ] Kickoff con talleres agendado y guion de mostrador entregado.
- [ ] Log de incidentes y planilla de métricas (doc 10) listos antes del día 1.
