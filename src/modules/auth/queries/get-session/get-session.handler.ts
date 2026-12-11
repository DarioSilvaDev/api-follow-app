import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../common/database/prisma.service';
import { SessionInvalidException } from '../../../../common/exceptions/coded.exception';
import { RoleService } from '../../services/role.service';

@Injectable()
export class GetSessionHandler {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roleService: RoleService,
  ) {}

  async execute(
    userId: string,
    impersonation?: { impersonated?: boolean; impersonatedBy?: string },
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        phoneAreaCode: true,
        phoneNationalNumber: true,
        alias: true,
        avatarUrl: true,
        language: true,
        status: true,
        hasSeenOnboarding: true,
        hasSeenBranchTour: true,
        hasSeenProfileTour: true,
        hasSeenSpecialtyTour: true,
        hasSeenCareEpisodeTour: true,
        _count: {
          select: {
            ownerships: { where: { endsAt: null } },
          },
        },
        workshopMemberships: {
          where: { status: 'active', leftAt: null },
          select: {
            workshopId: true,
            workshop: { select: { id: true, name: true } },
            // `permissions` alimenta los gates de UX por taller del frontend
            // (p. ej. panel de reclamo). El enforcement sigue en
            // PermissionsGuard: esto es solo el espejo de lo que el rol puede.
            role: {
              select: {
                id: true,
                code: true,
                name: true,
                permissions: {
                  select: { permission: { select: { code: true } } },
                },
              },
            },
          },
        },
        // §28 §3.4: memberships de concesionaria para bootstrap del contexto
        // DEALERSHIP (DealershipSelector, NAV_ITEMS §29). Shape:
        // { dealershipId, dealershipName, logoUrl?, role }.
        dealershipMemberships: {
          where: { status: 'active', leftAt: null },
          select: {
            dealershipId: true,
            dealership: { select: { id: true, name: true, logoUrl: true } },
            role: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });

    if (!user) {
      // El access token ya fue validado por JwtAuthGuard: si el usuario no
      // existe, un refresh re-firmaría para el mismo userId inexistente y el
      // próximo request volvería a fallar. Código terminal: el frontend va a
      // login sin gastar un refresh.
      throw new SessionInvalidException();
    }

    const roles = await this.roleService.loadUserRoles(userId, true);

    const { _count, dealershipMemberships, workshopMemberships, ...userData } =
      user;

    // §28 §3.4: shape público `{ dealershipId, dealershipName, logoUrl?, role }`
    // (el campo anidado `dealership` es interno de Prisma).
    const memberships = (dealershipMemberships ?? []).map((m) => ({
      dealershipId: m.dealershipId,
      dealershipName: m.dealership.name,
      logoUrl: m.dealership.logoUrl,
      role: m.role,
    }));

    // El rol del taller suma `permissions` (códigos planos, ordenados) para que
    // la UI pueda ocultar acciones que el backend igual va a rechazar. El
    // grafo anidado de Prisma (`permissions[].permission`) no se filtra.
    const workshopMembershipsOut = (workshopMemberships ?? []).map((m) => ({
      workshopId: m.workshopId,
      workshop: m.workshop,
      role: {
        id: m.role.id,
        code: m.role.code,
        name: m.role.name,
        permissions: (m.role.permissions ?? [])
          .map((p) => p.permission.code)
          .sort(),
      },
    }));

    return {
      ...userData,
      isVehicleOwner: _count.ownerships > 0,
      roles,
      workshopMemberships: workshopMembershipsOut,
      dealershipMemberships: memberships,
      ...(impersonation?.impersonated
        ? {
            impersonated: true,
            impersonatedBy: impersonation.impersonatedBy,
          }
        : {}),
    };
  }
}
