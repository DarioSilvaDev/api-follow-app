import { PrismaService } from '../../../common/database/prisma.service';
import { NotFoundException } from '../../../common/exceptions/not-found.exception';
import {
  assertAppointmentOfWorkshop,
  assertBranchOfWorkshop,
  assertMemberOfWorkshop,
  assertWorkOrderOfWorkshop,
} from './tenant-references';

/**
 * P0-04 / F-04 (capa aplicación): pertenencia de ids anidados.
 *
 * Contrato: un id de otro taller (o de otro vehículo, cuando aplica) responde
 * 404 sin revelar existencia, y la consulta SIEMPRE filtra por el taller del
 * contexto.
 */
describe('tenant-references — P0-04/F-04', () => {
  const workshopId = 'workshop-A';

  let prisma: {
    workshopBranch: { findFirst: jest.Mock };
    appointment: { findFirst: jest.Mock };
    workOrder: { findFirst: jest.Mock };
    workshopMember: { findFirst: jest.Mock };
  };

  beforeEach(() => {
    prisma = {
      workshopBranch: { findFirst: jest.fn() },
      appointment: { findFirst: jest.fn() },
      workOrder: { findFirst: jest.fn() },
      workshopMember: { findFirst: jest.fn() },
    };
  });

  const client = () => prisma as unknown as PrismaService;

  describe('assertBranchOfWorkshop', () => {
    it('acepta la sucursal del taller', async () => {
      prisma.workshopBranch.findFirst.mockResolvedValue({ id: 'branch-A' });

      await expect(
        assertBranchOfWorkshop(client(), 'branch-A', workshopId),
      ).resolves.toBeUndefined();
      expect(prisma.workshopBranch.findFirst).toHaveBeenCalledWith({
        where: { id: 'branch-A', workshopId },
        select: { id: true },
      });
    });

    it('404 si la sucursal es de otro taller', async () => {
      prisma.workshopBranch.findFirst.mockResolvedValue(null);

      await expect(
        assertBranchOfWorkshop(client(), 'branch-B', workshopId),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('assertAppointmentOfWorkshop', () => {
    it('acepta el turno del taller', async () => {
      prisma.appointment.findFirst.mockResolvedValue({ id: 'appt-A' });

      await expect(
        assertAppointmentOfWorkshop(client(), 'appt-A', workshopId),
      ).resolves.toBeUndefined();
      expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
        where: { id: 'appt-A', workshopId },
        select: { id: true },
      });
    });

    it('404 si el turno es de otro taller', async () => {
      prisma.appointment.findFirst.mockResolvedValue(null);

      await expect(
        assertAppointmentOfWorkshop(client(), 'appt-B', workshopId),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 si el turno es del taller pero de otro vehículo', async () => {
      prisma.appointment.findFirst.mockResolvedValue(null);

      await expect(
        assertAppointmentOfWorkshop(
          client(),
          'appt-A',
          workshopId,
          'vehicle-1',
        ),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
        where: { id: 'appt-A', workshopId, vehicleId: 'vehicle-1' },
        select: { id: true },
      });
    });
  });

  describe('assertWorkOrderOfWorkshop', () => {
    it('acepta la orden del taller', async () => {
      prisma.workOrder.findFirst.mockResolvedValue({ id: 'wo-A' });

      await expect(
        assertWorkOrderOfWorkshop(client(), 'wo-A', workshopId),
      ).resolves.toBeUndefined();
      expect(prisma.workOrder.findFirst).toHaveBeenCalledWith({
        where: { id: 'wo-A', workshopId },
        select: { id: true },
      });
    });

    it('404 si la orden es de otro taller', async () => {
      prisma.workOrder.findFirst.mockResolvedValue(null);

      await expect(
        assertWorkOrderOfWorkshop(client(), 'wo-B', workshopId),
      ).rejects.toThrow(NotFoundException);
    });

    it('404 si la orden es del taller pero de otro vehículo', async () => {
      prisma.workOrder.findFirst.mockResolvedValue(null);

      await expect(
        assertWorkOrderOfWorkshop(client(), 'wo-A', workshopId, 'vehicle-1'),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.workOrder.findFirst).toHaveBeenCalledWith({
        where: { id: 'wo-A', workshopId, vehicleId: 'vehicle-1' },
        select: { id: true },
      });
    });
  });

  describe('assertMemberOfWorkshop', () => {
    it('acepta el miembro del taller', async () => {
      prisma.workshopMember.findFirst.mockResolvedValue({ id: 'member-A' });

      await expect(
        assertMemberOfWorkshop(client(), 'member-A', workshopId),
      ).resolves.toBeUndefined();
      expect(prisma.workshopMember.findFirst).toHaveBeenCalledWith({
        where: { id: 'member-A', workshopId },
        select: { id: true },
      });
    });

    it('404 si el miembro es de otro taller', async () => {
      prisma.workshopMember.findFirst.mockResolvedValue(null);

      await expect(
        assertMemberOfWorkshop(client(), 'member-B', workshopId),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
