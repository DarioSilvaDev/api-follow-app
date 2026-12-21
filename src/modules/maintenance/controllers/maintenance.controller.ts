import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { Permissions } from '../../../common/decorators/permissions.decorator';
import { ConditionalPermissions } from '../../../common/decorators/conditional-permissions.decorator';
import type { AuthenticatedUser } from '../../../common/types/auth.types';
import { JwtAuthGuard } from '../../auth/strategies/jwt-auth.guard';
import { ConditionalPermissionsGuard } from '../../../common/guards/conditional-permissions.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { WorkshopOnlyGuard } from '../../../common/guards/workshop-only.guard';
import { EstimateStatusPermissionsGuard } from '../guards/estimate-status-permissions.guard';
import { ContextGuard } from '../../../common/context/guards/context.guard';
import { ActiveContext } from '../../../common/context/decorators/current-context.decorator';
import type { CurrentContext } from '../../../common/context/interfaces/current-context.interface';
import { PrismaService } from '../../../common/database/prisma.service';
import { VehicleAccessService } from '../../../common/authorization/vehicle-access.service';
import { PermissionResolver } from '../../../common/authorization/permission-resolver.service';
import { hasSuperAdminRole } from '../../../common/authorization/super-admin.service';
import { AppointmentStatus, WorkOrderStatus } from '@prisma/client';
import {
  CreateAppointmentDto,
  UpdateAppointmentDto,
  CreateWorkOrderDto,
  AddWorkOrderItemDto,
  CreateServiceRecordDto,
  CreateEstimateDto,
  AppointmentResponseDto,
  WorkOrderResponseDto,
  ServiceRecordResponseDto,
  EstimateResponseDto,
} from '../dto/index';
import { UpdateEstimateStatusDto } from '../dto/update-estimate-status.dto';
import { RecordClientDecisionDto } from '../dto/record-client-decision.dto';
import { UpdateWorkOrderStatusDto } from '../dto/update-work-order-status.dto';
import { EstimateGateService } from '../services/estimate-gate.service';
import { CreateAppointmentCommand } from '../commands/create-appointment/create-appointment.command';
import { CreateAppointmentHandler } from '../commands/create-appointment/create-appointment.handler';
import { UpdateAppointmentCommand } from '../commands/update-appointment/update-appointment.command';
import { UpdateAppointmentHandler } from '../commands/update-appointment/update-appointment.handler';
import { CancelAppointmentCommand } from '../commands/cancel-appointment/cancel-appointment.command';
import { CancelAppointmentHandler } from '../commands/cancel-appointment/cancel-appointment.handler';
import { CreateWorkOrderCommand } from '../commands/create-work-order/create-work-order.command';
import { CreateWorkOrderHandler } from '../commands/create-work-order/create-work-order.handler';
import { UpdateWorkOrderStatusCommand } from '../commands/update-work-order-status/update-work-order-status.command';
import { UpdateWorkOrderStatusHandler } from '../commands/update-work-order-status/update-work-order-status.handler';
import { AddWorkOrderItemCommand } from '../commands/add-work-order-item/add-work-order-item.command';
import { AddWorkOrderItemHandler } from '../commands/add-work-order-item/add-work-order-item.handler';
import { CreateServiceRecordCommand } from '../commands/create-service-record/create-service-record.command';
import { CreateServiceRecordHandler } from '../commands/create-service-record/create-service-record.handler';
import { CreateEstimateCommand } from '../commands/create-estimate/create-estimate.command';
import { CreateEstimateHandler } from '../commands/create-estimate/create-estimate.handler';
import { GetAppointmentHandler } from '../queries/get-appointment/get-appointment.handler';
import { ListAppointmentsHandler } from '../queries/list-appointments/list-appointments.handler';
import { GetWorkOrderHandler } from '../queries/get-work-order/get-work-order.handler';
import { ListWorkOrdersHandler } from '../queries/list-work-orders/list-work-orders.handler';
import { GetVehicleServiceHistoryHandler } from '../queries/get-vehicle-service-history/get-vehicle-service-history.handler';
import { UpdateEstimateStatusCommand } from '../commands/update-estimate-status/update-estimate-status.command';
import { UpdateEstimateStatusHandler } from '../commands/update-estimate-status/update-estimate-status.handler';
import { ConvertEstimateCommand } from '../commands/convert-estimate/convert-estimate.command';
import { ConvertEstimateHandler } from '../commands/convert-estimate/convert-estimate.handler';

@Controller('maintenance')
@UseGuards(JwtAuthGuard, ContextGuard)
export class MaintenanceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vehicleAccessService: VehicleAccessService,
    private readonly permissionResolver: PermissionResolver,
    private readonly createAppointmentHandler: CreateAppointmentHandler,
    private readonly updateAppointmentHandler: UpdateAppointmentHandler,
    private readonly cancelAppointmentHandler: CancelAppointmentHandler,
    private readonly createWorkOrderHandler: CreateWorkOrderHandler,
    private readonly updateWorkOrderStatusHandler: UpdateWorkOrderStatusHandler,
    private readonly addWorkOrderItemHandler: AddWorkOrderItemHandler,
    private readonly createServiceRecordHandler: CreateServiceRecordHandler,
    private readonly createEstimateHandler: CreateEstimateHandler,
    private readonly getAppointmentHandler: GetAppointmentHandler,
    private readonly listAppointmentsHandler: ListAppointmentsHandler,
    private readonly getWorkOrderHandler: GetWorkOrderHandler,
    private readonly listWorkOrdersHandler: ListWorkOrdersHandler,
    private readonly getVehicleServiceHistoryHandler: GetVehicleServiceHistoryHandler,
    private readonly updateEstimateStatusHandler: UpdateEstimateStatusHandler,
    private readonly convertEstimateHandler: ConvertEstimateHandler,
    private readonly estimateGateService: EstimateGateService,
  ) {}

  // ──────────────────────────────────────────────────────────
  // Helpers
  // ──────────────────────────────────────────────────────────

  /**
   * Full-mode vehicle access check: ownership / access / workshop+association / super_admin.
   */
  private assertVehicleAccess(
    vehicleId: string,
    user: AuthenticatedUser,
    ctx: CurrentContext,
  ): Promise<void> {
    return this.vehicleAccessService.assertVehicleAccess({
      vehicleId,
      user,
      context: ctx,
    });
  }

  /**
   * P0-04 / F-04: los comandos de escritura llevan el `workshopId` del
   * contexto para que el handler valide la pertenencia de ids anidados.
   * `WorkshopOnlyGuard` ya lo garantiza en estas rutas; esto lo hace explícito
   * para TypeScript y fail-closed si un guard cambia en el futuro.
   */
  private requireWorkshopId(ctx: CurrentContext): string {
    if (ctx.type !== 'WORKSHOP') {
      throw new ForbiddenException(
        'This operation requires a WORKSHOP context',
      );
    }
    return ctx.workshopId;
  }

  /**
   * F-01 / P0-01 (default-deny): resuelve el scope de los listados de
   * mantenimiento antes de ejecutar el handler. Ningún contexto de tenant
   * llega al handler sin un scope probado (workshopId o vehicleId).
   *
   * - PERSONAL: exige `vehicleId` + `assertVehicleAccess` (flujo actual).
   * - WORKSHOP: usa el `workshopId` del contexto; mismatch → 403.
   * - DEALERSHIP: exige `vehicleId` + `assertOwnershipOrSharedAccess`
   *   (la concesionaria titular ya está soportada ahí); si no, 403.
   * - PLATFORM: exige `super_admin` o `admin.maintenance.list`; si no, 403.
   *
   * @returns workshopId efectivo. Puede ser `undefined` solo cuando la
   *          consulta queda acotada por `vehicleId` (PERSONAL/DEALERSHIP) o
   *          cuando PLATFORM autorizado consulta la plataforma completa.
   */
  private async resolveMaintenanceListScope(params: {
    ctx: CurrentContext;
    user: AuthenticatedUser;
    resourceLabel: string;
    workshopId?: string;
    vehicleId?: string;
  }): Promise<string | undefined> {
    const { ctx, user, resourceLabel, workshopId, vehicleId } = params;

    switch (ctx.type) {
      case 'PERSONAL': {
        if (workshopId) {
          throw new ForbiddenException(
            `Cannot list ${resourceLabel} for a workshop in PERSONAL context`,
          );
        }
        if (!vehicleId) {
          throw new ForbiddenException(
            'vehicleId is required in PERSONAL context',
          );
        }
        await this.assertVehicleAccess(vehicleId, user, ctx);
        return undefined;
      }

      case 'WORKSHOP': {
        if (workshopId && workshopId !== ctx.workshopId) {
          throw new ForbiddenException(
            `Cannot list ${resourceLabel} for a different workshop`,
          );
        }
        // El tenant del contexto SIEMPRE acota la consulta.
        return ctx.workshopId;
      }

      case 'DEALERSHIP': {
        // Default-deny: sin vehicleId no hay forma de acotar la consulta al
        // tenant de la concesionaria (no hay workshopId de contexto).
        if (!vehicleId) {
          throw new ForbiddenException(
            'vehicleId is required in DEALERSHIP context',
          );
        }
        await this.vehicleAccessService.assertOwnershipOrSharedAccess({
          vehicleId,
          user,
          context: ctx,
        });
        return workshopId;
      }

      case 'PLATFORM': {
        const effective = await this.permissionResolver.resolve(user.id, {});
        const isPlatformAdmin =
          hasSuperAdminRole(effective.systemRoles) ||
          effective.permissions.has('admin.maintenance.list');
        if (!isPlatformAdmin) {
          // `admin.dashboard` NO alcanza para leer mantenimiento cross-tenant.
          throw new ForbiddenException(
            'Missing required permissions to list maintenance records',
          );
        }
        return workshopId;
      }

      default: {
        throw new ForbiddenException('Invalid context');
      }
    }
  }

  // ──────────────────────────────────────────────────────────
  // CREATE endpoints (validate vehicleId from DTO)
  // ──────────────────────────────────────────────────────────

  @Post('appointments')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('appointment.create')
  async createAppointment(
    @Body() dto: CreateAppointmentDto,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const workshopId = this.requireWorkshopId(ctx);
    if (dto.workshopId !== workshopId) {
      throw new ForbiddenException(
        'Cannot create appointment for a different workshop',
      );
    }
    // D-024 A1: validate access to the vehicle
    await this.assertVehicleAccess(dto.vehicleId, user, ctx);
    const appointment = await this.createAppointmentHandler.execute(
      new CreateAppointmentCommand(dto, user.id, workshopId),
    );
    return AppointmentResponseDto.from(appointment);
  }

  @Post('work-orders')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('workorder.create')
  async createWorkOrder(
    @Body() dto: CreateWorkOrderDto,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const workshopId = this.requireWorkshopId(ctx);
    if (dto.workshopId !== workshopId) {
      throw new ForbiddenException(
        'Cannot create work order for a different workshop',
      );
    }
    await this.assertVehicleAccess(dto.vehicleId, user, ctx);
    const number = `WO-${Date.now()}`;
    const workOrder = await this.createWorkOrderHandler.execute(
      new CreateWorkOrderCommand(dto, user.id, number, workshopId),
    );
    return WorkOrderResponseDto.from(workOrder);
  }

  @Post('service-records')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('service-record.create')
  async createServiceRecord(
    @Body() dto: CreateServiceRecordDto,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const workshopId = this.requireWorkshopId(ctx);
    if (dto.workshopId !== workshopId) {
      throw new ForbiddenException(
        'Cannot create service record for a different workshop',
      );
    }
    await this.assertVehicleAccess(dto.vehicleId, user, ctx);
    const record = await this.createServiceRecordHandler.execute(
      new CreateServiceRecordCommand(dto, workshopId),
    );
    return ServiceRecordResponseDto.from(record);
  }

  @Post('estimates')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('estimate.create')
  async createEstimate(
    @Body() dto: CreateEstimateDto,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const workshopId = this.requireWorkshopId(ctx);
    if (dto.workshopId !== workshopId) {
      throw new ForbiddenException(
        'Cannot create estimate for a different workshop',
      );
    }
    await this.assertVehicleAccess(dto.vehicleId, user, ctx);
    const number = `EST-${Date.now()}`;
    const estimate = await this.createEstimateHandler.execute(
      new CreateEstimateCommand(dto, user.id, number, workshopId),
    );
    return EstimateResponseDto.from(estimate);
  }

  // ──────────────────────────────────────────────────────────
  // LIST endpoints (vehicleId validated, workshop rules)
  // ──────────────────────────────────────────────────────────

  @Get('appointments')
  @UseGuards(ConditionalPermissionsGuard)
  @ConditionalPermissions('WORKSHOP', 'appointment.list')
  async listAppointments(
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
    @Query('workshopId') workshopId?: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('status') status?: AppointmentStatus,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    // F-01 / P0-01: default-deny por contexto. El handler nunca recibe una
    // consulta sin scope de tenant (workshopId o vehicleId probado).
    const effectiveWorkshopId = await this.resolveMaintenanceListScope({
      ctx,
      user,
      resourceLabel: 'appointments',
      workshopId,
      vehicleId,
    });

    return this.listAppointmentsHandler.execute({
      workshopId: effectiveWorkshopId,
      vehicleId,
      status,
      page,
      limit,
    });
  }

  @Get('work-orders')
  @UseGuards(ConditionalPermissionsGuard)
  @ConditionalPermissions('WORKSHOP', 'workorder.list')
  async listWorkOrders(
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
    @Query('workshopId') workshopId?: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('status') status?: WorkOrderStatus,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    // F-01 / P0-01: mismo contrato default-deny que listAppointments.
    const effectiveWorkshopId = await this.resolveMaintenanceListScope({
      ctx,
      user,
      resourceLabel: 'work orders',
      workshopId,
      vehicleId,
    });

    return this.listWorkOrdersHandler.execute({
      workshopId: effectiveWorkshopId,
      vehicleId,
      status,
      page,
      limit,
    });
  }

  // ──────────────────────────────────────────────────────────
  // SINGLE RESOURCE endpoints (validate vehicle access via resource)
  // ──────────────────────────────────────────────────────────

  @Get('appointments/:id')
  @UseGuards(ConditionalPermissionsGuard)
  @ConditionalPermissions('WORKSHOP', 'appointment.read')
  async getAppointment(
    @Param('id') id: string,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const appointment = await this.getAppointmentHandler.execute(id);
    if (ctx.type === 'WORKSHOP' && appointment.workshopId !== ctx.workshopId) {
      throw new ForbiddenException(
        'Appointment does not belong to this workshop',
      );
    }
    await this.assertVehicleAccess(appointment.vehicleId, user, ctx);
    return AppointmentResponseDto.from(appointment);
  }

  @Patch('appointments/:id')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('appointment.update')
  async updateAppointment(
    @Param('id') id: string,
    @Body() dto: UpdateAppointmentDto,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const workshopId = this.requireWorkshopId(ctx);
    const existing = await this.getAppointmentHandler.execute(id);
    if (existing.workshopId !== workshopId) {
      throw new ForbiddenException(
        'Appointment does not belong to this workshop',
      );
    }
    await this.assertVehicleAccess(existing.vehicleId, user, ctx);
    return this.updateAppointmentHandler.execute(
      new UpdateAppointmentCommand(id, dto, workshopId),
    );
  }

  @Post('appointments/:id/cancel')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('appointment.cancel')
  async cancelAppointment(
    @Param('id') id: string,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body('reason') reason?: string,
  ) {
    const workshopId = this.requireWorkshopId(ctx);
    const existing = await this.getAppointmentHandler.execute(id);
    if (existing.workshopId !== workshopId) {
      throw new ForbiddenException(
        'Appointment does not belong to this workshop',
      );
    }
    await this.assertVehicleAccess(existing.vehicleId, user, ctx);
    return this.cancelAppointmentHandler.execute(
      new CancelAppointmentCommand(id, workshopId, reason),
    );
  }

  @Get('work-orders/:id')
  @UseGuards(ConditionalPermissionsGuard)
  @ConditionalPermissions('WORKSHOP', 'workorder.read')
  async getWorkOrder(
    @Param('id') id: string,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const workOrder = await this.getWorkOrderHandler.execute(id);
    if (ctx.type === 'WORKSHOP' && workOrder.workshopId !== ctx.workshopId) {
      throw new ForbiddenException(
        'Work order does not belong to this workshop',
      );
    }
    await this.assertVehicleAccess(workOrder.vehicleId, user, ctx);
    return WorkOrderResponseDto.from(workOrder);
  }

  @Patch('work-orders/:id/status')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('workorder.close')
  async updateWorkOrderStatus(
    @Param('id') id: string,
    @Body() dto: UpdateWorkOrderStatusDto,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const workshopId = this.requireWorkshopId(ctx);
    const existing = await this.getWorkOrderHandler.execute(id);
    if (existing.workshopId !== workshopId) {
      throw new ForbiddenException(
        'Work order does not belong to this workshop',
      );
    }
    await this.assertVehicleAccess(existing.vehicleId, user, ctx);
    return this.updateWorkOrderStatusHandler.execute(
      new UpdateWorkOrderStatusCommand(
        id,
        workshopId,
        dto.status,
        dto.mileageOut,
      ),
    );
  }

  @Post('work-orders/:id/items')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('workorder.item.add')
  async addWorkOrderItem(
    @Param('id') id: string,
    @Body() dto: AddWorkOrderItemDto,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const workshopId = this.requireWorkshopId(ctx);
    const existing = await this.getWorkOrderHandler.execute(id);
    if (existing.workshopId !== workshopId) {
      throw new ForbiddenException(
        'Work order does not belong to this workshop',
      );
    }
    await this.assertVehicleAccess(existing.vehicleId, user, ctx);
    return this.addWorkOrderItemHandler.execute(
      new AddWorkOrderItemCommand(id, workshopId, dto),
    );
  }

  @Get('vehicles/:vehicleId/history')
  @UseGuards(ConditionalPermissionsGuard)
  @ConditionalPermissions('WORKSHOP', 'history.view')
  async getVehicleServiceHistory(
    @Param('vehicleId') vehicleId: string,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.assertVehicleAccess(vehicleId, user, ctx);
    return this.getVehicleServiceHistoryHandler.execute(
      vehicleId,
      ctx.type === 'WORKSHOP' ? ctx.workshopId : undefined,
    );
  }

  // D-9 v1.1: el permiso depende de la transición (estado actual → destino),
  // por eso no se usa @Permissions estático sino un guard que lee el estimate.
  @Patch('estimates/:id/status')
  @UseGuards(WorkshopOnlyGuard, EstimateStatusPermissionsGuard)
  async updateEstimateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateEstimateStatusDto,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const workshopId = this.requireWorkshopId(ctx);
    const existing = await this.prisma.estimate.findUnique({
      where: { id },
      select: { workshopId: true, vehicleId: true },
    });
    if (!existing) {
      throw new NotFoundException('Estimate', id);
    }
    if (existing.workshopId !== workshopId) {
      throw new ForbiddenException('Estimate does not belong to this workshop');
    }
    await this.assertVehicleAccess(existing.vehicleId, user, ctx);
    return this.updateEstimateStatusHandler.execute(
      new UpdateEstimateStatusCommand(id, workshopId, dto.status),
    );
  }

  // ──────────────────────────────────────────────────────────
  // Gates D-9: validación técnica, autorización comercial y decisión
  // del cliente. Cada decisión queda en EstimateDecision.
  // ──────────────────────────────────────────────────────────

  @Post('estimates/:id/validate')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('estimate.validate')
  async validateEstimate(
    @Param('id') id: string,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (ctx.type !== 'WORKSHOP') {
      throw new ForbiddenException('This operation requires a WORKSHOP context');
    }
    return this.estimateGateService.validate({
      estimateId: id,
      workshopId: ctx.workshopId,
      actorUserId: user.id,
      actorMemberId: ctx.memberId,
    });
  }

  @Post('estimates/:id/authorize')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('estimate.authorize')
  async authorizeEstimate(
    @Param('id') id: string,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (ctx.type !== 'WORKSHOP') {
      throw new ForbiddenException('This operation requires a WORKSHOP context');
    }
    return this.estimateGateService.authorize({
      estimateId: id,
      workshopId: ctx.workshopId,
      actorUserId: user.id,
      actorMemberId: ctx.memberId,
    });
  }

  @Post('estimates/:id/client-decision')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('estimate.validate')
  async recordClientDecision(
    @Param('id') id: string,
    @Body() dto: RecordClientDecisionDto,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (ctx.type !== 'WORKSHOP') {
      throw new ForbiddenException('This operation requires a WORKSHOP context');
    }
    return this.estimateGateService.recordClientDecision({
      estimateId: id,
      workshopId: ctx.workshopId,
      actorUserId: user.id,
      actorMemberId: ctx.memberId,
      decision: dto.decision,
      source: dto.source,
      reason: dto.reason,
      notes: dto.notes,
    });
  }

  @Post('estimates/:id/convert')
  @UseGuards(WorkshopOnlyGuard, PermissionsGuard)
  @Permissions('estimate.convert')
  async convertEstimate(
    @Param('id') id: string,
    @ActiveContext() ctx: CurrentContext,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    // Fail-closed: WorkshopOnlyGuard ya garantiza WORKSHOP, pero el tipo se
    // verifica explícitamente antes de usar el tenant.
    if (ctx.type !== 'WORKSHOP') {
      throw new ForbiddenException('This operation requires a WORKSHOP context');
    }

    const existing = await this.prisma.estimate.findUnique({
      where: { id },
      select: { workshopId: true, vehicleId: true },
    });
    if (!existing) {
      throw new NotFoundException('Estimate', id);
    }
    if (existing.workshopId !== ctx.workshopId) {
      throw new ForbiddenException('Estimate does not belong to this workshop');
    }
    await this.assertVehicleAccess(existing.vehicleId, user, ctx);

    return this.convertEstimateHandler.execute(
      new ConvertEstimateCommand(id, user.id, ctx.workshopId),
    );
  }
}
