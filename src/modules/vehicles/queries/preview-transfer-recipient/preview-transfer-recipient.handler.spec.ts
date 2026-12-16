import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CodedHttpException } from '../../../../common/exceptions/coded.exception';
import { PrismaService } from '../../../../common/database/prisma.service';
import { TransferRecipientService } from '../../services/transfer-recipient.service';
import { PreviewTransferRecipientHandler } from './preview-transfer-recipient.handler';

/**
 * PreviewTransferRecipientHandler — resumen antes de confirmar la transferencia.
 *
 * Cubre: resolución email/alias (con normalización), 400 genérico
 * anti-enumeración idéntico entre canales, auto-transferencia, titularidad y
 * vehículo inexistente. El response nunca incluye email.
 */
describe('PreviewTransferRecipientHandler', () => {
  let handler: PreviewTransferRecipientHandler;
  let prismaMock: {
    vehicle: { findUnique: jest.Mock };
    user: { findUnique: jest.Mock };
  };

  const vehicleRecord = {
    id: 'vehicle-1',
    licensePlate: 'AB029JW',
    manufactureYear: 2017,
    modelYear: 2018,
    color: 'Rojo',
    version: {
      name: '1.6 LX',
      model: { name: 'Civic', brand: { name: 'Honda' } },
    },
    ownerships: [{ userId: 'owner-1' }],
  };

  const dto = { recipient: { type: 'email' as const, value: 'to@x.com' } };

  const capture = async (): Promise<CodedHttpException> => {
    try {
      await handler.execute('vehicle-1', 'owner-1', dto);
    } catch (err) {
      return err as CodedHttpException;
    }
    throw new Error('expected the handler to throw');
  };

  beforeEach(() => {
    prismaMock = {
      vehicle: { findUnique: jest.fn() },
      user: { findUnique: jest.fn() },
    };
    handler = new PreviewTransferRecipientHandler(
      prismaMock as unknown as PrismaService,
      new TransferRecipientService(prismaMock as unknown as PrismaService),
    );
  });

  it('alias válido → normaliza y devuelve nombre/apellido + resumen del vehículo', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue(vehicleRecord);
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'to-1',
      firstName: 'María',
      lastName: 'Pérez',
      alias: 'maria-p',
      email: 'maria@example.com',
    });

    const result = await handler.execute('vehicle-1', 'owner-1', {
      recipient: { type: 'alias', value: ' Maria-P ' },
    });

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { alias: 'maria-p' },
    });
    expect(result.recipient).toEqual({
      id: 'to-1',
      firstName: 'María',
      lastName: 'Pérez',
      alias: 'maria-p',
    });
    expect(result.vehicle).toEqual({
      id: 'vehicle-1',
      name: 'Honda Civic',
      licensePlate: 'AB029JW',
      manufactureYear: 2017,
      modelYear: 2018,
      color: 'Rojo',
    });
    // Sin PII: el email del destinatario nunca sale del backend.
    expect(JSON.stringify(result)).not.toContain('maria@example.com');
  });

  it('email válido → busca por email tal cual', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue(vehicleRecord);
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'to-1',
      firstName: 'María',
      lastName: 'Pérez',
      alias: null,
      email: 'maria@example.com',
    });

    const result = await handler.execute('vehicle-1', 'owner-1', dto);

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'to@x.com' },
    });
    expect(result.recipient.alias).toBeNull();
  });

  it('destinatario inexistente → 400 genérico que no revela el valor buscado', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue(vehicleRecord);
    prismaMock.user.findUnique.mockResolvedValue(null);

    const thrown = await capture();

    expect(thrown).toBeInstanceOf(CodedHttpException);
    expect(thrown.getStatus()).toBe(400);
    expect(thrown.message).not.toContain('to@x.com');
    expect(
      (thrown.getResponse() as { errors: { code: string } }).errors.code,
    ).toBe('TRANSFER_RECIPIENT_NOT_FOUND');
  });

  it('paridad anti-enumeración: alias y email inexistentes responden idéntico', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue(vehicleRecord);
    prismaMock.user.findUnique.mockResolvedValue(null);

    const shape = (err: CodedHttpException) => {
      const res = err.getResponse() as {
        statusCode: number;
        message: string;
        code: string;
        errors: { code: string };
      };
      return {
        statusCode: res.statusCode,
        message: res.message,
        code: res.code,
        subCode: res.errors.code,
      };
    };

    const aliasErr = await (async () => {
      try {
        await handler.execute('vehicle-1', 'owner-1', {
          recipient: { type: 'alias', value: 'ghost' },
        });
      } catch (err) {
        return err as CodedHttpException;
      }
      throw new Error('expected throw');
    })();

    expect(shape(aliasErr)).toEqual(shape(await capture()));
  });

  it('auto-transferencia → 400 TRANSFER_SELF', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue(vehicleRecord);
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'owner-1',
      firstName: 'Franco',
      lastName: 'Dietrich',
      alias: 'franco',
      email: 'franco@example.com',
    });

    const thrown = await capture();

    expect(thrown).toBeInstanceOf(CodedHttpException);
    expect(thrown.getStatus()).toBe(400);
    expect(
      (thrown.getResponse() as { errors: { code: string } }).errors.code,
    ).toBe('TRANSFER_SELF');
  });

  it('vehículo inexistente → 404 y no resuelve destinatario', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue(null);

    await expect(handler.execute('vehicle-x', 'owner-1', dto)).rejects.toThrow(
      NotFoundException,
    );
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
  });

  it('no titular → 403 y no resuelve destinatario', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue({
      ...vehicleRecord,
      ownerships: [{ userId: 'otro' }],
    });

    await expect(handler.execute('vehicle-1', 'owner-1', dto)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
  });

  it('sin ownership activo → 403', async () => {
    prismaMock.vehicle.findUnique.mockResolvedValue({
      ...vehicleRecord,
      ownerships: [],
    });

    await expect(handler.execute('vehicle-1', 'owner-1', dto)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
  });
});
