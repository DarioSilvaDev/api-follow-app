# 01 — Modelo de producto: Turnos de taller

> **Proyecto:** Autentia (HCDV) · **Rol:** PM · **Fecha:** 2026-12-12
> **Estado:** propuesta consolidada para revisión humana. **Solo diseño.**
> **Fuentes verificadas:** `prisma/schema.prisma`, `src/modules/maintenance/*`,
> `src/modules/care-episodes/*`, `src/modules/workshops/workshops.constants.ts`,
> `prisma/seed.ts`, `ARCHITECTURE.md`, `DECISION-REGISTER.md` (D-023, D-057, D-087),
> `docs/UNIFIED-BASELINE.md`, `docs/specs/workshop-checkin-flow.md`.
> **Borrador de trabajo:** `drafts/01-product-model.md` (este documento lo reemplaza y
> resuelve contradicciones con 02/03/04/05).

---

## 0. Resumen ejecutivo

- **Turno ≠ Atención.** `Appointment` es una reserva; `CareEpisode` es la atención
  efectivamente iniciada. Un turno puede terminar sin atención (cancelado/no-show) y
  una atención puede existir sin turno (walk-in, D-057).
- **MVP taller-primero.** La agenda la opera el taller. La reserva pública del
  propietario queda para una etapa posterior.
- **Ciclo canónico:** `scheduled` (pendiente) → `confirmed` → `checked_in` →
  `completed`, con `cancelled` y `no_show` terminales. Un turno creado por el taller
  nace `confirmed`. `in_progress` queda legacy de solo lectura. `rescheduled` es un
  evento, no un estado.
- **Agenda por sucursal** como fuente de verdad, con vista consolidada de lectura
  para el owner.
- **Asignación de empleado opcional e informativa** en el MVP.
- **Un servicio primario opcional + motivo libre + duración estimada** en el MVP.
  El catálogo por taller y las líneas múltiples de servicio se postergan.
- **No-show, cancelación y reprogramación manuales con motivo e historial.** Sin
  penalizaciones automáticas hasta tener datos.
- **Email transaccional en MVP**; recordatorios automáticos y WhatsApp, después.

---

## 1. Objetivo y no-objetivos

**Objetivo:** dar al taller una agenda simple y confiable que conecte
**reserva → organización → recepción/check-in → atención → historial del vehículo**,
sin duplicar el ciclo de vida de la atención.

**Objetivos específicos**

1. Registrar un turno por teléfono, WhatsApp o mostrador en segundos.
2. Convertir un turno confirmado en atención mediante check-in, conservando el vínculo.
3. Permitir atender sin turno sin romper el historial.
4. Dar al owner una vista de todas sus sucursales sin mezclar agendas.
5. Registrar cancelaciones, reprogramaciones y no-shows con motivo e historia.
6. Evitar que la información del turno se duplique mutable en la atención.

**No-objetivos del módulo (MVP):** facturación, presupuestos, órdenes de trabajo,
diagnóstico, repuestos, CRM, marketplace, pagos/señas, WhatsApp API, optimización de
capacidad, app móvil nativa y agenda de concesionarias (`Appointment` no tiene
`dealershipId`).

---

## 2. Público objetivo y actores

| Segmento | Necesidad dominante |
|---|---|
| Taller de 1 sucursal, 1–5 personas | No perder turnos, saber quién viene hoy, cero fricción |
| Taller multi-sucursal | Agenda separada por sucursal + vista consolidada |
| Taller grande / red | Capacidad, asignación y métricas (mayormente post-MVP) |
| Propietario del vehículo | Pedir turno, recibir recordatorio, ver qué pasó con su vehículo |
| Concesionaria / service center | Futuro; requiere extensión del modelo |

| Actor | Contexto | Rol en el turno | Permisos actuales |
|---|---|---|---|
| **Recepción (`employee`)** | WORKSHOP | Operador principal: crea, confirma, reprograma, cancela, check-in, no-show | `appointment.create/update/cancel/list/read`, `care-episode.create/list/detail.read` |
| **Mecánico (`mechanic`)** | WORKSHOP | Consulta; puede iniciar/cerrar atención | `appointment.list/read`, `care-episode.create/*` |
| **Owner** | WORKSHOP | Operación + configuración + vista multi-sucursal | Todos los `appointment.*` y `workshop.*` |
| **Propietario del vehículo** | PERSONAL o público | Reserva/consulta (post-MVP) | Sin flujo de reserva hoy |
| **Cliente sin cuenta** | Sin contexto | Contacto que trae el vehículo; puede no tener `User` | No aplica (decisión de identidad, ver 07) |
| **Plataforma / super admin** | PLATFORM | Soporte, no operación | `admin.*` |

> **Distinción:** “cliente” es quien trae el vehículo y da el contacto; “propietario” es
> el titular registrado. No son necesariamente la misma persona.

---

## 3. Casos de uso principales

### CU-01 · Turno telefónico en taller de una sucursal
Recepción busca vehículo por placa, elige fecha/hora disponible, motivo y sucursal,
registra contacto y crea el turno (nace `confirmed`). Excepciones: horario ocupado
(ofrecer alternativas); cliente sin email (sin notificación digital); vehículo
inexistente (derivar a alta/check-in, no simular).

### CU-02 · Recepción y check-in
Llega el vehículo. Recepción busca el turno, verifica vehículo/cliente, registra
odómetro y motivo real, y hace check-in: se crea/vincula el `CareEpisode` en la misma
transacción y el turno pasa a `checked_in`. El episodio es la fuente de verdad de la
atención. Excepciones: llegó tarde (tolerancia); no llegó (no-show); turno de otro
vehículo (corregir antes); ya hay atención abierta (devolverla, no duplicar).

### CU-03 · Walk-in sin turno
Llega un vehículo sin reserva. Si hay capacidad se crea la atención directa
(`appointmentId = null`). Si no, lista de espera o turno para más tarde. El alta del
vehículo la resuelve el check-in existente.

### CU-04 · Taller multi-sucursal con vista centralizada
El owner abre “Hoy en todas”, ve contadores por sucursal y entra al turno. Para mover
un turno entre sucursales en MVP usa **cancelar en origen + crear en destino** con
wizard precargado (no se edita `branchId` de un turno existente).

### CU-05 · Turno pedido por WhatsApp
Recepción transcribe el pedido (mismo CU-01). En MVP el canal es informativo
(`source = phone` + nota, o `whatsapp` si se aprueba el valor). Sin integración
automática.

### CU-06 · Reserva pública del propietario (post-MVP)
Primera iteración recomendada: **solicitud** (sin slot retenido) que la recepción
califica y convierte en turno. La reserva en tiempo real con hold llega cuando exista
identidad de cliente y capacidad publicada.

### CU-07 · No-show, cancelación y reprogramación
Cancelar exige motivo y libera cupo. Reprogramar conserva el mismo turno y registra
antes/después. No-show se marca pasada la tolerancia, libera cupo y no crea atención.
Si ya hubo check-in, no se cancela el episodio (D-023).

### CU-08 · Asignación de mecánico (opcional)
Al crear o editar se asigna un miembro activo del taller. Es informativa: no bloquea
la creación ni cambia la disponibilidad en MVP; sí se advierte si el empleado tiene
otro turno solapado.

---

## 4. Ciclo de vida del turno

### 4.1 Estados canónicos

| Enum | Etiqueta UI | Significado | Quién lo provoca | Sale a |
|---|---|---|---|---|
| `scheduled` | **Pendiente** | Pedido recibido, sin aceptar (legacy o reserva pública futura) | Sistema/recepción | `confirmed`, `cancelled` |
| `confirmed` | **Confirmado** | Aceptado por el taller; ocupa cupo | Recepción/owner (o creación directa) | `checked_in`, `cancelled`, `no_show` |
| `checked_in` | **En taller** | El vehículo llegó; la atención existe | Recepción/mecánico con `care-episode.create` | `completed`, `cancelled` (override) |
| `completed` | **Completado** | La atención vinculada terminó o se cerró administrativamente | Proyección del cierre de atención o staff con override | Final |
| `cancelled` | **Cancelado** | El turno no se usará | Taller (cliente futuro), con motivo | Final |
| `no_show` | **No-show** | Pasó la tolerancia sin check-in | Recepción (job, futuro) | Final |
| `in_progress` | **Legacy** | Valor histórico; no se escribe | Nadie | Se muestra como “En atención (legacy)” |

### 4.2 Transiciones

| Desde | Hacia | Regla |
|---|---|---|
| `scheduled` | `confirmed`, `cancelled` | El taller acepta o rechaza |
| `confirmed` | `checked_in`, `cancelled`, `no_show` | Check-in, cancelación, no-show |
| `checked_in` | `completed`, `cancelled` (solo override) | Cancelar no cancela el episodio (D-023) |
| `completed` / `cancelled` / `no_show` | — | Terminales; se “duplica” si hace falta otro turno |

- `rescheduled` **no es estado**: es evento + fila de historial con horario anterior y
  nuevo; el turno conserva su estado.
- `no_show` es terminal: si el cliente llega después, se atiende como walk-in.
- Antes de marcar no-show, un cliente que llegó tarde puede hacer check-in con
  advertencia, según tolerancia.
- Reabrir un turno no es válido: se crea uno nuevo.

### 4.3 Qué se conserva

El turno no se borra si tiene historia. Se conservan fecha original, fecha nueva,
motivo de cancelación, actor, timestamps, estado final y vínculo a las atenciones.
El historial es append-only (ver 02/03).

---

## 5. Reglas operativas y comerciales

> Son recomendaciones iniciales; los números se confirman con el humano (07).

### 5.1 Confirmación
- Turno creado por el taller: nace `confirmed`.
- Turno público (futuro): nace `scheduled`; el taller confirma o rechaza.
- Auto-confirmación pública: configurable, post-MVP.
- Si un pendiente no expira, bloquea agenda. Post-MVP: `confirmationExpiresAt` o hold.

### 5.2 Cancelación
| Quién | Cuándo | Regla |
|---|---|---|
| Taller | Antes del check-in | Motivo obligatorio; notificar |
| Taller | Después del check-in | Solo `appointment.override`; no cancela el episodio (D-023) |
| Cliente | Hasta X antes (futuro) | Ventana configurable; fuera de ventana se marca “tardía” |
| Cliente | Después de la hora | No aplica: llegó (check-in) o no-show |

Sin multas ni bloqueos en MVP. Cancelar libera cupo en el mismo commit.

### 5.3 Reprogramación
Mismo `Appointment.id`; se libera el horario anterior y se revalida el nuevo. Motivo
obligatorio si lo exige el contrato. Máximo configurable (default 2). No se reprograma
un turno terminal. Si hay atención abierta, se advierte y no se toca la atención.

### 5.4 No-show
Pasada la tolerancia (recomendado 15 min) sin check-in. Manual en MVP, sin
penalización automática. Un turno no-show no se reabre.

### 5.5 Capacidad y superposición
| Concepto | MVP |
|---|---|
| Unidad | Capacidad de vehículos simultáneos por sucursal (entero, default 1) |
| Duración | `durationMinutes` snapshot por turno (default de sucursal + override) |
| Franja | `slotMinutes` de la sucursal (default 30) |
| Sobreturno | **No** en MVP; si el owner lo necesita, `appointment.override` + motivo, post-MVP |
| Mismo vehículo | Prohibido tener dos turnos activos en la misma ventana |
| Mismo empleado | Advertencia, no bloqueo en MVP |
| Pendientes | Ocupan cupo mientras estén dentro de su intervalo; en MVP solo existen legacy (los nuevos son `confirmed`) |
| Check-in | El turno sigue ocupando su intervalo reservado hasta `endsAt`; la estadía física del vehículo pertenece a la atención |

### 5.6 Tardanzas y prioridad
Tolerancia 15 min; dentro de tolerancia se atiende normal; pasada la tolerancia
recepción decide atender o marcar no-show. Sin prioridad automática: el orden es por
horario; el taller puede priorizar manualmente dejando motivo.

### 5.7 Disponibilidad
`Disponibilidad = horario de sucursal − excepciones − bloqueos − turnos activos`,
limitada por capacidad y duración. La consulta es una estimación: la reserva revalida
en transacción (ver 05).

---

## 6. Alcance del MVP

| Capacidad | MVP | Post-MVP |
|---|---|---|
| Crear/editar/reprogramar/cancelar desde el taller | ✅ | |
| Agenda por sucursal + vista consolidada de lectura | ✅ | |
| Turno con vehículo, cliente, motivo, fecha, sucursal, empleado opcional | ✅ | |
| Estado canónico + transiciones + historial append-only | ✅ | |
| Duración y fin del turno; capacidad simple configurable | ✅ | |
| Check-in que vincula turno → atención | ✅ | |
| Walk-in sin turno | ✅ | |
| No-show y cancelación manuales con motivo | ✅ | |
| Horario semanal multi-intervalo + excepciones + timezone de sucursal | ✅ | |
| Email transaccional de confirmación/cancelación/reprogramación | ✅ | |
| Vista Día + Listado + Detalle + Wizard | ✅ | |
| Capacidad con recursos (boxes/elevadores) | | ✅ |
| Catálogo de servicios del taller con duración/precio | | ✅ |
| Reserva pública (solicitud y luego hold + confirmación) | | ✅ |
| Recordatorios automáticos 24 h / 2 h | | ✅ (requiere scheduler durable) |
| WhatsApp Business API | | Futuro |
| Agenda por mecánico con disponibilidad propia | | ✅ |
| Métricas y dashboard de agenda | | ✅ |
| Lista de espera, seña/pago online, calendarios externos, concesionarias | | Futuro |

**Criterio de corte:** MVP = journey completo del taller (crear → recibir → atender →
historial) sin infraestructura nueva de jobs, identidad pública ni recursos.

---

## 7. Experiencia (alto nivel)

**Cliente:** en MVP llama o escribe; el taller carga el turno. Recibe email si dejó
uno. No necesita cuenta. Post-MVP: reserva pública, recordatorios y autogestión.

**Recepción:** agenda del día por sucursal, acciones rápidas (confirmar, check-in,
no-show, reprogramar), creación en ≤3 pasos y ≤4 campos obligatorios, check-in en un
paso desde el turno.

**Owner:** configura horarios, excepciones, capacidad, duración y ventanas por
sucursal; ve consolidado y contadores; gestiona miembros.

**Mecánico:** ve turnos del día/asignados (lectura) e inicia/cierra la atención.

---

## 8. Métricas de producto

| Métrica | Fórmula | Para qué |
|---|---|---|
| Ocupación | turnos activos / cupos ofrecidos | Capacidad y horarios |
| No-show rate | `no_show / (confirmed + checked_in + completed + no_show)` | Recordatorios y políticas |
| Tasa de cancelación | `cancelled / total` | Calidad del turno |
| Cancelación tardía | tardíos / cancelados | Política de ventana |
| Conversión turno→atención | turnos con episodio / turnos confirmados | Valor real del turno |
| Lead time | mediana(`scheduledFor − createdAt`) | Capacidad y expectativa |
| Tiempo de confirmación | mediana(`confirmedAt − createdAt`) | Solo con reserva pública |
| Reprogramaciones por turno | promedio | Fricción operativa |
| Duración real vs. estimada | `closedAt − checkedInAt` vs duración | Calibrar franjas |
| Walk-in share | episodios sin turno / episodios | Peso de la reserva |
| Reincidencia | clientes con ≥2 turnos / clientes | Relación |
| Adopción | talleres con ≥N turnos/mes / activos | Producto usado |

Metas numéricas: recién con 4–8 semanas de datos.

---

## 9. Turno y Atención: reglas de convivencia

| # | Regla | Razón |
|---|---|---|
| R1 | Un turno puede originar **N atenciones históricas**, pero **máximo una abierta** a la vez | Reingresos/garantías sin duplicar atención simultánea |
| R2 | Toda atención puede existir **sin** turno | Walk-in, D-057 |
| R3 | Un turno con atención iniciada no se cancela para borrar la atención | D-023 |
| R4 | La atención **no se crea automáticamente** por tener turno | Requiere check-in físico |
| R5 | El cierre de la atención no borra el turno; el turno se proyecta a `completed` | Historia de agenda |
| R6 | No se copia el estado de uno al otro | Evita ciclos contradictorios |
| R7 | Los datos mutables tienen un solo dueño | Evita doble fuente de verdad |
| R8 | Un turno sin atención **no** aparece como servicio en la timeline del vehículo | La timeline se construye con atenciones |

**Dueño de cada dato:** vehículo/taller/sucursal → referencia compartida; contacto del
cliente → turno; fecha reservada → turno (la atención usa `checkedInAt`); motivo →
turno (precarga editable de `customerComplaint`); odómetro → turno solo estimado;
`mileageIn/Out` → atención; empleado asignado → turno; servicios realizados → atención;
estado de atención → atención.

---

## 10. Respuesta a las 6 hipótesis del humano

| # | Hipótesis | Recomendación | Por qué |
|---|---|---|---|
| 1 | Turnos del taller + reserva pública | **Solo taller en MVP**; pública post-MVP | Identidad de cliente, capacidad publicada y anti-abuso no están maduras |
| 2 | Confirmación automática vs aprobación | **Taller: confirmado al crear. Público: pendiente con aprobación.** Auto-confirmación pública configurable después | Protege la agenda sin frenar el mostrador |
| 3 | Agenda por sucursal + vista central | **Sí**: agenda operativa por sucursal; consolidado de lectura para owner | Horarios, feriados y capacidad son por sucursal |
| 4 | Asignación de empleado | **Opcional e informativa en MVP** | Bajo costo, alto valor operativo; no obliga a talleres chicos |
| 5 | Catálogo de servicios | **No en MVP**: motivo libre + servicio global opcional + duración snapshot | El catálogo por taller es un subsistema; la atención ya registra los servicios realizados |
| 6 | No-show / cancelaciones / métricas | **No-show manual, cancelación y reprogramación con motivo e historial**; métricas básicas después | Sin datos no se fijan políticas; historial es requisito desde el día 1 |

---

## 11. Decisiones abiertas para el humano

Ver detalle completo, alternativas y recomendación en `07-DECISION-LOG.md`.
Las principales:

1. **H-01** Aprobar el ciclo canónico y qué hacer con los turnos legacy `scheduled`.
2. **H-02** Identidad del cliente del turno (`customerId` actual guarda al recepcionista).
3. **H-03** Capacidad: ¿se enforcea en MVP? ¿quién la configura?
4. **H-04** Duración: default por sucursal + override, o por servicio.
5. **H-05** Permisos: mantener 5 + `override`, ¿y no-show?
6. **H-06** Reserva pública: momento, modelo (solicitud vs hold) e identidad.
7. **H-07** Horarios multi-intervalo: ¿MVP con editor de lista?
8. **H-08** D-023: cancelación después del check-in.
9. **H-09** Primer turno de un vehículo nuevo: ¿lookup por placa o exigir asociación?
10. **H-10** Zona horaria: ubicación y quién la edita.

---

## Anexo · Glosario

| Término | Definición |
|---|---|
| Turno / Appointment | Reserva o intención de atención en una sucursal y fecha |
| Atención / CareEpisode | Atención efectivamente iniciada sobre un vehículo |
| Check-in | Ingreso del vehículo; crea/vincula la atención |
| Walk-in | Atención sin turno previo |
| No-show | Turno no presentado dentro de la tolerancia |
| Cupo / capacidad | Vehículos que una sucursal puede atender simultáneamente |
| Sobreturno | Turno que excede la capacidad, autorizado |
| Reprogramación | Cambio de fecha/hora conservando el turno y su historial |
| Franja | Bloque de tiempo usado para agendar |
| Cliente | Quien trae el vehículo y da el contacto |
| Propietario | Titular registrado del vehículo |
