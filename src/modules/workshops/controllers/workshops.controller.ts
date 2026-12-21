import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../../common/types/auth.types';
import { JwtAuthGuard } from '../../auth/strategies/jwt-auth.guard';
import { WorkshopGuard } from '../../../common/guards/workshop.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { Permissions } from '../../../common/decorators/permissions.decorator';
import { ContextGuard } from '../../../common/context/guards/context.guard';
import { ActiveContext } from '../../../common/context/decorators/current-context.decorator';
import type { CurrentContext } from '../../../common/context/interfaces/current-context.interface';
import { UpdateWorkshopDto } from '../dto/update-workshop.dto';
import { CreateBranchDto } from '../dto/create-branch.dto';
import { UpdateBranchDto } from '../dto/update-branch.dto';
import { InviteMemberDto } from '../dto/invite-member.dto';
import { AcceptInvitationDto } from '../dto/accept-invitation.dto';
import { UpdateMemberRoleDto } from '../dto/update-member-role.dto';
import { SetBusinessHoursDto } from '../dto/set-business-hours.dto';
import { WorkshopResponseDto } from '../dto/workshop-response.dto';
import { MemberResponseDto } from '../dto/member-response.dto';
import { InvitationResponseDto } from '../dto/invitation-response.dto';
import { UpdateWorkshopCommand } from '../commands/update-workshop/update-workshop.command';
import { UpdateWorkshopHandler } from '../commands/update-workshop/update-workshop.handler';
import { CreateBranchCommand } from '../commands/create-branch/create-branch.command';
import { CreateBranchHandler } from '../commands/create-branch/create-branch.handler';
import { UpdateBranchCommand } from '../commands/update-branch/update-branch.command';
import { UpdateBranchHandler } from '../commands/update-branch/update-branch.handler';
import { InviteMemberCommand } from '../commands/invite-member/invite-member.command';
import { InviteMemberHandler } from '../commands/invite-member/invite-member.handler';
import { AcceptInvitationCommand } from '../commands/accept-invitation/accept-invitation.command';
import { AcceptInvitationHandler } from '../commands/accept-invitation/accept-invitation.handler';
import { UpdateMemberRoleCommand } from '../commands/update-member-role/update-member-role.command';
import { UpdateMemberRoleHandler } from '../commands/update-member-role/update-member-role.handler';
import { RemoveMemberCommand } from '../commands/remove-member/remove-member.command';
import { RemoveMemberHandler } from '../commands/remove-member/remove-member.handler';
import { SetBusinessHoursCommand } from '../commands/set-business-hours/set-business-hours.command';
import { SetBusinessHoursHandler } from '../commands/set-business-hours/set-business-hours.handler';
import { GetWorkshopHandler } from '../queries/get-workshop/get-workshop.handler';
import { ListWorkshopsHandler } from '../queries/list-workshops/list-workshops.handler';
import { GetMembersHandler } from '../queries/get-members/get-members.handler';
import { GetInvitationsHandler } from '../queries/get-invitations/get-invitations.handler';
import { AddSpecialtyCommand } from '../commands/add-specialty/add-specialty.command';
import { AddSpecialtyHandler } from '../commands/add-specialty/add-specialty.handler';
import { RemoveSpecialtyCommand } from '../commands/remove-specialty/remove-specialty.command';
import { RemoveSpecialtyHandler } from '../commands/remove-specialty/remove-specialty.handler';
import {
  ListWorkshopSpecialtiesHandler,
  ListPublicSpecialtiesHandler,
} from '../queries/list-specialties/list-specialties.handler';
import { SpecialtyResponseDto } from '../dto/specialty-response.dto';
import { CreateRoleDto } from '../dto/create-role.dto';
import { UpdateRoleDto } from '../dto/update-role.dto';
import { CreateRoleCommand } from '../commands/create-role/create-role.command';
import { CreateRoleHandler } from '../commands/create-role/create-role.handler';
import { UpdateRoleCommand } from '../commands/update-role/update-role.command';
import { UpdateRoleHandler } from '../commands/update-role/update-role.handler';
import { DeleteRoleCommand } from '../commands/delete-role/delete-role.command';
import { DeleteRoleHandler } from '../commands/delete-role/delete-role.handler';
import { ListRolesHandler } from '../queries/list-roles/list-roles.handler';
import { ListAssignablePermissionsHandler } from '../queries/list-assignable-permissions/list-assignable-permissions.handler';

@Controller('workshops')
@UseGuards(JwtAuthGuard)
export class WorkshopsController {
  constructor(
    private readonly updateWorkshopHandler: UpdateWorkshopHandler,
    private readonly createBranchHandler: CreateBranchHandler,
    private readonly updateBranchHandler: UpdateBranchHandler,
    private readonly inviteMemberHandler: InviteMemberHandler,
    private readonly acceptInvitationHandler: AcceptInvitationHandler,
    private readonly updateMemberRoleHandler: UpdateMemberRoleHandler,
    private readonly removeMemberHandler: RemoveMemberHandler,
    private readonly setBusinessHoursHandler: SetBusinessHoursHandler,
    private readonly getWorkshopHandler: GetWorkshopHandler,
    private readonly listWorkshopsHandler: ListWorkshopsHandler,
    private readonly getMembersHandler: GetMembersHandler,
    private readonly getInvitationsHandler: GetInvitationsHandler,
    private readonly addSpecialtyHandler: AddSpecialtyHandler,
    private readonly removeSpecialtyHandler: RemoveSpecialtyHandler,
    private readonly listWorkshopSpecialtiesHandler: ListWorkshopSpecialtiesHandler,
    private readonly createRoleHandler: CreateRoleHandler,
    private readonly updateRoleHandler: UpdateRoleHandler,
    private readonly deleteRoleHandler: DeleteRoleHandler,
    private readonly listRolesHandler: ListRolesHandler,
    private readonly listAssignablePermissionsHandler: ListAssignablePermissionsHandler,
  ) {}

  /**
   * En contexto WORKSHOP el taller efectivo es siempre el del contexto:
   * un `params.id` distinto no puede cambiar el tenant de la lectura.
   */
  private assertWorkshopParamMatchesContext(
    workshopId: string,
    ctx: CurrentContext,
  ): void {
    if (ctx.type === 'WORKSHOP' && ctx.workshopId !== workshopId) {
      throw new ForbiddenException(
        'Workshop does not match the active context',
      );
    }
  }

  /** En WORKSHOP el tenant efectivo es el del contexto (R5). */
  private effectiveWorkshopId(workshopId: string, ctx: CurrentContext): string {
    this.assertWorkshopParamMatchesContext(workshopId, ctx);
    return ctx.type === 'WORKSHOP' ? ctx.workshopId : workshopId;
  }

  @Get()
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.listWorkshopsHandler.execute({
      userId: user.id,
      page,
      limit,
    });
  }

  @Get(':id')
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const workshop = await this.getWorkshopHandler.execute(id, user.id);
    return WorkshopResponseDto.from(workshop);
  }

  @Patch(':id')
  @UseGuards(WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.update')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateWorkshopDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.updateWorkshopHandler.execute(
      new UpdateWorkshopCommand(id, dto, user.id),
    );
  }

  @Post(':id/branches')
  @UseGuards(WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.branch.create')
  async createBranch(
    @Param('id') workshopId: string,
    @Body() dto: CreateBranchDto,
  ) {
    return this.createBranchHandler.execute(
      new CreateBranchCommand(workshopId, dto),
    );
  }

  @Patch(':id/branches/:branchId')
  @UseGuards(WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.branch.update')
  async updateBranch(
    @Param('id') workshopId: string,
    @Param('branchId') branchId: string,
    @Body() dto: UpdateBranchDto,
  ) {
    return this.updateBranchHandler.execute(
      new UpdateBranchCommand(workshopId, branchId, dto),
    );
  }

  @Post(':id/invitations')
  @UseGuards(WorkshopGuard, PermissionsGuard)
  @Permissions('member.invite')
  async invite(
    @Param('id') workshopId: string,
    @Body() dto: InviteMemberDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const invitation = await this.inviteMemberHandler.execute(
      new InviteMemberCommand(workshopId, dto, user.id),
    );
    return InvitationResponseDto.from(invitation);
  }

  @Get(':id/members')
  @UseGuards(ContextGuard, WorkshopGuard, PermissionsGuard)
  @Permissions('member.list')
  async getMembers(
    @Param('id') workshopId: string,
    @ActiveContext() ctx: CurrentContext,
  ) {
    this.assertWorkshopParamMatchesContext(workshopId, ctx);
    const members = await this.getMembersHandler.execute(workshopId);
    return members.map(MemberResponseDto.from);
  }

  @Get(':id/invitations')
  @UseGuards(ContextGuard, WorkshopGuard, PermissionsGuard)
  @Permissions('member.invitation.list')
  async getInvitations(
    @Param('id') workshopId: string,
    @ActiveContext() ctx: CurrentContext,
  ) {
    this.assertWorkshopParamMatchesContext(workshopId, ctx);
    const invitations = await this.getInvitationsHandler.execute(workshopId);
    // Fase C: el token de invitación se entrega una sola vez al crear;
    // el listado nunca lo expone (ni PII de quien invitó).
    return invitations.map((invitation) =>
      InvitationResponseDto.fromList(invitation),
    );
  }

  @Patch(':id/members/:memberId/role')
  @UseGuards(ContextGuard, WorkshopGuard, PermissionsGuard)
  @Permissions('member.role.update')
  async updateMemberRole(
    @Param('id') workshopId: string,
    @Param('memberId') memberId: string,
    @Body() dto: UpdateMemberRoleDto,
    @CurrentUser() user: AuthenticatedUser,
    @ActiveContext() ctx: CurrentContext,
  ) {
    return this.updateMemberRoleHandler.execute(
      new UpdateMemberRoleCommand(
        memberId,
        dto.roleId,
        user.id,
        this.effectiveWorkshopId(workshopId, ctx),
      ),
    );
  }

  @Delete(':id/members/:memberId')
  @UseGuards(ContextGuard, WorkshopGuard, PermissionsGuard)
  @Permissions('member.remove')
  async removeMember(
    @Param('id') workshopId: string,
    @Param('memberId') memberId: string,
    @ActiveContext() ctx: CurrentContext,
  ) {
    await this.removeMemberHandler.execute(
      new RemoveMemberCommand(
        memberId,
        this.effectiveWorkshopId(workshopId, ctx),
      ),
    );
  }

  @Post(':id/branches/:branchId/hours')
  @UseGuards(WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.hours.set')
  async setBusinessHours(
    @Param('id') workshopId: string,
    @Param('branchId') branchId: string,
    @Body() dto: SetBusinessHoursDto,
    @ActiveContext() ctx?: CurrentContext,
  ) {
    // Tenant efectivo: el contexto WORKSHOP si existe, si no `:id`
    // (WorkshopGuard valida la membresía con el mismo criterio).
    const tenantWorkshopId =
      ctx?.type === 'WORKSHOP'
        ? this.effectiveWorkshopId(workshopId, ctx)
        : workshopId;
    return this.setBusinessHoursHandler.execute(
      new SetBusinessHoursCommand(tenantWorkshopId, branchId, dto),
    );
  }

  @Get(':id/specialties')
  @UseGuards(ContextGuard, WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.specialties.list')
  async listSpecialties(
    @Param('id') workshopId: string,
    @ActiveContext() ctx: CurrentContext,
  ) {
    this.assertWorkshopParamMatchesContext(workshopId, ctx);
    const items = await this.listWorkshopSpecialtiesHandler.execute(workshopId);
    return items.map((item) => ({
      id: item.specialty.id,
      code: item.specialty.code,
      name: item.specialty.name,
      description: item.specialty.description,
    }));
  }

  @Post(':id/specialties')
  @UseGuards(WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.specialties.manage')
  async addSpecialty(
    @Param('id') workshopId: string,
    @Body('specialtyId') specialtyId: string,
  ) {
    const ws = await this.addSpecialtyHandler.execute(
      new AddSpecialtyCommand(workshopId, specialtyId),
    );
    return SpecialtyResponseDto.from(ws.specialty);
  }

  @Delete(':id/specialties/:specialtyId')
  @UseGuards(WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.specialties.manage')
  async removeSpecialty(
    @Param('id') workshopId: string,
    @Param('specialtyId') specialtyId: string,
  ) {
    await this.removeSpecialtyHandler.execute(
      new RemoveSpecialtyCommand(workshopId, specialtyId),
    );
  }

  @Get(':id/roles')
  @UseGuards(ContextGuard, WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.roles.list')
  async listRoles(
    @Param('id') workshopId: string,
    @ActiveContext() ctx: CurrentContext,
  ) {
    this.assertWorkshopParamMatchesContext(workshopId, ctx);
    return this.listRolesHandler.execute(workshopId);
  }

  /**
   * Catálogo acotado de permisos asignables a roles del taller: excluye los
   * módulos de plataforma (`admin`) que no pueden asignarse a un rol de tenant.
   */
  @Get(':id/permissions')
  @UseGuards(ContextGuard, WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.roles.list')
  async listAssignablePermissions(
    @Param('id') workshopId: string,
    @ActiveContext() ctx: CurrentContext,
  ) {
    this.assertWorkshopParamMatchesContext(workshopId, ctx);
    return this.listAssignablePermissionsHandler.execute();
  }

  @Post(':id/roles')
  @UseGuards(WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.roles.create')
  async createRole(
    @Param('id') workshopId: string,
    @Body() dto: CreateRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.createRoleHandler.execute(
      new CreateRoleCommand(workshopId, dto, user.id),
    );
  }

  @Patch(':id/roles/:roleId')
  @UseGuards(WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.roles.update')
  async updateRole(
    @Param('id') workshopId: string,
    @Param('roleId') roleId: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.updateRoleHandler.execute(
      new UpdateRoleCommand(workshopId, roleId, dto, user.id),
    );
  }

  @Delete(':id/roles/:roleId')
  @UseGuards(WorkshopGuard, PermissionsGuard)
  @Permissions('workshop.roles.delete')
  async deleteRole(
    @Param('id') workshopId: string,
    @Param('roleId') roleId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.deleteRoleHandler.execute(
      new DeleteRoleCommand(workshopId, roleId, user.id),
    );
  }

  @Post('invitations/accept')
  async acceptInvitation(
    @Body() dto: AcceptInvitationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const member = await this.acceptInvitationHandler.execute(
      new AcceptInvitationCommand(dto.token, user.id, user.email),
    );
    return MemberResponseDto.from(member);
  }
}
