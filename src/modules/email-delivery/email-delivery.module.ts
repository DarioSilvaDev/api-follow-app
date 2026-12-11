import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../../common/authorization.module';
import { AdminEmailsController } from './controllers/admin-emails.controller';
import { ResendWebhookController } from './controllers/resend-webhook.controller';
import { ProcessResendWebhookHandler } from './commands/process-resend-webhook/process-resend-webhook.handler';
import { ResendWebhookVerifier } from './services/resend-webhook-verifier.service';
import { ListEmailMessagesHandler } from './queries/list-email-messages/list-email-messages.handler';
import { GetEmailMessageHandler } from './queries/get-email-message/get-email-message.handler';

/**
 * EmailDeliveryModule — observabilidad de entrega de emails.
 *
 * - `POST /api/webhooks/resend`: webhook público firmado (TL-1..TL-7).
 * - `GET /api/admin/emails` y `/:id`: consulta admin (TL-8).
 *
 * `PrismaModule` es global. `AuthorizationModule` aporta `PermissionsGuard`.
 * No importa `MailModule`: la persistencia del envío vive en `src/common/mail/`
 * (TL-9), y la dependencia permitida es modules → common, nunca al revés.
 */
@Module({
  imports: [AuthorizationModule],
  controllers: [ResendWebhookController, AdminEmailsController],
  providers: [
    ResendWebhookVerifier,
    ProcessResendWebhookHandler,
    ListEmailMessagesHandler,
    GetEmailMessageHandler,
  ],
})
export class EmailDeliveryModule {}
