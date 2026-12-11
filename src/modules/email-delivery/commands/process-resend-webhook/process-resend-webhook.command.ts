import type { ResendWebhookPayload } from '../../services/resend-webhook-verifier.service';

export class ProcessResendWebhookCommand {
  constructor(
    public readonly svixId: string,
    public readonly payload: ResendWebhookPayload,
  ) {}
}
