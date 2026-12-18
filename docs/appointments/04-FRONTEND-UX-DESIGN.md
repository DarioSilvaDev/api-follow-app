# 04 — Diseño Frontend/UX: Turnos del taller

> **Rol:** TL Frontend · **Fecha:** 2026-12-12 · **Estado:** propuesta consolidada
> **Alcance:** arquitectura de información, flujos, wireframes conceptuales y criterios de
> éxito. **No implementa componentes.**
> **Nota de repositorio:** este workspace es el backend (`api-follow-app`); el frontend
> (`web-follow-app`, Next.js) no está aquí. Los nombres de componentes y rutas son
> conceptuales y deben verificarse en el repo de frontend.
> **Borrador de trabajo:** `drafts/04-frontend-ux-design.draft.md` y
> `drafts/review-tlfront.md`.

---

## 1. Principios de UX

1. **El turno es una promesa de tiempo, no un formulario.** La agenda responde “¿qué pasa
   ahora?” antes que “¿cómo cargo datos?”.
2. **La sucursal activa es contexto, no un filtro escondido.** El usuario nunca duda dónde
   opera.
3. **Mínimo obligatorio, resto después.** Crear un turno no exige datos que el taller no
   tiene en ese momento.
4. **Estado con texto + ícono, nunca solo color.**
5. **Acciones según capacidad (`can()`), no según rol.**
6. **El frontend no es la autoridad:** si no hay permiso, la UI lo explica; el backend
   sigue rechazando.
7. **Una acción primaria por pantalla.**
8. **Turno ≠ Atención.** Nunca mezclar ambos conceptos en el mismo chip.
9. **Mobile-first para recepción.** Mostrador con una mano ocupada.
10. **Progresivo, no desechable:** la vista simple de un taller chico escala a
    multi-sucursal sin rediseño.
11. **Optimistic solo con rollback:** nunca para crear, cancelar o reprogramar.

### Los 5 segundos de la recepción

Sin un clic: **sucursal y fecha** · hora actual y próximo turno · hora + placa + cliente ·
estado del turno · motivo/servicio · empleado asignado o “Sin asignar” · acción primaria
del próximo turno.

Contadores útiles: `Hoy: 12 turnos · 3 en taller · 2 sin asignar · 1 no-show`.

Jerarquía: **tarjeta** (hora, placa, estado, acción) → **detalle** (cliente, vehículo,
motivo, asignado, sucursal) → **contexto** (teléfono, odómetro, notas, atención, historial).

### Lenguaje

“Turno” en el panel del taller; “Reserva” solo en la experiencia pública. “Atención” =
`CareEpisode`. “Check-in” = inicio de atención. “Recepcionista” es la etiqueta UI de
`employee`; el código sigue usando `employee`. Fechas `dd/mm/aaaa` en UI, `YYYY-MM-DD` en
URL, horas 24 h, timezone visible cuando sea ambiguo.

---

## 2. Navegación

```text
WORKSHOP
└─ Operación
   ├─ Agenda de turnos          ← este documento
   ├─ Atenciones                (check-in, lista, detalle, cierre)
   └─ Vehículos / clientes      (consulta)
└─ Configuración
   ├─ Sucursales
   ├─ Miembros y roles
   ├─ Agenda y disponibilidad   ← este documento
   └─ Suscripción y facturación
```

Agenda y Atenciones son hermanas, no anidadas. La agenda lleva a “Iniciar atención”, pero
el detalle de la atención vive en Atenciones.

**Rutas conceptuales:**

```text
/workshop/appointments                      Agenda (default Día)
/workshop/appointments?view=day|week|list   Vistas
/workshop/appointments?date=YYYY-MM-DD&branch=<uuid>&member=<uuid>&status=...
/workshop/appointments/[id]                 Detalle
/workshop/appointments/new                  Alta (drawer/wizard)
/workshop/settings/agenda                   Horarios, excepciones, capacidad
/atenciones/nueva?appointmentId=...         Check-in desde turno
```

Toda vista es compartible y recargable desde URL.

**Permisos de navegación:** sin `appointment.list` no aparece Agenda; sin `appointment.read`
no se abre el detalle; sin `appointment.create` no se muestra “Nuevo turno”; sin
`appointment.update` no se muestran Confirmar/Reprogramar/No-show; sin `appointment.cancel`
no se muestra Cancelar; sin `care-episode.create` no se muestra “Iniciar atención”; sin
`workshop.hours.set` la configuración es de solo lectura.

---

## 3. Vistas

| Vista | Uso | Quién | Prioridad |
|---|---|---|---|
| **Día** | Operación del mostrador | Todos | **MVP · principal** |
| **Listado** | Buscar, móvil, próximos | Todos | **MVP** |
| **Detalle** | Gestionar un turno | Todos | **MVP** |
| **Wizard** | Crear/editar | Recepción/owner | **MVP** |
| **Empleado como filtro/lane** | Derivar trabajo | Owner/recepción | **MVP** |
| **Sucursal como filtro** | Operar por sede | Multi-sucursal | **MVP** |
| **Consolidada “Hoy en todas”** | Ver todo el negocio (lectura) | Owner | **MVP+1** |
| **Semana** | Planificación | Owner/recepción | **MVP+1** |
| **Mes** | Overview | Owner | **Post** |
| **Vista dedicada por empleado** | Agenda propia | Owner/mecánico | **Post** |
| **Drag & drop** | Mover turnos | Recepción | **Post** (nunca único mecanismo) |

**Por qué Día es la principal:** la recepción trabaja en tiempo presente; el taller chico
tiene pocos turnos por día; una grilla semanal en un teléfono es ilegible; la vista diaria
escala a multi-sucursal cambiando solo el contexto.

Reglas:
- **Día:** encabezado con fecha, `‹ Hoy ›`, selector de sucursal y “Nuevo”. Línea de “ahora”.
  Lista cronológica en mobile; grilla por hora en desktop/tablet. Turnos fuera de la grilla
  van a “Fuera de horario”, nunca se ocultan. Acciones rápidas por tarjeta.
- **Semana:** 7 columnas; tarjeta compacta (hora, placa, estado, iniciales). Click abre panel
  lateral; click en hueco crea con fecha/hora precargadas. En mobile se transforma en lista
  por día. “Mover” por formulario, no drag en MVP.
- **Listado:** filtros sucursal/empleado/estado/rango/texto; columnas fecha, vehículo,
  cliente, sucursal, asignado, estado, acciones; paginación del backend.
- **Mes:** solo puntos/contadores por día; click abre Día. Post.
- **Consolidada:** listado “Hoy en todas” agrupado por sucursal con contadores del servidor
  y chip de sucursal. **No** se crea desde “Todas”: crear exige sucursal concreta. Grilla
  semanal consolidada: Post.

---

## 4. Escenarios

| Escenario | Qué ve / qué hace |
|---|---|
| **1 sucursal, pocos empleados** | Agenda Día completa, sin selector de sucursal (solo etiqueta), sin lanes. Prioridad: velocidad y pocos clics |
| **Multi-sucursal** | Sucursal activa en el header; filtros; contadores por sucursal en consolidada. Opera en la activa; consulta otras. No se crea desde “Todas” |
| **Miembro solo-lectura (mechanic)** | Agenda, listado y detalle. No ve crear/confirmar/reprogramar/cancelar/no-show. Puede “Iniciar atención” **solo si** tiene `care-episode.create` |
| **Recepcionista (employee)** | Opera la agenda completa. No administra horarios ni miembros. Asigna empleado si `appointment.update` |
| **Owner** | Default Día en la sucursal activa; consolidada de lectura; salta de sucursal; configura agenda |

**Matriz de referencia (seed actual):**

| Capacidad | Owner | Recepcionista | Mecánico |
|---|---|---|---|
| `appointment.list/read` | ✅ | ✅ | ✅ |
| `appointment.create/update/cancel` | ✅ | ✅ | ❌ |
| `care-episode.create` | ✅ | ✅ | ✅ |
| `workshop.hours.set` | ✅ | ❌ | ❌ |

La UI siempre evalúa la lista de permisos de `/auth/me`, nunca el nombre del rol.

---

## 5. Creación manual rápida

Objetivo: **menos de 60 segundos** cuando el vehículo y el cliente ya existen.

**Puntos de entrada:** botón “Nuevo turno”, click en hueco de la grilla (precarga fecha y
hora), atajo `N`, desde vehículo/cliente existente.

**Estructura:** 3 pasos en mobile, un drawer en desktop.

```text
(1) Cliente y vehículo  →  (2) Servicio, fecha y hora  →  (3) Confirmar
```

Máximo **4 campos obligatorios** y **3 pantallas**.

### Paso 1 · Cliente y vehículo
- Búsqueda primaria por **placa** normalizada (`trim().toUpperCase()`), debounce 300 ms.
- Búsqueda secundaria: nombre/VIN. **Teléfono solo si el backend lo expone** (hoy no hay
  contrato de búsqueda por teléfono).
- Resultado: placa, marca/modelo, dueño, teléfono enmascarado, última visita.
- Un click selecciona vehículo **y** cliente.
- Si falla la red: “Reintentar”; **no** ofrecer “crear vehículo” desde el turno.
- Si el vehículo no existe: ofrecer **“Iniciar atención sin turno”** (walk-in), no un alta simulada.
- Si falta `customerId`: bloquear con explicación honesta, no fallar en el submit.

### Paso 2 · Servicio, fecha y hora
- Motivo obligatorio (200), con typeahead de `ServiceType` que **rellena** el motivo (no
  inventa `serviceTypeId` si el contrato no lo expone).
- Descripción/notas internas opcional.
- Duración: se muestra la del servidor; no prometer 60 min si la grilla es de 30.
- Tira de 14 días + date picker; default hoy si hay slots futuros, si no próximo día hábil.
- Chip “Cerrado” en feriados/excepciones con próximo horario disponible.
- Slots agrupados Mañana/Tarde con estado: libre, ocupado, pasado, cerrado, fuera de horario.
- Si cruza el cierre: advertencia. Si el empleado tiene otro turno: advertencia, no bloqueo.
- Asignación opcional: default “Sin asignar”; select de miembros activos; “Asignarme a mí”.

### Paso 3 · Confirmación
Resumen (fecha, sucursal, servicio, duración, vehículo, cliente, asignado), aviso de
conflicto si existe, botones “Volver” / “Crear turno”. Al crear: toast “Turno confirmado”
+ “Ver turno” / “Crear otro”. Doble submit deshabilitado. Sin checkbox de WhatsApp que
parezca automático: si existe enlace `wa.me`, se aclara que es manual.

### Obligatorio vs. completable después

| Campo | Obligatorio | Después |
|---|---|---|
| Sucursal concreta | Sí | No |
| Vehículo | Sí | No |
| Cliente | Sí (semántica pendiente) | No |
| Fecha/hora | Sí | Reprogramable |
| Motivo | Sí | Editable |
| Empleado asignado | No | Sí |
| Descripción/notas | No | Sí |
| Odómetro | No | En check-in |
| Servicio del catálogo / duración | No | Sí |

### Overbooking
**Fuera del MVP.** Sin modelo de capacidad visible, un botón de sobreturno es una promesa
vacía. Si el owner lo necesita, post-MVP: `appointment.override` + motivo + confirmación
explícita + banner de conflicto. Nunca para recepcionistas sin permiso.

### Éxito, errores y borrador
Éxito: toast + refetch del rango visible. Validación: conservar datos y marcar campos.
Red: conservar borrador y “Reintentar”. Slot ocupado (409): conservar formulario, marcar
horario, sugerir 3 alternativas. Salir con cambios: confirmar descarte.

---

## 6. Reprogramación, cancelación y no-show

**Reprogramar**
- Panel con resumen actual y slot picker que resalta el horario actual.
- Nueva fecha/hora, empleado opcional, motivo (obligatorio si el contrato lo exige).
- Conserva el mismo `Appointment.id`; no crea otro turno.
- Si hay atención abierta: “Este turno ya tiene una atención abierta; reprogramar no cambia la atención”.
- No se reprograma un turno terminal: “Duplicar” crea uno nuevo.
- En `checked_in`: restringido; primero se gestiona la atención.
- Staff sin cutoff duro, con advertencia si faltan menos de 2 h.
- Si el backend devuelve conflicto de versión: diálogo con “Ver versión actual” / “Reintentar mis cambios”. Nunca sobrescribir silenciosamente.

**Cancelar**
- Diálogo con turno, fecha, sucursal y vehículo.
- **Motivo obligatorio** (catálogo + “Otro”): cliente canceló, no pudo asistir, duplicado, error de carga, sucursal cerrada, otro.
- Advertencia si es hoy o dentro de las próximas 2 h.
- Si hay atención abierta: advertencia fuerte de que **no** se cancela con el turno; cancelar el turno requiere `override`.
- Sin undo: después se ofrece “Duplicar turno”. No se promete notificación automática si el canal no existe.

**No-show**
- Visible después de `scheduledFor + tolerancia` (15 min sugeridos).
- Confirmación simple; motivo opcional (si el modelo lo guarda).
- Terminal en MVP. Si el cliente llega tarde: check-in con advertencia (antes de marcar) o walk-in (después de marcado).
- No se permite no-show desde `checked_in`.

**Transferencia entre sucursales (MVP):** “Mover a otra sucursal” = wizard precargado que
**cancela en origen y crea en destino** (el backend no permite mutar `branchId`). Post-MVP:
transferencia real conservando ID si el dominio la incorpora. Nunca mover un turno con
atención abierta.

**Acciones masivas:** Post. Si se hace, listar turnos afectados y exigir confirmación
explícita; nunca cancelar en silencio al cambiar un horario.

---

## 7. Estados en la UI

| Estado canónico | Chip | Acción primaria | Otras acciones |
|---|---|---|---|
| `scheduled` | **Pendiente** | Confirmar | Reprogramar, Cancelar |
| `confirmed` | **Confirmado** | Iniciar atención | Reprogramar, Cancelar, No-show (si pasó) |
| `checked_in` | **En taller** | Ver atención | Cancelar solo con override |
| `completed` | **Completado** | Ver atención | Duplicar |
| `cancelled` | **Cancelado** | Duplicar | Ver motivo |
| `no_show` | **No-show** | Duplicar | Ver detalle |
| `in_progress` (legacy) | **En atención (legacy)** | Ver atención | No escribir transiciones nuevas |

- Un turno creado por recepción nace **Confirmado**: no mostrar un paso “Confirmar” en el camino normal.
- Si hay atención abierta, mostrar un segundo chip “Atención abierta” claramente distinto del estado del turno.
- `checked_in` reemplaza a `in_progress`; no mostrar dos chips para lo mismo.
- Acción sin permiso: no se muestra la acción, salvo que sea clave explicar el flujo (ej.
  “Iniciar atención” sin `care-episode.create` → texto “Pedile a recepción que inicie la atención”).
- Confirmar es un clic con undo por toast; cancelar y reprogramar son pesimistas.

---

## 8. Configuración de disponibilidad

```text
Configuración › Agenda y disponibilidad
[Horarios] [Excepciones] [Capacidad] [Bloqueos (post)]
Sucursal: [Centro ▼]   (si hay más de una)
```

| Concepto | Hoy | UX objetivo | Gap |
|---|---|---|---|
| Horario semanal | `BusinessHour`, 1 fila por weekday | Lista de intervalos por día | Multi-intervalo requiere schema |
| Excepción | `BusinessHourException` por fecha | Alta/edición/lista | **No hay endpoints hoy** |
| Bloqueo parcial | No existe | Post | Modelo |
| Capacidad | No existe | Campo entero + duración default | Modelo |
| Timezone | No está en sucursal | Mostrar y editar IANA | Modelo |

**Horario semanal:** 7 filas con toggle Abierto/Cerrado y lista de intervalos (“+ Agregar
intervalo” si se aprueba multi-intervalo). Copiar a todos los días hábiles. Mostrar zona
horaria activa. Validaciones: ambos horarios si está abierto; `desde < hasta`; advertencia
si se cierra un día con turnos futuros (lista de afectados); una excepción no se pisa con
el horario semanal (explicarlo).

**Excepciones:** lista de próximas; alta fecha + Cerrado / Horario especial + horas +
motivo; editar/eliminar solo futuras; “3 turnos afectados” con link para resolverlos.

**Capacidad:** entero por sucursal y duración default. Si la UI no entra en MVP, no se
enforcea un default invisible: se muestra el valor del servidor y se permite editarlo desde Sucursales.

**Permisos:** ver horarios con `appointment.list/read` (mínimo); editar con
`workshop.hours.set`; crear/editar sucursales con `workshop.*`.

Si el endpoint no existe, mostrar la pestaña en solo lectura “Próximamente” o no mostrarla.
**No crear formularios muertos.**

---

## 9. Selección de sucursal y empleado

- **Sucursal activa:** parte del contexto WORKSHOP (header). **Filtro de agenda:** la misma
  sucursal o “Todas” en modo lectura consolidada. Regla de oro: no hay dos selectores de
  sucursal independientes en la misma pantalla.
- 1 sucursal: etiqueta, no selector. Varias: selector; default `defaultBranchId` del
  miembro si existe. Sucursal inactiva: chip “Inactiva”, no se crea turno.
- “Todas”: solo owner/lectura; cada fila muestra sucursal; crear exige elegir una.
- El backend hoy autoriza workshop-wide: **la UI no debe insinuar** que un recepcionista “solo ve su sucursal” si no se enforça.
- **Empleado asignado:** opcional, miembros activos, default “Sin asignar”, “Asignarme a mí”.
  Se puede asignar a alguien sin permiso de escritura (es trabajo, no autorización). Si está
  inactivo, no se ofrece para nuevos turnos; los históricos conservan el nombre.
- **Conflicto de asignación:** chip `⚠ 2 turnos a las 09:00`; no bloquear (soft en MVP).

---

## 10. Turno → Atención

**Entrada:** detalle del turno → “Iniciar atención” (si `care-episode.create` y estado
`scheduled`/`confirmed`), o acción rápida en la tarjeta. Lleva a
`/atenciones/nueva?appointmentId=...` o abre el panel de check-in existente.

**Precarga:**

| Origen (`Appointment`) | Destino (`CareEpisode`) | Regla |
|---|---|---|
| `vehicleId` | `vehicleId` | Fijo |
| Contacto del cliente | Contacto del propietario | Enmascarado; editable si el flujo lo permite |
| `branchId` | `branchId` | Fijo |
| `id` | `appointmentId` | Vínculo |
| `reason` | `customerComplaint` | Precargado y editable (confirmar mapeo) |
| `description` | `internalNotes` | Precargado y editable; no exponer al cliente |
| `mileageAtAppointment` | `mileageIn` | Precargado y editable; el real es del check-in |
| `assignedToMemberId` | Informativo | `createdByMemberId` es quien hace check-in |
| `scheduledFor` | Referencia | Informativo |

**El taller completa:** odómetro de ingreso (o “no legible” + motivo + foto), fotos de
ingreso (recomendadas, obligatorias solo si el odómetro es ilegible), tipos de atención
(opcionales al ingreso, obligatorios al cierre), notas/diagnóstico inicial y confirmación
del vehículo. No se pide de nuevo marca/modelo/placa.

**Resultado:** `CareEpisode` creado (`open`), toast y navegación al detalle de la atención.
El turno pasa a `checked_in` en la misma transacción. Si el check-in falla, el turno queda
como estaba y se permite reintentar. Si ya hay atención abierta: “Atención en curso” con
link, sin crear otra.

**Walk-in vs. turno:** “Nuevo turno” = agenda; “Atención directa” = check-in sin turno. Botones
visualmente separados. Para vehículo no registrado, el camino correcto es atención directa.

**Casos borde:** turno cancelado/no-show sin CTA; completado solo “ver”; sucursal inactiva
bloquea con mensaje; sin permiso se oculta el CTA y se explica; odómetro regresivo usa el
modal existente; VIN incompatible 409 conservando datos; storage caído no bloquea el check-in.

---

## 11. Experiencia pública del cliente

**Recomendación: NO en el MVP.** Razones: `customerId` exige `User`; no hay capacidad/duración
publicadas; faltan notificaciones verificadas; identidad y reclamo de vehículo son un
problema abierto; spam y soporte sin operación madura; la prioridad es que el taller opere.

**Post-MVP, primera iteración recomendada: solicitud (sin slot retenido).**
- Página pública del taller: nombre, sucursal, horarios y teléfono.
- Formulario: patente, vehículo enmascarado si existe (sin datos del dueño), teléfono,
  servicio/motivo, fecha preferida + franja (mañana/tarde), no slot exacto.
- Submit → **solicitud** en la bandeja del taller; no crea `Appointment` ni `Vehicle`/`User`
  hasta que recepción la califica y convierte.
- Respuesta: “Recibimos tu solicitud. El taller te va a contactar.”
- Anti-abuso: rate limit, captcha/honeypot, token de un solo uso.
- Segunda iteración: reserva con hold + `pending_confirmation` cuando exista identidad y
  capacidad pública.

**Consulta/cancelación:** link con token firmado `/r/[token]`; muestra taller, sucursal,
fecha, estado y vehículo enmascarado; permite cancelar/reprogramar según cutoff; no muestra
teléfono/email completos ni notas internas.

**Decisión requerida:** ¿“solicitud” es el alcance público mínimo aceptable o se exige
reserva confirmada? La segunda implica contrato de capacidad e identidad.

---

## 12. Estados vacíos, errores, loading

**Vacíos**

| Situación | Copy | CTA |
|---|---|---|
| Sin turnos hoy | “No hay turnos para hoy en Centro.” | Nuevo turno / Ver próximos |
| Sin resultados de filtro | “No encontramos turnos con esos filtros.” | Limpiar filtros |
| Sin sucursal | “Tu taller todavía no tiene una sucursal activa.” | Crear sucursal (owner) |
| Sin horarios | “Esta sucursal no tiene horarios configurados.” | Configurar horarios (owner) |
| Sin empleados | “No hay miembros activos para asignar.” | Gestionar miembros (owner) |
| Sin permiso | “No tenés permiso para ver la agenda.” | Volver / Contactar al owner |
| Turno no encontrado | “El turno no existe o fue eliminado.” | Volver a la agenda |
| Sucursal inactiva | “La sucursal está inactiva; no se pueden crear turnos.” | Cambiar sucursal |
| Sin atención vinculada | “Todavía no hay atención para este turno.” | Iniciar atención (si permiso) |

**Errores**

| Caso | Copy | Recuperación |
|---|---|---|
| Slot ya tomado (409) | “Ese horario acaba de ocuparse.” | Ver 3 alternativas; conservar formulario |
| Sucursal cerrada | “La sucursal está cerrada ese día.” | Próximo día hábil |
| Fuera de horario | “El horario está fuera de la atención de la sucursal.” | Elegir otro |
| Sin permiso (403) | “No tenés permiso para esta acción.” | Volver; sin reintento |
| Turno modificado (409 versión) | “Otra persona modificó este turno.” | Ver actual / reintentar |
| Red/5xx | “No pudimos guardar. Reintentá.” | Reintentar; conservar datos |
| Duplicado | “Ya hay un turno para este vehículo a las 09:00.” | Ver turno existente |
| Empleado ya asignado | “Juan ya tiene un turno a esa hora.” | Continuar con advertencia o cambiar |
| Transición inválida | “El turno cambió de estado.” | Refrescar detalle |
| Validación | “Revisá los campos marcados.” | Foco al primer error |

Nunca `alert()`; nunca perder el formulario por un error; nunca decir “éxito” si la mutación
falló; distinguir 403 / 404 / 409 / 5xx.

**Loading:** skeleton de grilla/lista con header y filtros interactivos; skeleton de bloques
en detalle; botones `pending` con “Guardando…”; refetch de fondo cada 60 s en Día y al
recuperar foco; nunca mostrar datos viejos como nuevos (“Actualizando…” sutil).

**Optimistic vs. pesimista:** confirmar y no-show con optimista + rollback + toast; crear,
reprogramar, cancelar e iniciar atención, pesimistas. Después de mutar, invalidar el rango
visible y el detalle, no todo.

**Borradores:** autoguardado en memoria (opcional `sessionStorage` sin datos sensibles);
confirmar al cerrar con cambios; “Retomar borrador” al volver.

---

## 13. Accesibilidad y mobile-first

- Objetivo WCAG 2.2 AA.
- Agenda como `table`/`grid` con headers; cada turno es un botón con nombre accesible completo.
- Teclado: flechas entre celdas, Enter abre, Esc cierra. Foco atrapado en diálogos y devuelto.
- Slot picker como radiogroup/grid con estados `disabled` y “ocupado” anunciado.
- Formularios con label asociado, `aria-describedby` y resumen de errores al inicio en mobile.
- Estado: texto + ícono, contraste ≥ 4.5:1. Sin animaciones automáticas (`prefers-reduced-motion`).
- Zoom 200% y reflow a 320 px. Touch targets ≥ 44×44.
- Drag & drop nunca único mecanismo: siempre “Mover” por formulario.
- Anuncios live para “turno creado”, “horario ocupado” y errores.
- Mobile: una columna, bottom sheet para wizard/detalle, FAB o botón fijo, barra de fecha
  sticky, tarjetas grandes, acción primaria visible y secundarias en `⋯`, inputs con teclados
  adecuados (`tel`, `numeric`, `time`), sin hover-only.
- Breakpoints: <640 lista del día / detalle pantalla completa / wizard 3 pasos; 640–1024 Día
  en grilla simple / panel lateral / sheet; >1024 semana o día con lanes / dos columnas.

---

## 14. Design system

No hay código de frontend en este repo: no se puede verificar el design system. Según la
documentación del proyecto, `web-follow-app` usa Next.js, React, TypeScript, Tailwind,
shadcn/ui (Base UI), TanStack Query, React Hook Form + Zod, Sonner y Biome. Los nombres de
componentes son guía: verificarlos antes de implementar.

**Reutilizar (verificar):** Button/IconButton, Badge/Chip, Form/Input/Select/Textarea/Checkbox/RadioGroup,
Calendar/DatePicker/Popover, Dialog/AlertDialog/Sheet, Command/Combobox, Tabs, Table/DataTable,
Skeleton/Spinner, EmptyState, Sonner, Tooltip.

**Nuevos de dominio (solo diseño):** `AppointmentStatusBadge`, `AppointmentCard`,
`AgendaDayList`/`AgendaDayGrid`, `AgendaWeekGrid`, `BranchSwitcher`, `MemberAssignSelect`,
`SlotPicker`, `AppointmentWizard`, `AppointmentSummary`, `AvailabilityWeeklyEditor`,
`AvailabilityExceptionList`, `CheckInFromAppointmentPanel`.

**Patrones:** PageHeader, FilterBar, ConfirmDialog, ErrorState, PermissionGate, FormSection,
ImpactWarning (“3 turnos afectados”), VersionConflictDialog.

Convenciones: fechas con `Intl.DateTimeFormat`; URL como fuente de filtros; `can()` para
permisos; textos de dominio en español y códigos en inglés; no generalizar hasta el segundo caso real.

---

## 15. Wireframes conceptuales

### 15.1 Agenda diaria (mobile)

```text
+--------------------------------------+
| =  Los Andes              [Centro v] |
|    Hoy, sáb 12 de diciembre          |
|    ‹ Hoy ›              [+ Nuevo]    |
| 12 turnos · 3 en taller · 2 sin asignar · 1 no-show
+--------------------------------------+
| 08:30  ABC123  Toyota Corolla        |
|        Confirmado · Juan P.  [Iniciar]|
|        Cambio de aceite              |
+--------------------------------------+
| 09:00  XYZ789  Ford Ranger          |
|        Pendiente · Sin asignar      |
|        [Confirmar]  [⋯]              |
+--------------------------------------+
| -- ahora 09:12 --------------------  |
+--------------------------------------+
| 10:00  Sin turno (walk-in)          |
|        En taller · María G.         |
|        [Ver atención]               |
+--------------------------------------+
```

### 15.2 Wizard de creación (desktop drawer)

```text
+------------------------ Nuevo turno ------------------------+
| (1) Vehículo y cliente  (2) Servicio y horario  (3) Resumen |
|                                                             |
| Placa  [AB123CD            ]  🔍                            |
| → Toyota Corolla 2018 · Dueño: Juan Pérez · ***-1234        |
|                                                             |
| Cliente   [Juan Pérez (propietario) v]                       |
| Sucursal  [Centro v]                                        |
|                                                             |
| Motivo    [Cambio de aceite          ] (requerido)          |
| Servicio  [Cambio de aceite v] (opcional)                   |
| Duración  [60 min]  (según sucursal)                        |
| Fecha     [12/12/2026 v]                                    |
| Horarios  Mañana: [09:00] [10:00] [11:00]                   |
|           Tarde:  [15:00] [16:00]                           |
| Empleado  [Sin asignar v]                                   |
|                                                             |
| [Volver]                                   [Crear turno]   |
+-------------------------------------------------------------+
```

### 15.3 Detalle del turno

```text
< Agenda / Turno                    [Confirmado]  [⋯]
09:00–10:00 · Sucursal Centro · 12/12/2026
ABC123 · Toyota Corolla 2018
Cliente: Juan Pérez · ***-1234
Motivo: Cambio de aceite · Asignado: Juan P.
--------------------------------------------------
ATENCIÓN
(abierta) CareEpisode #... · Ingreso 09:05  [Ver atención]
--------------------------------------------------
HISTORIAL
12/12 08:40  Creado por recepción
12/12 08:55  Confirmado (email enviado)
--------------------------------------------------
[Reprogramar]  [Cancelar turno]
```

### 15.4 Configuración de horarios

```text
Agenda y disponibilidad        Sucursal [Centro v]
[Horarios] [Excepciones] [Capacidad]
Lunes      [x] Abierto 08:00–13:00  + Agregar intervalo
                      15:00–19:00
Martes     [x] Abierto 08:00–18:00
Miércoles  [ ] Cerrado
...
Zona horaria: America/Argentina/Buenos_Aires
[Descartar]                       [Guardar cambios]
```

---

## 16. Criterios de éxito UX

- Crear un turno existente: ≤ 60 s y ≤ 4 campos obligatorios.
- Check-in desde turno: ≤ 2 pasos.
- 0 acciones visibles que terminen en 403 por permisos mal mapeados.
- 0 formularios que guarden en un contrato inexistente.
- Ningún turno “perdido”: todo turno del día es visible en Día o en “Fuera de horario”.
- No-show y cancelación siempre con motivo e historia consultable.
- Todo error de concurrencia explica qué pasó y permite recuperarse sin perder datos.
