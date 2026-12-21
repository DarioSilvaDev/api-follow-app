import { PrismaService } from '../../../common/database/prisma.service';
import { NotFoundException } from '../../../common/exceptions/not-found.exception';

/**
 * P0-04 / F-04 (capa aplicación): pertenencia de ids anidados.
 *
 * Cada helper valida que la referencia recibida pertenezca al taller del
 * contexto (y, cuando aplica, al mismo vehículo) ANTES de cualquier escritura.
 *
 * Contrato de error: 404 (nunca 403) cuando el recurso existe pero es de otro
 * tenant, para no revelar su existencia. Mismo criterio que care-episodes
 * (`create-care-episode.handler.ts`: `findFirst({ id, workshopId })` → 404).
 *
 * El handler es la última barrera: estas funciones se invocan con el
 * `workshopId` del contexto, jamás con el del body.
 */

/** Sucursal del taller del contexto. */
export async function assertBranchOfWorkshop(
  prisma: PrismaService,
  branchId: string,
  workshopId: string,
): Promise<void> {
  const branch = await prisma.workshopBranch.findFirst({
    where: { id: branchId, workshopId },
    select: { id: true },
  });
  if (!branch) {
    throw new NotFoundException('Branch', branchId);
  }
}

/** Turno del taller del contexto (y del vehículo, si se indica). */
export async function assertAppointmentOfWorkshop(
  prisma: PrismaService,
  appointmentId: string,
  workshopId: string,
  vehicleId?: string,
): Promise<void> {
  const appointment = await prisma.appointment.findFirst({
    where: {
      id: appointmentId,
      workshopId,
      ...(vehicleId ? { vehicleId } : {}),
    },
    select: { id: true },
  });
  if (!appointment) {
    throw new NotFoundException('Appointment', appointmentId);
  }
}

/** Orden de trabajo del taller del contexto (y del vehículo, si se indica). */
export async function assertWorkOrderOfWorkshop(
  prisma: PrismaService,
  workOrderId: string,
  workshopId: string,
  vehicleId?: string,
): Promise<void> {
  const workOrder = await prisma.workOrder.findFirst({
    where: {
      id: workOrderId,
      workshopId,
      ...(vehicleId ? { vehicleId } : {}),
    },
    select: { id: true },
  });
  if (!workOrder) {
    throw new NotFoundException('WorkOrder', workOrderId);
  }
}

/** Miembro del taller del contexto. */
export async function assertMemberOfWorkshop(
  prisma: PrismaService,
  memberId: string,
  workshopId: string,
): Promise<void> {
  const member = await prisma.workshopMember.findFirst({
    where: { id: memberId, workshopId },
    select: { id: true },
  });
  if (!member) {
    throw new NotFoundException('WorkshopMember', memberId);
  }
}
