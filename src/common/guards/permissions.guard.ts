import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionResolver } from '../authorization/permission-resolver.service';
import { hasSuperAdminRole } from '../authorization/super-admin.service';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { AuthenticatedUser } from '../types/auth.types';
import { CurrentContext } from '../context/interfaces/current-context.interface';

/**
 * PermissionsGuard — Evalúa si el contexto activo posee los permisos requeridos.
 *
 * Lee el contexto de request.context (resuelto por ContextGuard).
 * Fallback: si no hay contexto, infiere workshopId de request.params.id
 * para compatibilidad con endpoints que aún no usan ContextGuard.
 *
 * Scopes soportados:
 * - WORKSHOP: permisos del rol del miembro activo del taller.
 * - DEALERSHIP (Fase 1a consignación, D-TL-12): permisos del rol del miembro
 *   activo de la concesionaria.
 * - Sin scope: system roles (super_admin bypass + rol 'user').
 *
 * La resolución de permisos es compartida con ConditionalPermissionsGuard
 * mediante `PermissionResolver` (misma caché, misma regla de miembro activo).
 *
 * @see ADR-002 -- Active Context
 * @see ADR-003 -- Authorization & Permission Engine
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissionResolver: PermissionResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user: AuthenticatedUser = request.user;
    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    // Preferir contexto resuelto por ContextGuard
    const ctx: CurrentContext | undefined = request.context;
    const scope = this.resolveScope(ctx, request.params);

    const effective = await this.permissionResolver.resolve(user.id, scope);

    if (hasSuperAdminRole(effective.systemRoles)) {
      return true;
    }

    const hasAll = requiredPermissions.every((perm) =>
      effective.permissions.has(perm),
    );

    if (!hasAll) {
      throw new ForbiddenException('Missing required permissions');
    }

    return true;
  }

  /**
   * Extrae el scope del contexto activo, con fallback a path params.
   */
  private resolveScope(
    ctx: CurrentContext | undefined,
    params: Record<string, string>,
  ): { dealershipId?: string; workshopId?: string } {
    if (ctx?.type === 'WORKSHOP') {
      return { workshopId: ctx.workshopId };
    }
    if (ctx?.type === 'DEALERSHIP') {
      return { dealershipId: ctx.dealershipId };
    }
    // Fallback de compatibilidad (endpoints legacy sin ContextGuard)
    return { workshopId: params?.id };
  }
}
