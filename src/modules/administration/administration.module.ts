import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AdministrationController } from './controllers/administration.controller';
import { AuthorizationModule } from '../../common/authorization.module';
import { WorkshopsModule } from '../workshops/workshops.module';
import { envs } from '../../config/envs';
import { AssignSystemRoleHandler } from './commands/assign-system-role/assign-system-role.handler';
import { RevokeSystemRoleHandler } from './commands/revoke-system-role/revoke-system-role.handler';
import { UpdateUserStatusHandler } from './commands/update-user-status/update-user-status.handler';
import { DeleteUserHandler } from './commands/delete-user/delete-user.handler';
import { UpdateWorkshopStatusHandler } from './commands/update-workshop-status/update-workshop-status.handler';
import { UpdateRolePermissionsHandler } from './commands/update-role-permissions/update-role-permissions.handler';
import { ImpersonateHandler } from './commands/impersonate/impersonate.handler';
import { ListUsersHandler } from './queries/list-users.handler';
import { ListWorkshopsHandler } from './queries/list-workshops.handler';
import { ListVehiclesHandler } from './queries/list-vehicles.handler';
import { ListPermissionsHandler } from './queries/list-permissions.handler';
import { GetRolePermissionsHandler } from './queries/get-role-permissions.handler';
import { ListSystemRolesHandler } from './queries/list-system-roles.handler';
import { GetUserHandler } from './queries/get-user.handler';
import { GetWorkshopHandler } from './queries/get-workshop.handler';
import { GetWorkshopMembersHandler } from './queries/get-workshop-members.handler';
import { GetVehicleHandler } from './queries/get-vehicle.handler';
import { CreateWorkshopHandler } from './commands/create-workshop/create-workshop.handler';
import { UpdateWorkshopHandler } from './commands/update-workshop/update-workshop.handler';
import { DeleteWorkshopHandler } from './commands/delete-workshop/delete-workshop.handler';
import { AddMemberHandler } from './commands/add-member/add-member.handler';
import { UpdateMemberRoleHandler } from './commands/update-member-role/update-member-role.handler';
import { RemoveMemberHandler } from './commands/remove-member/remove-member.handler';
import { CreateBranchHandler } from './commands/create-branch/create-branch.handler';
import { UpdateBranchHandler } from './commands/update-branch/update-branch.handler';
import { DeleteBranchHandler } from './commands/delete-branch/delete-branch.handler';
import { SetBusinessHoursHandler } from './commands/set-business-hours/set-business-hours.handler';
import { CreateSpecialtyHandler } from './commands/create-specialty/create-specialty.handler';
import { UpdateSpecialtyHandler } from './commands/update-specialty/update-specialty.handler';
import { DeleteSpecialtyHandler } from './commands/delete-specialty/delete-specialty.handler';
import { ListAdminSpecialtiesHandler } from './queries/list-specialties/list-specialties.handler';
import { CreateServiceTypeHandler } from './commands/create-service-type/create-service-type.handler';
import { UpdateServiceTypeHandler } from './commands/update-service-type/update-service-type.handler';
import { DeleteServiceTypeHandler } from './commands/delete-service-type/delete-service-type.handler';
import { SetServiceTypeSpecialtiesHandler } from './commands/set-service-type-specialties/set-service-type-specialties.handler';
import { ListAdminServiceTypesHandler } from './queries/list-service-types/list-service-types.handler';
import { ListRolesHandler } from '../workshops/queries/list-roles/list-roles.handler';
import { CreateDealershipHandler } from './commands/create-dealership/create-dealership.handler';
import { ReinviteDealershipInvitationHandler } from './commands/reinvite-dealership-invitation/reinvite-dealership-invitation.handler';
import { ListDealershipsHandler } from './queries/list-dealerships/list-dealerships.handler';
import { GetDealershipMembersHandler } from './queries/get-dealership-members.handler';
import { GetDealershipHandler } from './queries/get-dealership.handler';
import { ReinviteWorkshopInvitationHandler } from './commands/reinvite-workshop-invitation/reinvite-workshop-invitation.handler';
import { InvitePlatformUserHandler } from './commands/invite-platform-user/invite-platform-user.handler';
import { UpdateDealershipHandler } from './commands/update-dealership/update-dealership.handler';
import { UpdateDealershipStatusHandler } from './commands/update-dealership-status/update-dealership-status.handler';
import { RevokeClaimHandler } from '../vehicle-claims/commands/revoke-claim/revoke-claim.handler';
import { AddDealershipMemberHandler } from './commands/add-dealership-member/add-dealership-member.handler';
import { UpdateDealershipMemberRoleHandler } from './commands/update-dealership-member-role/update-dealership-member-role.handler';
import { RemoveDealershipMemberHandler } from './commands/remove-dealership-member/remove-dealership-member.handler';
import { ListRolesHandler as ListDealershipRolesHandler } from '../dealerships/queries/list-roles/list-roles.handler';
import { CreatePermissionHandler } from './commands/create-permission/create-permission.handler';
import { UpdatePermissionHandler } from './commands/update-permission/update-permission.handler';
import { DeletePermissionHandler } from './commands/delete-permission/delete-permission.handler';
import { CreateRoleHandler as CreateWorkshopRoleHandler } from '../workshops/commands/create-role/create-role.handler';
import { UpdateRoleHandler as UpdateWorkshopRoleHandler } from '../workshops/commands/update-role/update-role.handler';
import { DeleteRoleHandler as DeleteWorkshopRoleHandler } from '../workshops/commands/delete-role/delete-role.handler';
import { CreateRoleHandler as CreateDealershipRoleHandler } from '../dealerships/commands/create-role/create-role.handler';
import { UpdateRoleHandler as UpdateDealershipRoleHandler } from '../dealerships/commands/update-role/update-role.handler';
import { DeleteRoleHandler as DeleteDealershipRoleHandler } from '../dealerships/commands/delete-role/delete-role.handler';

@Module({
  imports: [
    AuthorizationModule,
    WorkshopsModule,
    JwtModule.register({
      secret: envs.JWT_SECRET,
      signOptions: { expiresIn: parseInt(envs.JWT_ACCESS_EXPIRES_IN) },
    }),
  ],
  controllers: [AdministrationController],
  providers: [
    AssignSystemRoleHandler,
    RevokeSystemRoleHandler,
    UpdateUserStatusHandler,
    DeleteUserHandler,
    UpdateWorkshopStatusHandler,
    UpdateRolePermissionsHandler,
    ImpersonateHandler,
    ListUsersHandler,
    ListWorkshopsHandler,
    ListPermissionsHandler,
    GetRolePermissionsHandler,
    ListVehiclesHandler,
    GetVehicleHandler,
    GetWorkshopHandler,
    ListRolesHandler,
    GetWorkshopMembersHandler,
    ListSystemRolesHandler,
    GetUserHandler,
    CreateWorkshopHandler,
    UpdateWorkshopHandler,
    DeleteWorkshopHandler,
    AddMemberHandler,
    UpdateMemberRoleHandler,
    RemoveMemberHandler,
    CreateBranchHandler,
    UpdateBranchHandler,
    DeleteBranchHandler,
    SetBusinessHoursHandler,
    CreateSpecialtyHandler,
    UpdateSpecialtyHandler,
    DeleteSpecialtyHandler,
    ListAdminSpecialtiesHandler,
    CreateServiceTypeHandler,
    UpdateServiceTypeHandler,
    DeleteServiceTypeHandler,
    SetServiceTypeSpecialtiesHandler,
    ListAdminServiceTypesHandler,
    CreateDealershipHandler,
    ReinviteDealershipInvitationHandler,
    ListDealershipsHandler,
    GetDealershipHandler,
    ReinviteWorkshopInvitationHandler,
    InvitePlatformUserHandler,
    UpdateDealershipHandler,
    UpdateDealershipStatusHandler,
    // Membresías de concesionaria desde el panel admin (espejo de talleres).
    GetDealershipMembersHandler,
    AddDealershipMemberHandler,
    UpdateDealershipMemberRoleHandler,
    RemoveDealershipMemberHandler,
    ListDealershipRolesHandler,
    // C-6 / F-8: revoke admin reusa el handler del módulo de reclamos
    // (patrón de reuso cross-module de ListRolesHandler).
    RevokeClaimHandler,
    // CRUD de permisos (solo super_admin) y roles de talleres/concesionarias.
    CreatePermissionHandler,
    UpdatePermissionHandler,
    DeletePermissionHandler,
    CreateWorkshopRoleHandler,
    UpdateWorkshopRoleHandler,
    DeleteWorkshopRoleHandler,
    CreateDealershipRoleHandler,
    UpdateDealershipRoleHandler,
    DeleteDealershipRoleHandler,
  ],
})
export class AdministrationModule {}
