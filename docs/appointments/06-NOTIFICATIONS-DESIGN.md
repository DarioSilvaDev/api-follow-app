# 06 — Notificaciones de turnos

> **Roles:** PM + TL Backend · **Fecha:** 2026-12-12 · **Estado:** propuesta consolidada
> **Depende de:** `01-PRODUCT-MODEL.md`, `02-DOMAIN-DESIGN.md`
> **Contexto verificado:** D-087 (email solamente en MVP); infraestructura `common/mail` +
> módulo `email-delivery` con `EmailMessage` y webhooks; no hay centro de notificaciones ni
> jobs durables; `EventEmitter2` es in-process.

---

## 1. Objetivo y principios

Que cliente y taller reciban información accionable del turno en el momento correcto,
sin spam y sin duplicar las notificaciones de la atención.

| # | Principio |
|---|---|
| N1 | Solo lo accionable: cada aviso informa un cambio o pide una acción |
| N2 | Transaccional ≠ promocional: confirmaciones y cancelaciones no se desactivan; recordatorios sí |
| N3 | El turno es dueño de sus avisos; la atención tiene los suyos |
| N4 | Email primero (D-087); in-app es pasivo; WhatsApp se evalúa después |
| N5 | Idempotencia: un evento no genera dos envíos iguales |
| N6 | No bloquear la operación: se emite después del commit; un fallo de envío no revierte el turno |
| N7 | Fechas y silencios en la zona del destinatario/sucursal |

**Alcance de garantía:** best-effort. `EventEmitter2` no es durable. El estado del envío
se consulta en `EmailMessage`; la recepción puede avisar por teléfono si falla.

---

## 2. Eventos canónicos que notifican

Catálogo único (los templates derivan de estos eventos; no crear eventos paralelos):

| Evento | Disparador | Destinatario | Canal MVP | Prioridad |
|---|---|---|---|---|
| `appointment.created` | Turno creado por taller (si el cliente tiene email) | Cliente | Email | Alta |
| `appointment.confirmed` | Turno aceptado (público) o creado confirmado | Cliente | Email | Alta |
| `appointment.rescheduled` | Cambio de fecha/hora | Cliente (+ asignado) | Email | Alta |
| `appointment.cancelled` | Cancelación (payload `cancelledBy: workshop \| customer`) | Cliente / taller | Email | Alta |
| `appointment.no_show` | Marcado no-show | Cliente (informativo) | Email | Baja |
| `appointment.checked_in` | Check-in | Cliente (opcional) / mecánico | In-app futuro | Baja |
| `appointment.assigned` | Se asigna mecánico | Mecánico | In-app futuro / email | Baja |
| `appointment.reminder_24h` / `_2h` | 24 h / 2 h antes | Cliente | Email (post-MVP) | Media |
| `appointment.requested` | Solicitud pública (futuro) | Taller + acuse al cliente | Email | Alta |
| `appointment.waitlist_slot` | Se libera cupo (futuro) | Lista de espera | Email | Media |

**Regla anti-duplicado:** si el turno nace `confirmed`, se envía **un solo** email de
confirmación (no `created` + `confirmed`). `appointment.created` y
`appointment.confirmed` comparten template cuando ocurren en la misma transición.

**Frontera con Atención:** `care-episode.closed`, `care-episode.rejected` y
`care-episode.verified` pertenecen al módulo de atenciones. Si el cierre proyecta el
turno a `completed`, eso es lógica de turno, no un segundo email.

---

## 3. Canales

| Canal | Estado | Veredicto |
|---|---|---|
| **Email** | Implementado (`common/mail`, `email-delivery`, `EmailMessage`, webhooks) | **MVP** |
| **In-app** | No hay centro de notificaciones | Post-MVP |
| **WhatsApp** | No integrado | Post-MVP / piloto |
| **SMS / push** | No integrado / sin app | Descartados |

**WhatsApp:** alto valor en Argentina, pero exige número verificado, BSP, templates
aprobados, opt-in, webhooks, costos por conversación y compliance. No entra al MVP.
Si se pilota: solo confirmaciones/recordatorios, opt-in explícito y email como fallback.

---

## 4. Plantillas

| Template | Asunto | Contenido mínimo |
|---|---|---|
| `appointment-confirmed` | “Tu turno en {taller} quedó confirmado” | Fecha/hora local, sucursal + dirección, vehículo (placa), motivo, teléfono del taller |
| `appointment-rescheduled` | “Cambió tu turno en {taller}” | Horario anterior → nuevo, motivo, CTA |
| `appointment-cancelled` | “Tu turno en {taller} fue cancelado” | Fecha original, motivo, CTA a llamar/reprogramar |
| `appointment-reminder-24h` | “Mañana tenés turno en {taller}” | Fecha/hora, sucursal, qué traer |
| `appointment-reminder-2h` | “Hoy a las {hora} tenés turno” | Fecha/hora, sucursal |
| `appointment-no-show` | “No registramos tu llegada” | Fecha, teléfono para reprogramar |

Reglas: fechas en zona de la sucursal; español `es-AR` en MVP; sin notas internas ni
PII innecesaria; el email del cliente se enmascara en logs; `User.language` habilita
i18n futura.

---

## 5. Recordatorios (post-MVP)

- 24 h y 2 h antes, configurables por sucursal.
- Solo si el turno está `confirmed` o `scheduled`; nunca si terminal o no-show.
- Al reprogramar/cancelar se cancelan los pendientes.
- Idempotencia por `appointmentId + tipo + ventana`.
- Ventana de silencio recomendada: 21:00–08:00 hora de sucursal; se envía al abrir.
- **Dependencia dura:** requieren scheduler durable (hoy no existe). Sin eso, no se
  prometen recordatorios.

---

## 6. Preferencias

| Preferencia | Regla |
|---|---|
| Confirmaciones/cancelaciones | Transaccionales: siempre al cliente |
| Recordatorios | Opt-out simple; default opt-in con email |
| Canal | Email; WhatsApp solo con opt-in explícito (futuro) |
| Taller | Email de la sucursal o recepción configurable |
| Mecánico | In-app por defecto; email solo si se asigna turno |
| Idioma | `User.language`; templates `es-AR` en MVP |
| Zona horaria | Cliente: `User.timezone`; agenda: `WorkshopBranch.timezone` |

**Brecha:** no existe modelo de preferencias de notificación. En MVP se aplican reglas
fijas; persistirlas es post-MVP.

---

## 7. Entrega, reintentos e idempotencia

- **Registro:** cada envío en `EmailMessage` (proveedor, template, destinatario
  enmascarado, estado, intentos, error, contexto por ids). Recomendación: agregar
  `appointmentId` (sin FK, convención de context ids) e índice `(appointmentId, createdAt)`
  para trazabilidad desde el detalle del turno.
- **Idempotencia:** clave lógica `appointmentId + tipo + ventana`; si ya fue aceptado,
  no se reenvía. Post-MVP: `notificationKey` único.
- **Reintentos:** solo errores transitorios (timeout, 5xx), backoff acotado. Rebote
  permanente no se reintenta; se marca email inválido.
- **Estados del proveedor:** `accepted → delivered | delayed | bounced | complained | suppressed | provider_failed | send_failed`.
- **Fallback:** si el email falla, el turno sigue válido; se muestra el error en el
  detalle y la recepción puede llamar.
- **No bloquear:** el evento se emite después de persistir; el envío es asíncrono
  respecto de la transacción.

---

## 8. Alcance MVP vs. futuro

| Capacidad | MVP | Post | Futuro |
|---|---|---|---|
| Email de confirmación al crear turno | ✅ | | |
| Email de cancelación (taller) | ✅ | | |
| Email de reprogramación | ✅ | | |
| Estado del email + reenvío manual en el detalle | ✅ | | |
| Recordatorios 24 h / 2 h | | ✅ | |
| Email de no-show / aviso al mecánico | | ✅ | |
| Preferencias por usuario/sucursal | | ✅ | |
| Centro in-app, lista de espera, confirmación desde email | | ✅ | |
| WhatsApp opt-in | | | ✅ |
| i18n | | ✅ | |

**Corte:** el MVP notifica solo los cambios que el taller provoca y el cliente necesita
saber. Recordatorios y mensajería bidireccional requieren infraestructura inexistente.

---

## 9. Métricas

Tasa de entrega por template · tasa de rebote · apertura (si el proveedor la expone, no
confiable) · efectividad de recordatorios (no-show con vs. sin) · opt-out · fallback
manual (turnos con email fallido donde la recepción llamó).

---

## 10. Preguntas abiertas

1. ¿Quién paga y opera WhatsApp y en qué países se pilota?
2. ¿Recordatorios opt-in u opt-out?
3. ¿Se avisa al mecánico por email o solo in-app?
4. ¿La recepción puede reenviar una notificación manualmente en MVP?
5. ¿Qué retención aplica a los metadatos de emails de turno?
