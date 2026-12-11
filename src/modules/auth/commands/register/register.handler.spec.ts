import { BadRequestException, ConflictException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { RegisterHandler } from './register.handler';
import { RegisterCommand } from './register.command';
import { UserRegisteredEvent } from '../../events/user-registered.event';
import { EmailVerificationSentEvent } from '../../events/email-verification-sent.event';

// Mock envs before the handler imports it, to avoid Joi validation failure.
jest.mock('../../../../config/envs', () => ({
  envs: {
    VERIFICATION_TOKEN_EXPIRY_HOURS: 24,
    DEFAULT_PHONE_COUNTRY_CODE: '+54',
  },
}));

// Mock bcrypt so tests are fast and deterministic.
jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('$2b$10$mockedhashvalue'),
}));

// uuid@14 is an ESM-only package; mock it so the handler (which imports
// `v4 as uuid`) can be loaded by ts-jest and the token is deterministic.
jest.mock('uuid', () => ({
  v4: jest.fn().mockReturnValue('00000000-0000-4000-8000-000000000000'),
}));

describe('RegisterHandler', () => {
  let handler: RegisterHandler;
  let userRepositoryMock: any;
  let prismaMock: any;
  let eventEmitterMock: any;

  const registerCommand = (email = 'new@example.com') =>
    new RegisterCommand({
      email,
      password: 'Secret1!',
      firstName: 'Ana',
      lastName: 'Pérez',
      phone: { areaCode: '341', nationalNumber: '3750611' },
    });

  beforeEach(() => {
    userRepositoryMock = {
      findByEmail: jest.fn(),
      create: jest.fn(),
    };
    prismaMock = {
      emailVerification: {
        create: jest.fn().mockResolvedValue({ id: 'ev-1' }),
      },
    };
    eventEmitterMock = {
      // P-3: ambos eventos se despachan con `emit` (sin esperar al proveedor).
      // `true` simula que hay listener registrado.
      emit: jest.fn().mockReturnValue(true),
      // Se conserva en el mock para poder afirmar que register YA NO lo usa:
      // volver a `emitAsync` reintroduciría el bloqueo del request.
      emitAsync: jest.fn(),
    };

    handler = new RegisterHandler(
      userRepositoryMock,
      prismaMock,
      eventEmitterMock as unknown as EventEmitter2,
    );
  });

  /** Usuario pendiente de verificación, que es el estado tras el registro. */
  const pendingUser = (email = 'new@example.com') => ({
    id: 'u1',
    email,
    firstName: 'Ana',
    lastName: 'Pérez',
    phone: '+543413750611',
    phoneAreaCode: '341',
    phoneNationalNumber: '3750611',
    avatarUrl: null,
    language: 'es',
    status: 'pending',
    emailVerifiedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  it('throws ConflictException (409) when the email is already registered', async () => {
    userRepositoryMock.findByEmail.mockResolvedValue({
      id: 'u1',
      email: 'existing@example.com',
    });

    let caught: any;
    try {
      await handler.execute(registerCommand('existing@example.com'));
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ConflictException);
    // D-032: duplicate registration maps to the stable D-025 code CONFLICT
    // (AllExceptionsFilter.statusToCode covers 409 → CONFLICT).
    expect(caught.getResponse()).toEqual({
      statusCode: 409,
      message: 'Ya existe una cuenta con este email',
      error: 'Conflict',
    });
  });

  it('does not create a user or emit events on duplicate registration', async () => {
    userRepositoryMock.findByEmail.mockResolvedValue({
      id: 'u1',
      email: 'existing@example.com',
    });

    await expect(
      handler.execute(registerCommand('existing@example.com')),
    ).rejects.toThrow(ConflictException);

    expect(userRepositoryMock.create).not.toHaveBeenCalled();
    expect(prismaMock.emailVerification.create).not.toHaveBeenCalled();
    expect(eventEmitterMock.emit).not.toHaveBeenCalled();
  });

  it('D-173: rejects an invalid phone pair (400) and does not create the user', async () => {
    userRepositoryMock.findByEmail.mockResolvedValue(null);

    const invalid = new RegisterCommand({
      email: 'bad-phone@example.com',
      password: 'Secret1!',
      firstName: 'Ana',
      lastName: 'Pérez',
      phone: { areaCode: '3', nationalNumber: '' },
    });

    await expect(handler.execute(invalid)).rejects.toThrow(BadRequestException);
    expect(userRepositoryMock.create).not.toHaveBeenCalled();
  });

  it('D-173: normalizes formatting (spaces/dashes) before persisting E.164', async () => {
    userRepositoryMock.findByEmail.mockResolvedValue(null);
    userRepositoryMock.create.mockResolvedValue(pendingUser());

    const messy = new RegisterCommand({
      email: 'messy@example.com',
      password: 'Secret1!',
      firstName: 'Ana',
      lastName: 'Pérez',
      phone: { areaCode: ' 341-', nationalNumber: '375 06 11' },
    });

    await handler.execute(messy);

    expect(userRepositoryMock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        phone: '+543413750611',
        phoneAreaCode: '341',
        phoneNationalNumber: '3750611',
      }),
    );
  });

  it('creates the user, stores a verification token and emits registration events', async () => {
    userRepositoryMock.findByEmail.mockResolvedValue(null);
    const createdUser = pendingUser();
    userRepositoryMock.create.mockResolvedValue(createdUser);

    const result = await handler.execute(registerCommand());

    expect(userRepositoryMock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'new@example.com',
        firstName: 'Ana',
        lastName: 'Pérez',
        phone: '+543413750611',
        phoneAreaCode: '341',
        phoneNationalNumber: '3750611',
        passwordHash: expect.any(String),
      }),
    );
    expect(prismaMock.emailVerification.create).toHaveBeenCalledTimes(1);
    const verificationCall =
      prismaMock.emailVerification.create.mock.calls[0][0];
    expect(verificationCall.data.userId).toBe('u1');
    expect(verificationCall.data.token).toEqual(expect.any(String));

    expect(eventEmitterMock.emit).toHaveBeenCalledTimes(2);
    expect(eventEmitterMock.emit.mock.calls[0][0]).toBe('auth.user.registered');
    expect(eventEmitterMock.emit.mock.calls[0][1]).toBeInstanceOf(
      UserRegisteredEvent,
    );

    // P-3: el email de verificación se despacha con `emit`, sin esperar el
    // handshake del proveedor.
    const verificationArgs = eventEmitterMock.emit.mock.calls[1];
    expect(verificationArgs[0]).toBe('auth.email.verification.sent');
    expect(verificationArgs[1]).toBeInstanceOf(EmailVerificationSentEvent);
    expect(verificationArgs[1].email).toBe('new@example.com');
    // El token emitido es EXACTAMENTE el persistido: un desalineamiento
    // produciría un link de verificación muerto sin ningún error visible.
    expect(verificationArgs[1].token).toBe(verificationCall.data.token);

    // Despues del commit: el token ya está en BD cuando se emite el evento.
    expect(eventEmitterMock.emit.mock.invocationCallOrder[1]).toBeGreaterThan(
      prismaMock.emailVerification.create.mock.invocationCallOrder[0],
    );

    expect(result.user.email).toBe('new@example.com');
  });

  describe('P-3: el envío del email no se espera en el request', () => {
    beforeEach(() => {
      userRepositoryMock.findByEmail.mockResolvedValue(null);
      userRepositoryMock.create.mockResolvedValue(pendingUser());
    });

    it('responde sin usar emitAsync aunque el listener del mail quede colgado', async () => {
      eventEmitterMock.emit.mockImplementation((name: string) => {
        if (name === 'auth.email.verification.sent') {
          // Simula el listener real arrancando un envío que nunca resuelve
          // (proveedor colgado). Si register esperara, este test no terminaría.
          void (async () => {
            await new Promise<void>(() => undefined);
          })();
        }
        return true;
      });

      const result = await handler.execute(registerCommand());

      // La garantía estructural: register no vuelve a esperar el resultado.
      expect(eventEmitterMock.emitAsync).not.toHaveBeenCalled();
      expect(result.user.id).toBe('u1');
      expect(result.emailVerification.state).toBe('accepted');
    });

    it('D-109: si el despacho del mail revienta, el registro igual resuelve', async () => {
      eventEmitterMock.emit.mockImplementation((name: string) => {
        if (name === 'auth.email.verification.sent') {
          throw new Error('listener exploded');
        }
        return true;
      });

      const result = await handler.execute(registerCommand());

      // La cuenta YA existe. Si esto lanzara, el usuario vería un 5xx y al
      // reintentar recibiría 409 "ya existe una cuenta con este email".
      expect(result.emailVerification.state).toBe('failed');
      expect(result.user.id).toBe('u1');
    });

    it('reporta state=failed si no hay listener registrado', async () => {
      // EventEmitter2 devuelve `false` cuando nadie escucha el evento.
      eventEmitterMock.emit.mockReturnValue(false);

      const result = await handler.execute(registerCommand());

      expect(result.emailVerification.state).toBe('failed');
    });

    it('D-115: la respuesta no ofrece un estado "delivered"', async () => {
      const result = await handler.execute(registerCommand());

      expect(Object.keys(result.emailVerification)).toEqual(['state']);
      expect(result.emailVerification).not.toHaveProperty('delivered');
      expect(['accepted', 'failed']).toContain(result.emailVerification.state);
    });
  });
});
