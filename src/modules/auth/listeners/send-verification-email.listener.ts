import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { MailService } from '../../../common/mail/mail.service';
import type { MailSendResult } from '../../../common/mail/mail.types';
import { EmailVerificationSentEvent } from '../events/email-verification-sent.event';

/**
 * D-109: el fallo de SMTP no revierte la cuenta creada. Este listener NUNCA
 * propaga el error hacia el comando: `MailService` ya devuelve un resultado
 * tipado y no lanza.
 *
 * P-3: desde que `RegisterHandler` despacha el evento sin esperarlo (`emit`),
 * este listener corre en background. Por eso la garantía "nunca rechaza" es
 * estructural: si rechazara, el proceso quedaría con un unhandled rejection
 * que nadie puede asociar al registro. El `try/catch` cubre todo el cuerpo,
 * incluida la lectura del mail, y el log correlaciona por `userId` (nunca por
 * token ni email).
 */
@Injectable()
export class SendVerificationEmailListener {
  private readonly logger = new Logger(SendVerificationEmailListener.name);

  constructor(private readonly mailService: MailService) {}

  @OnEvent('auth.email.verification.sent')
  async handle(event: EmailVerificationSentEvent): Promise<MailSendResult> {
    try {
      const result = await this.mailService.sendVerificationEmail(
        event.email,
        event.token,
        {
          userId: event.userId,
        },
      );

      if (!result.ok) {
        // El resultado ya no lo consume ningún request (P-3): el log es la
        // única señal. Sin email ni token; el código alcanza para diagnosticar.
        this.logger.warn(
          `Verification email not accepted (userId=${event.userId}, code=${result.code})`,
        );
      }

      return result;
    } catch (error) {
      // Solo alcanzable si el propio MailService lanzara, lo cual contradice
      // su contrato. Se loguea igual: un fallo aquí sin registro es peor que
      // un log de más.
      this.logger.error(
        `Verification email listener failed unexpectedly (userId=${event.userId})`,
        error instanceof Error ? error.stack : undefined,
      );
      return {
        ok: false,
        template: 'email_verification',
        recipient: 'masked',
        code: 'LISTENER_ERROR',
        permanent: false,
        attempts: 0,
      };
    }
  }
}
