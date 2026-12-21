import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionResolver } from '../authorization/permission-resolver.service';
import { hasSuperAdminRole } from '../authorization/super-admin.service';
import {
  CONDITIONAL_PERMISSIONS_KEY,
  ConditionalPermissionsMetadata,
} from '../decorators/conditional-permissions.decorator';
import { CurrentContext } from '../context/interfaces/current-context.interface';
import { AuthenticatedUser } from '../types/auth.types';

/**
 * ConditionalPermissionsGuard — Permisos de tenant SOLO en el contexto
 * declarado por `@ConditionalPermissions`.
 *
 * Diseñado para rutas compartidas (PERSONAL / WORKSHOP / DEALERSHIP): en
 * PERSONAL, DEALERSHIP y PLATFORM NO exige permisos de taller; el handler
 * conserva sus checks de ownership, acceso compartido y titularidad.
 *
 * Requiere `ContextGuard` previo: el contexto WORKSHOP de `ContextResolver`
 * garantiza membresía activa, de modo que `super_admin` no pueda eludirla.
 *
 * No sustituye a `WorkshopOnlyGuard` en rutas WORKSHOP-only, ni a la
 * verificación de tenant del recurso dentro del handler.
 *
 * @see DOCS-IMPLEMENTATION-PLAN-AUTORIZACION-V1.md §6 — Fase B1
 */
@Injectable()
export class ConditionalPermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissionResolver: PermissionResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const metadata = this.reflector.getAllAndOverride<
      ConditionalPermissionsMetadata | undefined
    >(CONDITIONAL_PERMISSIONS_KEY, [context.getHandler(), context.getClass()]);

    if (!metadata || metadata.permissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user: AuthenticatedUser = request.user;
    if (!user) {
      throw new ForbiddenException('User not authenticated');
    }

    const ctx: CurrentContext | undefined = request.context;
    if (ctx?.type !== metadata.contextType) {
      // Contexto ajeno al declarado: la autorización del handler decide.
      return true;
    }

    const scope =
      ctx.type === 'DEALERSHIP'
        ? { dealershipId: ctx.dealershipId }
        : ctx.type === 'WORKSHOP'
          ? { workshopId: ctx.workshopId }
          : {};

    if (Object.keys(scope).length === 0) {
      return true;
    }

    const effective = await this.permissionResolver.resolve(user.id, scope);
    if (hasSuperAdminRole(effective.systemRoles)) {
      return true;
    }

    const hasAll = metadata.permissions.every((perm) =>
      effective.permissions.has(perm),
    );
    if (!hasAll) {
      throw new ForbiddenException('Missing required permissions');
    }

    return true;
  }
}
