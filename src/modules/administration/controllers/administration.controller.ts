import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { ThrottlerGuard } from '@nestjs/throttler';
import { impersonationTokenCookieOptions } from '../../../config/cookies.config';
import { JwtAuthGuard } from '../../auth/strategies/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { Permissions } from '../../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../common/types/auth.types';
import { AssignSystemRoleDto } from '../dto/assign-system-role.dto';
import { RevokeSystemRoleDto } from '../dto/revoke-system-role.dto';
import { UpdateUserStatusDto } from '../dto/update-user-status.dto';
import { UpdateWorkshopStatusDto } from '../dto/update-workshop-status.dto';
import { SystemRoleResponseDto } from '../dto/system-role-response.dto';
import { UserAdminResponseDto } from '../dto/user-response.dto';
import { UserDetailAdminResponseDto } from '../dto/user-detail-response.dto';
import { WorkshopAdminResponseDto } from '../dto/workshop-response.dto';
import { WorkshopDetailAdminResponseDto } from '../dto/workshop-detail-response.dto';
import { WorkshopMemberAdminResponseDto } from '../dto/workshop-member-response.dto';
import { VehicleAdminResponseDto } from '../dto/vehicle-response.dto';
import { VehicleDetailAdminResponseDto } from '../dto/vehicle-detail-response.dto';
import { PermissionResponseDto } from '../dto/permission-response.dto';
import { RolePermissionsResponseDto } from '../dto/role-permissions-response.dto';
import { UpdateRolePermissionsDto } from '../dto/update-role-permissions.dto';
import { CreateWorkshopOnboardingDto } from '../dto/create-workshop-onboarding.dto';
import { UpdateWorkshopDto } from '../dto/update-workshop.dto';
import { AddMemberDto } from '../dto/add-member.dto';
import { CreateBranchDto } from '../dto/create-branch.dto';
import { UpdateBranchDto } from '../dto/update-branch.dto';
import { SetBusinessHoursDto } from '../dto/set-business-hours.dto';
import { CreateSpecialtyDto } from '../dto/create-specialty.dto';
import { UpdateSpecialtyDto } from '../dto/update-specialty.dto';
import { AssignSystemRoleCommand } from '../commands/assign-system-role/assign-system-role.command';
import { AssignSystemRoleHandler } from '../commands/assign-system-role/assign-system-role.handler';
import { RevokeSystemRoleCommand } from '../commands/revoke-system-role/revoke-system-role.command';
import { RevokeSystemRoleHandler } from '../commands/revoke-system-role/revoke-system-role.handler';
import { UpdateUserStatusCommand } from '../commands/update-user-status/update-user-status.command';
import { UpdateUserStatusHandler } from '../commands/update-user-status/update-user-status.handler';
import { DeleteUserCommand } from '../commands/delete-user/delete-user.command';
import { DeleteUserHandler } from '../commands/delete-user/delete-user.handler';
import { UpdateWorkshopStatusCommand } from '../commands/update-workshop-status/update-workshop-status.command';
import { UpdateWorkshopStatusHandler } from '../commands/update-workshop-status/update-workshop-status.handler';
import { UpdateRolePermissionsCommand } from '../commands/update-role-permissions/update-role-permissions.command';
import { UpdateRolePermissionsHandler } from '../commands/update-role-permissions/update-role-permissions.handler';
import { ListUsersHandler } from '../queries/list-users.handler';
import { ListWorkshopsHandler } from '../queries/list-workshops.handler';
import { ListVehiclesHandler } from '../queries/list-vehicles.handler';
import { ListPermissionsHandler } from '../queries/list-permissions.handler';
import { GetRolePermissionsHandler } from '../queries/get-role-permissions.handler';
import { ListSystemRolesHandler } from '../queries/list-system-roles.handler';
import { GetUserHandler } from '../queries/get-user.handler';
import { GetWorkshopHandler } from '../queries/get-workshop.handler';
import { GetWorkshopMembersHandler } from '../queries/get-workshop-members.handler';
import { GetVehicleHandler } from '../queries/get-vehicle.handler';
import { CreateWorkshopCommand } from '../commands/create-workshop/create-workshop.command';
import { CreateWorkshopHandler } from '../commands/create-workshop/create-workshop.handler';
import { UpdateWorkshopCommand } from '../commands/update-workshop/update-workshop.command';
import { UpdateWorkshopHandler } from '../commands/update-workshop/update-workshop.handler';
import { DeleteWorkshopCommand } from '../commands/delete-workshop/delete-workshop.command';
import { DeleteWorkshopHandler } from '../commands/delete-workshop/delete-workshop.handler';
import { AddMemberCommand } from '../commands/add-member/add-member.command';
import { AddMemberHandler } from '../commands/add-member/add-member.handler';
import { UpdateMemberRoleCommand } from '../commands/update-member-role/update-member-role.command';
import { UpdateMemberRoleHandler } from '../commands/update-member-role/update-member-role.handler';
import { RemoveMemberCommand } from '../commands/remove-member/remove-member.command';
import { RemoveMemberHandler } from '../commands/remove-member/remove-member.handler';
import { CreateBranchCommand } from '../commands/create-branch/create-branch.command';
import { CreateBranchHandler } from '../commands/create-branch/create-branch.handler';
import { UpdateBranchCommand } from '../commands/update-branch/update-branch.command';
import { UpdateBranchHandler } from '../commands/update-branch/update-branch.handler';
import { DeleteBranchCommand } from '../commands/delete-branch/delete-branch.command';
import { DeleteBranchHandler } from '../commands/delete-branch/delete-branch.handler';
import { SetBusinessHoursCommand } from '../commands/set-business-hours/set-business-hours.command';
import { SetBusinessHoursHandler } from '../commands/set-business-hours/set-business-hours.handler';
import { CreateSpecialtyCommand } from '../commands/create-specialty/create-specialty.command';
import { CreateSpecialtyHandler } from '../commands/create-specialty/create-specialty.handler';
import { UpdateSpecialtyCommand } from '../commands/update-specialty/update-specialty.command';
import { UpdateSpecialtyHandler } from '../commands/update-specialty/update-specialty.handler';
import { DeleteSpecialtyCommand } from '../commands/delete-specialty/delete-specialty.command';
import { DeleteSpecialtyHandler } from '../commands/delete-specialty/delete-specialty.handler';
import { ListAdminSpecialtiesHandler } from '../queries/list-specialties/list-specialties.handler';
import { CreateServiceTypeDto } from '../dto/create-service-type.dto';
import { UpdateServiceTypeDto } from '../dto/update-service-type.dto';
import { SetServiceTypeSpecialtiesDto } from '../dto/set-service-type-specialties.dto';
import { ServiceTypeResponseDto } from '../dto/service-type-response.dto';
import { CreateServiceTypeCommand } from '../commands/create-service-type/create-service-type.command';
import { CreateServiceTypeHandler } from '../commands/create-service-type/create-service-type.handler';
import { UpdateServiceTypeCommand } from '../commands/update-service-type/update-service-type.command';
import { UpdateServiceTypeHandler } from '../commands/update-service-type/update-service-type.handler';
import { DeleteServiceTypeCommand } from '../commands/delete-service-type/delete-service-type.command';
import { DeleteServiceTypeHandler } from '../commands/delete-service-type/delete-service-type.handler';
import { SetServiceTypeSpecialtiesCommand } from '../commands/set-service-type-specialties/set-service-type-specialties.command';
import { SetServiceTypeSpecialtiesHandler } from '../commands/set-service-type-specialties/set-service-type-specialties.handler';
import { ListAdminServiceTypesHandler } from '../queries/list-service-types/list-service-types.handler';
import { SpecialtyResponseDto } from '../../workshops/dto/specialty-response.dto';
import { ImpersonateHandler } from '../commands/impersonate/impersonate.handler';
import { ListRolesHandler } from '../../workshops/queries/list-roles/list-roles.handler';
import { CreateDealershipDto } from '../dto/create-dealership.dto';
import { DealershipAdminResponseDto } from '../dto/dealership-response.dto';
import { CreateDealershipCommand } from '../commands/create-dealership/create-dealership.command';
import { CreateDealershipHandler } from '../commands/create-dealership/create-dealership.handler';
import { ReinviteDealershipInvitationCommand } from '../commands/reinvite-dealership-invitation/reinvite-dealership-invitation.command';
import { ReinviteDealershipInvitationHandler } from '../commands/reinvite-dealership-invitation/reinvite-dealership-invitation.handler';
import { ListDealershipsHandler } from '../queries/list-dealerships/list-dealerships.handler';
import { GetDealershipHandler } from '../queries/get-dealership.handler';
import { DealershipDetailAdminResponseDto } from '../dto/dealership-detail-response.dto';
import { ReinviteWorkshopInvitationCommand } from '../commands/reinvite-workshop-invitation/reinvite-workshop-invitation.command';
import { ReinviteWorkshopInvitationHandler } from '../commands/reinvite-workshop-invitation/reinvite-workshop-invitation.handler';
import { UpdateDealershipDto } from '../dto/update-dealership.dto';
import { UpdateDealershipStatusDto } from '../dto/update-dealership-status.dto';
import { UpdateDealershipCommand } from '../commands/update-dealership/update-dealership.command';
import { UpdateDealershipHandler } from '../commands/update-dealership/update-dealership.handler';
import { UpdateDealershipStatusCommand } from '../commands/update-dealership-status/update-dealership-status.command';
import { UpdateDealershipStatusHandler } from '../commands/update-dealership-status/update-dealership-status.handler';
import { InvitePlatformUserDto } from '../dto/invite-platform-user.dto';
import { InvitePlatformUserCommand } from '../commands/invite-platform-user/invite-platform-user.command';
import { InvitePlatformUserHandler } from '../commands/invite-platform-user/invite-platform-user.handler';
import { DealershipMemberAdminResponseDto } from '../dto/dealership-member-response.dto';
import { GetDealershipMembersHandler } from '../queries/get-dealership-members.handler';
import { AddDealershipMemberCommand } from '../commands/add-dealership-member/add-dealership-member.command';
import { AddDealershipMemberHandler } from '../commands/add-dealership-member/add-dealership-member.handler';
import { UpdateDealershipMemberRoleCommand } from '../commands/update-dealership-member-role/update-dealership-member-role.command';
import { UpdateDealershipMemberRoleHandler } from '../commands/update-dealership-member-role/update-dealership-member-role.handler';
import { RemoveDealershipMemberCommand } from '../commands/remove-dealership-member/remove-dealership-member.command';
import { RemoveDealershipMemberHandler } from '../commands/remove-dealership-member/remove-dealership-member.handler';
import { ListRolesHandler as ListDealershipRolesHandler } from '../../dealerships/queries/list-roles/list-roles.handler';
import { RevokeClaimCommand } from '../../vehicle-claims/commands/revoke-claim/revoke-claim.command';
import { RevokeClaimHandler } from '../../vehicle-claims/commands/revoke-claim/revoke-claim.handler';
import { RevokeClaimDto } from '../../vehicle-claims/dto/revoke-claim.dto';
import { CreatePermissionDto } from '../dto/create-permission.dto';
import { UpdatePermissionDto } from '../dto/update-permission.dto';
import { CreatePermissionCommand } from '../commands/create-permission/create-permission.command';
import { CreatePermissionHandler } from '../commands/create-permission/create-permission.handler';
import { UpdatePermissionCommand } from '../commands/update-permission/update-permission.command';
import { UpdatePermissionHandler } from '../commands/update-permission/update-permission.handler';
import { DeletePermissionCommand } from '../commands/delete-permission/delete-permission.command';
import { DeletePermissionHandler } from '../commands/delete-permission/delete-permission.handler';
import { CreateRoleCommand as CreateWorkshopRoleCommand } from '../../workshops/commands/create-role/create-role.command';
import { CreateRoleHandler as CreateWorkshopRoleHandler } from '../../workshops/commands/create-role/create-role.handler';
import { UpdateRoleCommand as UpdateWorkshopRoleCommand } from '../../workshops/commands/update-role/update-role.command';
import { UpdateRoleHandler as UpdateWorkshopRoleHandler } from '../../workshops/commands/update-role/update-role.handler';
import { DeleteRoleCommand as DeleteWorkshopRoleCommand } from '../../workshops/commands/delete-role/delete-role.command';
import { DeleteRoleHandler as DeleteWorkshopRoleHandler } from '../../workshops/commands/delete-role/delete-role.handler';
import { CreateRoleDto as CreateWorkshopRoleDto } from '../../workshops/dto/create-role.dto';
import { UpdateRoleDto as UpdateWorkshopRoleDto } from '../../workshops/dto/update-role.dto';
import { CreateRoleCommand as CreateDealershipRoleCommand } from '../../dealerships/commands/create-role/create-role.command';
import { CreateRoleHandler as CreateDealershipRoleHandler } from '../../dealerships/commands/create-role/create-role.handler';
import { UpdateRoleCommand as UpdateDealershipRoleCommand } from '../../dealerships/commands/update-role/update-role.command';
import { UpdateRoleHandler as UpdateDealershipRoleHandler } from '../../dealerships/commands/update-role/update-role.handler';
import { DeleteRoleCommand as DeleteDealershipRoleCommand } from '../../dealerships/commands/delete-role/delete-role.command';
import { DeleteRoleHandler as DeleteDealershipRoleHandler } from '../../dealerships/commands/delete-role/delete-role.handler';
import { CreateRoleDto as CreateDealershipRoleDto } from '../../dealerships/dto/create-role.dto';
import { UpdateRoleDto as UpdateDealershipRoleDto } from '../../dealerships/dto/update-role.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard)
export class AdministrationController {
  constructor(
    private readonly assignSystemRoleHandler: AssignSystemRoleHandler,
    private readonly revokeSystemRoleHandler: RevokeSystemRoleHandler,
    private readonly updateUserStatusHandler: UpdateUserStatusHandler,
    private readonly deleteUserHandler: DeleteUserHandler,
    private readonly listUsersHandler: ListUsersHandler,
    private readonly listWorkshopsHandler: ListWorkshopsHandler,
    private readonly getWorkshopHandler: GetWorkshopHandler,
    private readonly getWorkshopMembersHandler: GetWorkshopMembersHandler,
    private readonly listWorkshopRolesHandler: ListRolesHandler,
    private readonly updateWorkshopStatusHandler: UpdateWorkshopStatusHandler,
    private readonly listVehiclesHandler: ListVehiclesHandler,
    private readonly getVehicleHandler: GetVehicleHandler,
    private readonly listPermissionsHandler: ListPermissionsHandler,
    private readonly getRolePermissionsHandler: GetRolePermissionsHandler,
    private readonly updateRolePermissionsHandler: UpdateRolePermissionsHandler,
    private readonly listSystemRolesHandler: ListSystemRolesHandler,
    private readonly getUserHandler: GetUserHandler,
    private readonly createWorkshopHandler: CreateWorkshopHandler,
    private readonly updateWorkshopHandler: UpdateWorkshopHandler,
    private readonly deleteWorkshopHandler: DeleteWorkshopHandler,
    private readonly addMemberHandler: AddMemberHandler,
    private readonly updateMemberRoleHandler: UpdateMemberRoleHandler,
    private readonly removeMemberHandler: RemoveMemberHandler,
    private readonly createBranchHandler: CreateBranchHandler,
    private readonly updateBranchHandler: UpdateBranchHandler,
    private readonly deleteBranchHandler: DeleteBranchHandler,
    private readonly setBusinessHoursHandler: SetBusinessHoursHandler,
    private readonly createSpecialtyHandler: CreateSpecialtyHandler,
    private readonly updateSpecialtyHandler: UpdateSpecialtyHandler,
    private readonly deleteSpecialtyHandler: DeleteSpecialtyHandler,
    private readonly listAdminSpecialtiesHandler: ListAdminSpecialtiesHandler,
    private readonly createServiceTypeHandler: CreateServiceTypeHandler,
    private readonly updateServiceTypeHandler: UpdateServiceTypeHandler,
    private readonly deleteServiceTypeHandler: DeleteServiceTypeHandler,
    private readonly setServiceTypeSpecialtiesHandler: SetServiceTypeSpecialtiesHandler,
    private readonly listAdminServiceTypesHandler: ListAdminServiceTypesHandler,
    private readonly impersonateHandler: ImpersonateHandler,
    private readonly createDealershipHandler: CreateDealershipHandler,
    private readonly reinviteDealershipInvitationHandler: ReinviteDealershipInvitationHandler,
    private readonly listDealershipsHandler: ListDealershipsHandler,
    private readonly getDealershipHandler: GetDealershipHandler,
    private readonly reinviteWorkshopInvitationHandler: ReinviteWorkshopInvitationHandler,
    private readonly invitePlatformUserHandler: InvitePlatformUserHandler,
    private readonly updateDealershipHandler: UpdateDealershipHandler,
    private readonly updateDealershipStatusHandler: UpdateDealershipStatusHandler,
    private readonly revokeClaimHandler: RevokeClaimHandler,
    private readonly getDealershipMembersHandler: GetDealershipMembersHandler,
    private readonly listDealershipRolesHandler: ListDealershipRolesHandler,
    private readonly addDealershipMemberHandler: AddDealershipMemberHandler,
    private readonly updateDealershipMemberRoleHandler: UpdateDealershipMemberRoleHandler,
    private readonly removeDealershipMemberHandler: RemoveDealershipMemberHandler,
    private readonly createPermissionHandler: CreatePermissionHandler,
    private readonly updatePermissionHandler: UpdatePermissionHandler,
    private readonly deletePermissionHandler: DeletePermissionHandler,
    private readonly createWorkshopRoleHandler: CreateWorkshopRoleHandler,
    private readonly updateWorkshopRoleHandler: UpdateWorkshopRoleHandler,
    private readonly deleteWorkshopRoleHandler: DeleteWorkshopRoleHandler,
    private readonly createDealershipRoleHandler: CreateDealershipRoleHandler,
    private readonly updateDealershipRoleHandler: UpdateDealershipRoleHandler,
    private readonly deleteDealershipRoleHandler: DeleteDealershipRoleHandler,
  ) {}

  @Post('roles/assign')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.roles.assign')
  async assignRole(
    @Body() dto: AssignSystemRoleDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    await this.assignSystemRoleHandler.execute(
      new AssignSystemRoleCommand(dto.userId, dto.roleId),
      currentUser,
    );
  }

  @Delete('roles/revoke')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.roles.revoke')
  async revokeRole(
    @Body() dto: RevokeSystemRoleDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    await this.revokeSystemRoleHandler.execute(
      new RevokeSystemRoleCommand(dto.userId, dto.roleId),
      currentUser,
    );
  }

  @Get('users')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.users.list')
  async listUsers(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('role') role?: string,
    @Query('membership') membership?: string,
  ) {
    const result = await this.listUsersHandler.execute({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      q,
      status,
      role,
      membership,
    });
    return {
      data: result.data.map((u) => UserAdminResponseDto.from(u)),
      meta: result.meta,
    };
  }

  /**
   * D-106: invitación de usuario de plataforma (sección Usuarios).
   * Si la cuenta destino ya existe y está activa → se asigna el rol directo
   * (sin wizard). Si la cuenta no existe o está pending → se crea la
   * invitación; el wizard público la activa.
   * El token de invitación viaja solo por email, nunca en la respuesta.
   */
  @Post('users')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.users.manage')
  async invitePlatformUser(
    @Body() dto: InvitePlatformUserDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.invitePlatformUserHandler.execute(
      new InvitePlatformUserCommand(dto, currentUser.id),
    );
  }

  @Get('users/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.users.read')
  async getUser(@Param('id') id: string) {
    const user = await this.getUserHandler.execute(id);
    return UserDetailAdminResponseDto.from(user);
  }

  @Patch('users/:id/status')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.users.manage')
  async updateUserStatus(
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    await this.updateUserStatusHandler.execute(
      new UpdateUserStatusCommand(id, dto.status),
      currentUser,
    );
  }

  @Delete('users/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.users.delete')
  async deleteUser(
    @Param('id') id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    await this.deleteUserHandler.execute(
      new DeleteUserCommand(id),
      currentUser,
    );
  }

  /**
   * D-106: alta administrada de taller (onboarding admin).
   * Crea el taller en `pending_claim` + invitación del dueño (owner).
   * Contrato congelado: { name, taxId?, ownerEmail }.
   * El token de invitación viaja solo por email, nunca en la respuesta.
   */
  @Post('workshops')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.create')
  async createWorkshop(
    @Body() dto: CreateWorkshopOnboardingDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.createWorkshopHandler.execute(
      new CreateWorkshopCommand(dto, currentUser.id),
    );
  }

  @Get('workshops')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.list')
  async listWorkshops(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: 'pending_claim' | 'active',
    @Query('q') q?: string,
  ) {
    const result = await this.listWorkshopsHandler.execute({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      status,
      q,
    });
    return {
      data: result.data.map((w) => WorkshopAdminResponseDto.from(w)),
      meta: result.meta,
    };
  }

  /**
   * D-106: reenvío de invitación al dueño (solo pending_claim).
   * Ruta del contrato frontend congelado:
   * POST /admin/workshops/:id/invitations.
   */
  @Post('workshops/:id/invitations')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.manage')
  async reinviteWorkshop(
    @Param('id') id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.reinviteWorkshopInvitationHandler.execute(
      new ReinviteWorkshopInvitationCommand(id, currentUser.id),
    );
  }

  @Get('workshops/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.read')
  async getWorkshop(@Param('id') id: string) {
    const workshop = await this.getWorkshopHandler.execute(id);
    return WorkshopDetailAdminResponseDto.from(workshop);
  }

  @Patch('workshops/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.update')
  async updateWorkshop(
    @Param('id') id: string,
    @Body() dto: UpdateWorkshopDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.updateWorkshopHandler.execute(
      new UpdateWorkshopCommand(id, dto, currentUser.id),
    );
  }

  @Delete('workshops/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.delete')
  async deleteWorkshop(@Param('id') id: string) {
    await this.deleteWorkshopHandler.execute(new DeleteWorkshopCommand(id));
  }

  @Patch('workshops/:id/status')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.manage')
  async updateWorkshopStatus(
    @Param('id') id: string,
    @Body() dto: UpdateWorkshopStatusDto,
  ) {
    await this.updateWorkshopStatusHandler.execute(
      new UpdateWorkshopStatusCommand(id, dto.isActive),
    );
  }

  @Get('workshops/:id/members')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.members')
  async getWorkshopMembers(@Param('id') id: string) {
    const members = await this.getWorkshopMembersHandler.execute(id);
    return members.map((m) => WorkshopMemberAdminResponseDto.from(m));
  }

  @Get('workshops/:id/roles')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.roles')
  async listWorkshopRoles(@Param('id') workshopId: string) {
    return this.listWorkshopRolesHandler.execute(workshopId);
  }

  @Post('workshops/:id/roles')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.roles.manage')
  async createWorkshopRole(
    @Param('id') workshopId: string,
    @Body() dto: CreateWorkshopRoleDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.createWorkshopRoleHandler.execute(
      new CreateWorkshopRoleCommand(workshopId, dto, currentUser.id),
    );
  }

  @Patch('workshops/:id/roles/:roleId')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.roles.manage')
  async updateWorkshopRole(
    @Param('id') workshopId: string,
    @Param('roleId') roleId: string,
    @Body() dto: UpdateWorkshopRoleDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.updateWorkshopRoleHandler.execute(
      new UpdateWorkshopRoleCommand(workshopId, roleId, dto, currentUser.id),
    );
  }

  @Delete('workshops/:id/roles/:roleId')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.roles.manage')
  async deleteWorkshopRole(
    @Param('id') workshopId: string,
    @Param('roleId') roleId: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    await this.deleteWorkshopRoleHandler.execute(
      new DeleteWorkshopRoleCommand(workshopId, roleId, currentUser.id),
    );
  }

  @Post('workshops/:id/members')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.members')
  async addMember(
    @Param('id') workshopId: string,
    @Body() dto: AddMemberDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.addMemberHandler.execute(
      new AddMemberCommand(workshopId, dto, currentUser.id),
    );
  }

  @Patch('workshops/:id/members/:memberId/role')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.members')
  async updateMemberRole(
    @Param('id') workshopId: string,
    @Param('memberId') memberId: string,
    @Body('roleId') roleId: string,
  ) {
    return this.updateMemberRoleHandler.execute(
      new UpdateMemberRoleCommand(memberId, roleId, workshopId),
    );
  }

  @Delete('workshops/:id/members/:memberId')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.members')
  async removeMember(
    @Param('id') workshopId: string,
    @Param('memberId') memberId: string,
  ) {
    await this.removeMemberHandler.execute(
      new RemoveMemberCommand(memberId, workshopId),
    );
  }

  @Post('workshops/:id/branches')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.branches')
  async createBranch(
    @Param('id') workshopId: string,
    @Body() dto: CreateBranchDto,
  ) {
    return this.createBranchHandler.execute(
      new CreateBranchCommand(workshopId, dto),
    );
  }

  @Patch('workshops/:id/branches/:branchId')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.branches')
  async updateBranch(
    @Param('branchId') branchId: string,
    @Body() dto: UpdateBranchDto,
  ) {
    return this.updateBranchHandler.execute(
      new UpdateBranchCommand(branchId, dto),
    );
  }

  @Delete('workshops/:id/branches/:branchId')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.branches')
  async deleteBranch(@Param('branchId') branchId: string) {
    await this.deleteBranchHandler.execute(new DeleteBranchCommand(branchId));
  }

  @Post('workshops/:id/branches/:branchId/hours')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.workshops.branches')
  async setBusinessHours(
    @Param('id') workshopId: string,
    @Param('branchId') branchId: string,
    @Body() dto: SetBusinessHoursDto,
  ) {
    return this.setBusinessHoursHandler.execute(
      new SetBusinessHoursCommand(workshopId, branchId, dto),
    );
  }

  @Get('specialties')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.specialties.list')
  async listSpecialties() {
    const specialties = await this.listAdminSpecialtiesHandler.execute();
    return specialties.map(SpecialtyResponseDto.from);
  }

  @Post('specialties')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.specialties.create')
  async createSpecialty(@Body() dto: CreateSpecialtyDto) {
    const specialty = await this.createSpecialtyHandler.execute(
      new CreateSpecialtyCommand(dto),
    );
    return SpecialtyResponseDto.from(specialty);
  }

  @Patch('specialties/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.specialties.update')
  async updateSpecialty(
    @Param('id') id: string,
    @Body() dto: UpdateSpecialtyDto,
  ) {
    const specialty = await this.updateSpecialtyHandler.execute(
      new UpdateSpecialtyCommand(id, dto),
    );
    return SpecialtyResponseDto.from(specialty);
  }

  @Delete('specialties/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.specialties.delete')
  async deleteSpecialty(@Param('id') id: string) {
    await this.deleteSpecialtyHandler.execute(new DeleteSpecialtyCommand(id));
  }

  @Get('service-types')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.service-types.list')
  async listServiceTypes() {
    const serviceTypes = await this.listAdminServiceTypesHandler.execute();
    return serviceTypes.map(ServiceTypeResponseDto.from);
  }

  @Post('service-types')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.service-types.create')
  async createServiceType(@Body() dto: CreateServiceTypeDto) {
    const serviceType = await this.createServiceTypeHandler.execute(
      new CreateServiceTypeCommand(dto),
    );
    return {
      id: serviceType.id,
      code: serviceType.code,
      name: serviceType.name,
      description: serviceType.description,
      isActive: serviceType.isActive,
    };
  }

  @Patch('service-types/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.service-types.update')
  async updateServiceType(
    @Param('id') id: string,
    @Body() dto: UpdateServiceTypeDto,
  ) {
    const serviceType = await this.updateServiceTypeHandler.execute(
      new UpdateServiceTypeCommand(id, dto),
    );
    return {
      id: serviceType.id,
      code: serviceType.code,
      name: serviceType.name,
      description: serviceType.description,
      isActive: serviceType.isActive,
    };
  }

  @Delete('service-types/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.service-types.delete')
  async deleteServiceType(@Param('id') id: string) {
    await this.deleteServiceTypeHandler.execute(
      new DeleteServiceTypeCommand(id),
    );
  }

  @Put('service-types/:id/specialties')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.service-types.link')
  async setServiceTypeSpecialties(
    @Param('id') id: string,
    @Body() dto: SetServiceTypeSpecialtiesDto,
  ) {
    const serviceType = await this.setServiceTypeSpecialtiesHandler.execute(
      new SetServiceTypeSpecialtiesCommand(id, dto),
    );
    return ServiceTypeResponseDto.from(serviceType);
  }

  @Get('vehicles')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.vehicles.list')
  async listVehicles(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const result = await this.listVehiclesHandler.execute({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
    return {
      data: result.data.map((v) => VehicleAdminResponseDto.from(v)),
      meta: result.meta,
    };
  }

  @Get('vehicles/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.vehicles.read')
  async getVehicle(@Param('id') id: string) {
    const vehicle = await this.getVehicleHandler.execute(id);
    return VehicleDetailAdminResponseDto.from(vehicle);
  }

  @Get('permissions')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.permissions.list')
  async listPermissions(@Query('module') module?: string) {
    const perms = await this.listPermissionsHandler.execute(module);
    return perms.map((p) => PermissionResponseDto.from(p));
  }

  @Post('permissions')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.permissions.create')
  async createPermission(@Body() dto: CreatePermissionDto) {
    const permission = await this.createPermissionHandler.execute(
      new CreatePermissionCommand(dto),
    );
    return PermissionResponseDto.from(permission);
  }

  @Patch('permissions/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.permissions.update')
  async updatePermission(
    @Param('id') id: string,
    @Body() dto: UpdatePermissionDto,
  ) {
    const permission = await this.updatePermissionHandler.execute(
      new UpdatePermissionCommand(id, dto),
    );
    return PermissionResponseDto.from(permission);
  }

  @Delete('permissions/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.permissions.delete')
  async deletePermission(@Param('id') id: string) {
    await this.deletePermissionHandler.execute(new DeletePermissionCommand(id));
  }

  @Get('roles')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.roles.list')
  async listRoles() {
    const roles = await this.listSystemRolesHandler.execute();
    return roles.map((r) => SystemRoleResponseDto.from(r));
  }

  @Get('roles/:id/permissions')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.permissions.list')
  async getRolePermissions(@Param('id') id: string) {
    const role = await this.getRolePermissionsHandler.execute(id);
    return RolePermissionsResponseDto.from(role);
  }

  @Put('roles/:id/permissions')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.permissions.manage')
  async updateRolePermissions(
    @Param('id') id: string,
    @Body() dto: UpdateRolePermissionsDto,
  ) {
    await this.updateRolePermissionsHandler.execute(
      new UpdateRolePermissionsCommand(id, dto.permissionIds),
    );
  }

  @Post('users/:id/impersonate')
  // Wave P2 — B4: rate limit against impersonation abuse (admin token refresh).
  @UseGuards(ThrottlerGuard, PermissionsGuard)
  @Permissions('admin.users.manage')
  async impersonate(
    @Param('id') id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    // D-016 A2: the admin access token is no longer persisted. The admin is
    // authenticated by the class-level JwtAuthGuard + PermissionsGuard; the
    // impersonated token is signed with exp aligned to the 1h window.
    const result = await this.impersonateHandler.execute(id, currentUser.id);

    res.cookie(
      'access_token',
      result.impersonatedToken,
      impersonationTokenCookieOptions,
    );

    return { user: result.user };
  }

  /**
   * D-106: alta administrada de concesionaria (onboarding admin).
   * Crea la dealership en `pending_claim` + invitación del dueño (owner).
   * El token de invitación viaja solo por email, nunca en la respuesta.
   */
  @Post('dealerships')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.create')
  async createDealership(
    @Body() dto: CreateDealershipDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.createDealershipHandler.execute(
      new CreateDealershipCommand(dto, currentUser.id),
    );
  }

  @Get('dealerships')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.list')
  async listDealerships(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: 'pending_claim' | 'active',
    @Query('q') q?: string,
  ) {
    const result = await this.listDealershipsHandler.execute({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      status,
      q,
    });
    return {
      data: result.data.map((d) => DealershipAdminResponseDto.from(d)),
      meta: result.meta,
    };
  }

  @Get('dealerships/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.read')
  async getDealership(@Param('id') id: string) {
    const dealership = await this.getDealershipHandler.execute(id);
    return DealershipDetailAdminResponseDto.from(dealership);
  }

  /**
   * P1/P7: edición de identidad y contacto de la concesionaria.
   * PATCH parcial (solo campos modificados o null para limpiar).
   * Devuelve el detalle completo (contrato congelado AdminDealershipDetail).
   */
  @Patch('dealerships/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.update')
  async updateDealership(
    @Param('id') id: string,
    @Body() dto: UpdateDealershipDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    await this.updateDealershipHandler.execute(
      new UpdateDealershipCommand(id, dto),
      currentUser,
    );
    const dealership = await this.getDealershipHandler.execute(id);
    return DealershipDetailAdminResponseDto.from(dealership);
  }

  /**
   * P2: habilitar/deshabilitar la concesionaria (`isActive`).
   * Devuelve el detalle completo (P7).
   */
  @Patch('dealerships/:id/status')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.manage')
  async updateDealershipStatus(
    @Param('id') id: string,
    @Body() dto: UpdateDealershipStatusDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    await this.updateDealershipStatusHandler.execute(
      new UpdateDealershipStatusCommand(id, dto.isActive, dto.reason),
      currentUser,
    );
    const dealership = await this.getDealershipHandler.execute(id);
    return DealershipDetailAdminResponseDto.from(dealership);
  }

  /**
   * D-106: reenvío de invitación al dueño (solo pending_claim).
   * Ruta del contrato frontend congelado: POST /admin/dealerships/:id/invitations.
   */
  @Post('dealerships/:id/invitations')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.manage')
  async reinviteDealership(
    @Param('id') id: string,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.reinviteDealershipInvitationHandler.execute(
      new ReinviteDealershipInvitationCommand(id, currentUser.id),
    );
  }

  /**
   * Alta administrada de miembro de concesionaria (superadmin/admin).
   * Espejo del endpoint de miembros de taller (`admin.workshops.members`),
   * con permiso propio `admin.dealerships.members`. Alta directa (sin
   * invitación): si existía una membresía `inactive` previa, se reactiva.
   */
  @Get('dealerships/:id/members')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.members')
  async getDealershipMembers(@Param('id') id: string) {
    const members = await this.getDealershipMembersHandler.execute(id);
    return members.map((m) => DealershipMemberAdminResponseDto.from(m));
  }

  @Get('dealerships/:id/roles')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.members')
  async listDealershipRoles(@Param('id') dealershipId: string) {
    return this.listDealershipRolesHandler.execute(dealershipId);
  }

  @Post('dealerships/:id/roles')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.roles.manage')
  async createDealershipRole(
    @Param('id') dealershipId: string,
    @Body() dto: CreateDealershipRoleDto,
  ) {
    return this.createDealershipRoleHandler.execute(
      new CreateDealershipRoleCommand(dealershipId, dto),
    );
  }

  @Patch('dealerships/:id/roles/:roleId')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.roles.manage')
  async updateDealershipRole(
    @Param('id') dealershipId: string,
    @Param('roleId') roleId: string,
    @Body() dto: UpdateDealershipRoleDto,
  ) {
    return this.updateDealershipRoleHandler.execute(
      new UpdateDealershipRoleCommand(dealershipId, roleId, dto),
    );
  }

  @Delete('dealerships/:id/roles/:roleId')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.roles.manage')
  async deleteDealershipRole(
    @Param('id') dealershipId: string,
    @Param('roleId') roleId: string,
  ) {
    await this.deleteDealershipRoleHandler.execute(
      new DeleteDealershipRoleCommand(dealershipId, roleId),
    );
  }

  @Post('dealerships/:id/members')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.members')
  async addDealershipMember(
    @Param('id') dealershipId: string,
    @Body() dto: AddMemberDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.addDealershipMemberHandler.execute(
      new AddDealershipMemberCommand(dealershipId, dto, currentUser.id),
    );
  }

  @Patch('dealerships/:id/members/:memberId/role')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.members')
  async updateDealershipMemberRole(
    @Param('memberId') memberId: string,
    @Body('roleId') roleId: string,
  ) {
    return this.updateDealershipMemberRoleHandler.execute(
      new UpdateDealershipMemberRoleCommand(memberId, roleId),
    );
  }

  @Delete('dealerships/:id/members/:memberId')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.dealerships.members')
  async removeDealershipMember(@Param('memberId') memberId: string) {
    await this.removeDealershipMemberHandler.execute(
      new RemoveDealershipMemberCommand(memberId),
    );
  }

  /**
   * C-6 / F-8: revocación de un reclamo desde la plataforma.
   *
   * `POST /api/admin/vehicle-claims/:id/revoke` — reusa `RevokeClaimHandler`
   * con contexto admin: sin `ContextGuard` ni `WorkshopOnlyGuard` (el
   * endpoint opera sin contexto WORKSHOP), lookup solo por `id` y motivo
   * canónico `by_admin` (auditoría `revokedByUserId` = admin; F-8 descarta
   * la impersonación por eso). `@HttpCode(200)` porque los POST de este
   * controller responden 201 por default y el contrato pide el 200 del
   * revoke del taller. `manual_review` sigue en 409 (cerrar con `reject`,
   * T12 — pendiente de decisión de producto en el diseño §5.3).
   */
  @Post('vehicle-claims/:id/revoke')
  @HttpCode(HttpStatus.OK)
  @UseGuards(PermissionsGuard)
  @Permissions('admin.vehicle-claims.manage')
  async revokeVehicleClaim(
    @Param('id') id: string,
    @Body() dto: RevokeClaimDto,
    @CurrentUser() currentUser: AuthenticatedUser,
  ) {
    return this.revokeClaimHandler.execute(
      new RevokeClaimCommand(
        id,
        { type: 'admin' },
        currentUser.id,
        dto.reason ?? null,
      ),
    );
  }
}
