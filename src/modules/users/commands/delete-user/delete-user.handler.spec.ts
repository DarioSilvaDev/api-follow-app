import { ConflictException } from '@nestjs/common';
import { NotFoundException } from '../../../../common/exceptions/not-found.exception';
import { DeleteUserHandler } from './delete-user.handler';
import { DeleteUserCommand } from './delete-user.command';

/**
 * Users DeleteUserHandler — Fase C / R1.
 * El borrado físico cascadea memberships: invariante + delete en una tx,
 * con invalidación de cachés posterior (antes no invalidaba nada).
 */
describe('Users DeleteUserHandler — last owner guard + cache', () => {
  let handler: DeleteUserHandler;
  let repository: { findById: jest.Mock; delete: jest.Mock };
  let prisma: any;
  let ownerInvariant: { assertUserDeactivationAllowed: jest.Mock };
  let permissionCache: { invalidateUser: jest.Mock };
  let userSessionCache: { invalidate: jest.Mock };

  beforeEach(() => {
    repository = {
      findById: jest.fn().mockResolvedValue({ id: 'u-1' }),
      delete: jest.fn(),
    };
    prisma = {
      user: { delete: jest.fn().mockResolvedValue({ id: 'u-1' }) },
      $transaction: jest.fn((cb: (tx: any) => unknown) => cb(prisma)),
    };
    ownerInvariant = {
      assertUserDeactivationAllowed: jest.fn().mockResolvedValue(undefined),
    };
    permissionCache = { invalidateUser: jest.fn() };
    userSessionCache = { invalidate: jest.fn() };
    handler = new DeleteUserHandler(
      repository as any,
      prisma,
      ownerInvariant as any,
      permissionCache as any,
      userSessionCache as any,
    );
  });

  it('404 si el usuario no existe (sin transacción)', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(
      handler.execute(new DeleteUserCommand('nope')),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('verifica el invariante y borra dentro de la MISMA transacción', async () => {
    await handler.execute(new DeleteUserCommand('u-1'));

    expect(ownerInvariant.assertUserDeactivationAllowed).toHaveBeenCalledWith({
      tx: prisma,
      userId: 'u-1',
    });
    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'u-1' } });
    expect(repository.delete).not.toHaveBeenCalled();
    expect(
      ownerInvariant.assertUserDeactivationAllowed.mock.invocationCallOrder[0],
    ).toBeLessThan(prisma.user.delete.mock.invocationCallOrder[0]);
    expect(permissionCache.invalidateUser).toHaveBeenCalledWith('u-1');
    expect(userSessionCache.invalidate).toHaveBeenCalledWith('u-1');
  });

  it('único Owner activo → 409 y NO se borra el usuario', async () => {
    ownerInvariant.assertUserDeactivationAllowed.mockRejectedValue(
      new ConflictException('last owner'),
    );

    await expect(
      handler.execute(new DeleteUserCommand('u-1')),
    ).rejects.toThrow(ConflictException);
    expect(prisma.user.delete).not.toHaveBeenCalled();
    expect(permissionCache.invalidateUser).not.toHaveBeenCalled();
  });
});
