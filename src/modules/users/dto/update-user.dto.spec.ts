// El polyfill de Reflect Metadata se requiere para los decoradores de
// class-validator en el entorno Jest.
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateUserDto } from './update-user.dto';

describe('UpdateUserDto — C-1: campos sensibles fuera del update admin', () => {
  const validateBody = (body: Record<string, unknown>) =>
    validate(plainToInstance(UpdateUserDto, body));

  it('acepta firstName/lastName/phone válidos', async () => {
    const errors = await validateBody({
      firstName: 'Ana',
      lastName: 'Pérez',
      phone: '+5491155554444',
    });
    expect(errors).toHaveLength(0);
  });

  it('acepta un body vacío (todos los campos son opcionales)', async () => {
    expect(await validateBody({})).toHaveLength(0);
  });

  it('descarta email y password con whitelist (no son editables)', async () => {
    // Reproduce el ValidationPipe global (whitelist: true): las propiedades
    // sin decoradores se eliminan antes de llegar al handler.
    const dto = plainToInstance(UpdateUserDto, {
      email: 'attacker@example.com',
      password: 'password123',
      firstName: 'Ana',
    });

    await validate(dto, { whitelist: true });

    expect(dto).not.toHaveProperty('email');
    expect(dto).not.toHaveProperty('password');
    expect(dto.firstName).toBe('Ana');
  });

  it('rechaza firstName demasiado corto', async () => {
    const errors = await validateBody({ firstName: 'A' });
    expect(errors.some((e) => e.property === 'firstName')).toBe(true);
  });

  it('rechaza phone demasiado largo', async () => {
    const errors = await validateBody({ phone: '1'.repeat(31) });
    expect(errors.some((e) => e.property === 'phone')).toBe(true);
  });

  it('rechaza tipos que no son string', async () => {
    const errors = await validateBody({ firstName: 123 });
    expect(errors.some((e) => e.property === 'firstName')).toBe(true);
  });
});
