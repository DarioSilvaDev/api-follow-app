import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { EstimateStatus } from '@prisma/client';
import { PermissionResolver } from '../../../common/authorization/permission-resolver.service';
import { hasSuperAdminRole } from '../../../common/authorization/super-admin.service';
import { CurrentContext } from '../../../common/context/interfaces/current-context.interface';
import { PrismaService } from '../../../common/database/prisma.service';
import { NotFoundException } from '../../../common/exceptions/not-found.exception';
import { AuthenticatedUser } from '../../../common/types/auth.types';
import {
  isValidEstimateTransition,
  requiredPermissionForEstimateTransition,
} from '../estimate-status.transitions';

/**
 * EstimateStatusPermissionsGuard — PR E.
 *
 * El PATCH de estado es un endpoint único para varias transiciones y
 * `@Permissions` es estático: no puede distinguir `draft→sent` de
 * `sent→accepted`. Este guard lee el estado actual (por `id + workshopId` del
 * contexto) y el `status` destino del body, y exige el permiso mapeado en
 * `ESTIMATE_TRANSITION_PERMISSIONS`.
 *
 * Corre después de `WorkshopOnlyGuard` (contexto WORKSHOP y membresía activa
 * garantizados por `ContextGuard`) y antes de `ValidationPipe`, por lo que
 * valida a mano el body crudo. `super_admin` conserva el bypass de permiso,
 * nunca el de contexto/membresía.
 */
@Injectable()
export class EstimateStatusPermissionsGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissionResolver: PermissionResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user: AuthenticatedUser | undefined = request.user;
    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    const ctx: CurrentContext | undefined = request.context;
    if (!ctx || ctx.type !== 'WORKSHOP') {
      // Defense in depth: WorkshopOnlyGuard ya lo rechazó.
      throw new ForbiddenException(
        'This operation requires a WORKSHOP context',
      );
    }

    const estimateId: string | undefined = request.params?.id;
    if (!estimateId) {
      throw new BadRequestException('Estimate id is required');
    }

    const target = request.body?.status as EstimateStatus | undefined;
    if (!target || !Object.values(EstimateStatus).includes(target)) {
      throw new BadRequestException('Invalid estimate status');
    }

    // Tenant primero: un estimate de otro taller no revela existencia.
    const estimate = await this.prisma.estimate.findFirst({
      where: { id: estimateId, workshopId: ctx.workshopId },
      select: { status: true },
    });
    if (!estimate) {
      throw new NotFoundException('Estimate', estimateId);
    }

    if (!isValidEstimateTransition(estimate.status, target)) {
      throw new BadRequestException(
        `Cannot transition from '${estimate.status}' to '${target}'`,
      );
    }

    const required = requiredPermissionForEstimateTransition(
      estimate.status,
      target,
    );
    if (!required) {
      throw new BadRequestException(
        `No permission is defined for transition '${estimate.status}' → '${target}'`,
      );
    }

    const effective = await this.permissionResolver.resolve(user.id, {
      workshopId: ctx.workshopId,
    });
    if (hasSuperAdminRole(effective.systemRoles)) {
      return true;
    }
    if (!effective.permissions.has(required)) {
      throw new ForbiddenException(
        `Missing required permission: ${required}`,
      );
    }

    return true;
  }
}
