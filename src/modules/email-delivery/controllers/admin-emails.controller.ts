import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/strategies/jwt-auth.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { Permissions } from '../../../common/decorators/permissions.decorator';
import { EmailMessageResponseDto } from '../dto/email-message-response.dto';
import { EmailMessageDetailResponseDto } from '../dto/email-webhook-event-response.dto';
import { ListEmailMessagesHandler } from '../queries/list-email-messages/list-email-messages.handler';
import { GetEmailMessageHandler } from '../queries/get-email-message/get-email-message.handler';

/**
 * Consulta admin de entregas de email (TL-8).
 *
 * Permisos del contexto de plataforma (`admin.emails.list` / `admin.emails.read`),
 * ya registrados por la capa de datos. La respuesta usa DTO con destinatario
 * enmascarado y sin payload.
 */
@Controller('admin/emails')
@UseGuards(JwtAuthGuard)
export class AdminEmailsController {
  constructor(
    private readonly listEmailMessagesHandler: ListEmailMessagesHandler,
    private readonly getEmailMessageHandler: GetEmailMessageHandler,
  ) {}

  @Get()
  @UseGuards(PermissionsGuard)
  @Permissions('admin.emails.list')
  async list(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('template') template?: string,
    @Query('providerMessageId') providerMessageId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const result = await this.listEmailMessagesHandler.execute({
      page: page !== undefined ? Number(page) : undefined,
      limit: limit !== undefined ? Number(limit) : undefined,
      status,
      template,
      providerMessageId,
      from,
      to,
    });

    return {
      data: result.data.map((message) => EmailMessageResponseDto.from(message)),
      meta: result.meta,
    };
  }

  // El param se llama `emailId` (la URL es la misma `/:id`): `PermissionsGuard`
  // usa `params.id` como fallback de workshopId, y un id de email no tiene
  // scope de taller. Con `:id` haría un lookup inútil y un id malformado
  // fallaría en Prisma (500) antes de que el handler pueda responder 404.
  @Get(':emailId')
  @UseGuards(PermissionsGuard)
  @Permissions('admin.emails.read')
  async get(@Param('emailId') emailId: string) {
    const message = await this.getEmailMessageHandler.execute(emailId);
    return EmailMessageDetailResponseDto.fromDetail(message);
  }
}
