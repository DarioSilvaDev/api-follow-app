# Arquitectura — Follow App

> Monolito modular con CQRS ligero, Repository Pattern + Prisma, Domain Events via EventEmitter2.

Este documento describe la arquitectura **implementada**. La fuente de verdad es el
código: `src/app.module.ts` (módulos activos) y `prisma/schema.prisma` (modelo de datos).
Las listas de módulos o carpetas de este documento deben mantenerse alineadas con
esos archivos.

---

## Stack

| Capa       | Tecnología                                     |
| ---------- | ---------------------------------------------- |
| Framework  | NestJS 11 (Express)                            |
| Lenguaje   | TypeScript (strict)                            |
| ORM        | Prisma 6                                       |
| DB         | PostgreSQL                                     |
| Eventos    | @nestjs/event-emitter (EventEmitter2)           |
| Validación | class-validator + class-transformer             |
| Auth       | Passport + JWT + bcrypt                        |
| Logging    | pino (nestjs-pino)                             |
| Storage    | AWS SDK S3 (compatible Cloudflare R2 / B2)      |
| Rate limit | @nestjs/throttler (buckets selectivos)          |
| Seguridad  | helmet, cookie-parser, CSRF por Origin/Referer  |
| Observab.  | @nestjs/observe (traces) + pino (logs)          |

---

## Estructura general

```
src/
├── common/                    # Infraestructura compartida
│   ├── authorization/         # PermissionResolver, RoleCacheInvalidator,
│   │                          # WorkshopOwnerInvariant, VehicleAccessService
│   ├── cache/                 # Cachés in-process (TTL/LRU): permisos, sesión,
│   │                          # catálogo, URLs firmadas
│   ├── commands/              # BaseCommand
│   ├── constants/
│   ├── context/               # Contexto activo (ContextGuard, resolver, servicios)
│   ├── database/              # PrismaService + PrismaModule (@Global)
│   ├── dates/
│   ├── decorators/
│   ├── events/                # BaseEvent
│   ├── exceptions/
│   ├── filters/               # AllExceptionsFilter
│   ├── guards/                # Guards de autorización y CSRF
│   ├── init/                  # Bootstrap (superadmin)
│   ├── mail/                  # Envío de emails
│   ├── phone/
│   ├── queries/               # BaseQuery
│   ├── storage/               # S3/R2/B2
│   ├── types/
│   ├── uploads/               # Sweeper de archivos temporales
│   ├── utils/
│   ├── validation/
│   ├── vehicles/
│   └── authorization.module.ts
│
├── config/                    # envs.ts (dotenv + validación Joi)
├── data/                      # Datos estáticos
├── modules/                   # Contextos de dominio (ver abajo)
├── @types/                    # Tipos globales
├── app.module.ts
├── main.ts
└── observe.ts                 # Wiring de observabilidad
```

Los adapters de servicios externos (mail, storage, cache) viven en
`src/common/`.

---

## Módulos activos

Registrados en `src/app.module.ts`:

| Módulo            | Responsabilidad                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `administration/` | Gestión de plataforma: usuarios, roles de sistema, permisos, estado de talleres, impersonación.           |
| `auth/`           | Registro, login, refresh/logout, reset de contraseña, verificación y `JwtAuthGuard`/estrategia JWT.       |
| `care-episodes/`  | Atenciones del vehículo: check-in, cierre, verificación/rechazo, adjuntos, consultas de servicio.        |
| `dashboard/`      | Métricas por contexto: super admin, taller, mecánico y dueño.                                            |
| `dealerships/`    | Concesionarias: miembros, roles, invitaciones, wizard y datos de la concesionaria.                       |
| `email-delivery/` | Observabilidad de emails: webhook firmado de Resend + consulta admin de mensajes.                        |
| `maintenance/`    | Turnos, órdenes de trabajo, presupuestos y registros de servicio.                                        |
| `users/`          | Usuarios: alta/edición/baja, perfil, alias y wizard.                                                     |
| `vehicle-catalog/`| Catálogo de marcas, modelos y versiones (consulta pública + administración).                             |
| `vehicle-claims/` | Reclamo público de vehículo: invitación, verificación, commit, revisión y revocación.                    |
| `vehicles/`       | Vehículos: alta/edición, transferencias, kilometraje, accesos/compartición y QR público de transferencia. |
| `workshops/`      | Talleres: sucursales, miembros, roles, invitaciones, catálogo, búsqueda/público y wizard.                 |

### `CareEpisode` es un concepto central

`CareEpisode` representa una atención concreta de un vehículo (código) y se
persiste en `care_episodes` (DB). La UI lo llama **Atención** / **Ingreso de
Servicio**. El historial y el timeline del vehículo se construyen a partir de
episodios y otros eventos del dominio; no se crean conceptos paralelos para la
misma realidad.

---

## Infraestructura compartida

- **`PrismaModule`** es `@Global`: un único `PrismaService` por proceso.
- **`AuthorizationModule`** expone `PermissionCache`, `UserSessionCache`,
  `PermissionResolver`, `RoleCacheInvalidator`, `WorkshopOwnerInvariant`,
  `ContextModule`, `VehicleAccessService` y los guards de autorización.
- **`CacheModule`** es `@Global` y provee `CatalogCache` a todo el proceso.
- **`MailModule`** y **`StorageModule`** concentran los adapters externos.
- **`EventEmitterModule`** es el bus de eventos in-process.
- **`ThrottlerModule`** define buckets nombrados; `ThrottlerGuard` se aplica solo
  en endpoints sensibles, no globalmente.
- **`ObserveModule`** + **`LoggerModule`** (pino) cubren trazas y logs.

---

## Patrón por módulo

Cada contexto en `src/modules/<context>/` crece por necesidad. Cuando aplica:

```
<context>/
├── commands/<accion>/
│   ├── <accion>.command.ts     # datos planos
│   └── <accion>.handler.ts     # @Injectable() { execute(cmd) }
├── queries/<consulta>/
│   ├── <consulta>.query.ts
│   └── <consulta>.handler.ts   # puede usar PrismaService directo si es lectura
├── controllers/               # HTTP, validan DTOs
├── repositories/              # interfaz + implementación Prisma
├── events/                    # hechos de negocio
├── listeners/                 # @OnEvent(...)
├── dto/
├── services/
├── tokens.ts                  # *_REPOSITORY = Symbol(...)
└── <context>.module.ts
```

No todos los módulos tienen todas las carpetas: un módulo simple puede no tener
repositorio propio o eventos.

---

## Patrón por archivo

**Command** — clase plana con datos:

```ts
export class CreateUserCommand {
  constructor(
    public readonly email: string,
    public readonly firstName: string,
    public readonly lastName: string,
    public readonly password: string,
  ) {}
}
```

**Handler** — Nest Provider que ejecuta la lógica:

```ts
@Injectable()
export class CreateUserHandler {
  constructor(
    @Inject(USER_REPOSITORY)
    private readonly repository: UserRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async execute(command: CreateUserCommand): Promise<User> {
    const user = await this.repository.create({ ...command });
    this.eventEmitter.emit('user.created', new UserCreatedEvent(user));
    return user;
  }
}
```

**Repository (interfaz)**:

```ts
export interface UserRepository {
  create(data: CreateUserDto): Promise<User>;
  update(id: string, data: Partial<User>): Promise<User>;
  delete(id: string): Promise<void>;
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
}
```

**Repository (Prisma impl)**:

```ts
@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: CreateUserDto): Promise<User> {
    return this.prisma.user.create({
      data: {
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        credential: {
          create: { passwordHash: await hash(data.password, 10) },
        },
      },
      include: { credential: true },
    });
  }

  // ...
}
```

**Tokens**:

```ts
export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
```

**Event**:

```ts
export class UserCreatedEvent extends BaseEvent {
  constructor(public readonly user: User) {
    super('user.created');
  }
}
```

**Listener**:

```ts
@Injectable()
export class SendWelcomeEmailListener {
  @OnEvent('user.created')
  async handle(event: UserCreatedEvent) {
    // send email logic
  }
}
```

---

## Flujo completo — POST /users

```
POST /users { email, firstName, lastName, password }

→ UsersController.create(@Body() dto: CreateUserDto)
  → const command = new CreateUserCommand(dto.email, dto.firstName, ...)
  → const user = await this.handler.execute(command)

    → CreateUserHandler.execute()
      → this.repository.create(data)
        → PrismaUserRepository
          → prisma.user.create({ data: { ..., credential: { create: ... } } })
      → this.eventEmitter.emit('user.created', new UserCreatedEvent(user))

    → SendWelcomeEmailListener.handle(event)
    → CreateDefaultSettingsListener.handle(event)

  → return UserResponseDto.from(user)
```

---

## Reglas arquitectónicas

1. **Un repositorio por agregado**, no por tabla.
   - `VehicleRepository` maneja `Vehicle` + `VehicleOwnership` + `VehicleMileage` si son parte de la misma operación de negocio.

2. **Consultas de solo lectura** pueden usar Prisma directamente desde el Handler de Query, sin pasar por el repositorio.
   - Esto evita interfaces enormes y mantiene el repositorio enfocado en mutaciones de estado.

3. **Eventos = hechos de negocio**, no operaciones CRUD.
   - ✅ `vehicle.transfer.completed`, `workshop.member.invited`, `user.registered`
   - ❌ `vehicle.updated`, `user.created` (genérico)

4. **Handlers publican eventos** después de la operación del repositorio. Nunca desde Prisma.

5. **Inyección por token** siempre:

   ```ts
   @Inject(VEHICLE_REPOSITORY)
   private readonly repository: VehicleRepository;
   ```

6. **Commands reciben DTOs validados** directamente. El controller valida con class-validator, pasa al Command.

7. **Sin `@nestjs/cqrs`** (ADR-008). Cada Command/Query es una clase simple; su Handler es un `@Injectable()` de Nest con un método `execute()`.

---

## Autorización y contexto activo

- Los permisos pertenecen al **contexto activo** (personal, taller o concesionaria),
  no al usuario: `ContextModule` resuelve el contexto y `PermissionResolver`
  resuelve las capacidades efectivas.
- `PermissionResolver` compone permisos de roles de sistema y del rol del miembro
  en el contexto. Un miembro inactivo no aporta permisos (fail-closed).
- Guards relevantes: `JwtAuthGuard` (en `modules/auth/strategies/`), `ContextGuard`
  (en `common/context/guards/`) y los de `common/guards/`: `WorkshopGuard`,
  `WorkshopOnlyGuard`, `DealershipGuard`, `DealershipOnlyGuard`,
  `PermissionsGuard`, `ConditionalPermissionsGuard`, además del `CsrfOriginGuard`
  global.
- Los decoradores `@Permissions(...)` declaran el permiso requerido por endpoint.
- La autorización se aplica siempre en backend; el frontend no es la fuente de verdad.

Ver `docs/ADR/ADR-002--Active Context.md` y
`docs/ADR/ADR-003--Authorization & Permission Engine.md`.

---

## CQS — estructura de commands y queries

### Command

```
commands/
├── create-user/
│   ├── create-user.command.ts    # clase con datos planos
│   └── create-user.handler.ts    # @Injectable() { execute(cmd): Promise<R> }
```

### Query

```
queries/
├── get-user/
│   ├── get-user.query.ts         # clase con filtros/params
│   └── get-user.handler.ts       # @Injectable() { execute(query): Promise<R> }
```

Los handlers de **Query** pueden inyectar `PrismaService` directamente (sin repositorio) para consultas de solo lectura.

---

## Convenciones

| Elemento              | Convención                                                 |
| --------------------- | ---------------------------------------------------------- |
| Nombres de archivo    | `kebab-case`                                               |
| Nombres de clase      | `PascalCase`                                               |
| Nombres de tokens     | `UPPER_SNAKE_CASE`                                         |
| Nombre de evento      | `dominio.accion` (ej: `care-episode.closed`)                |
| Método de handler     | `.execute()`                                               |
| Método de repositorio | `.create()`, `.update()`, `.delete()`, `.findById()`, etc.  |
| DTO de entrada        | `CreateUserDto` (con decoradores class-validator)          |
| DTO de salida         | `UserResponseDto` (con decoradores class-transformer)      |
| Inyección             | `@Inject(TOKEN)` en handler, `@Injectable()` en providers   |
| Tests unitarios       | `*.spec.ts` junto al código (`jest.config.js` usa `rootDir: src`) |
| Tests E2E             | `test/` con `test/jest-e2e.json`                            |
