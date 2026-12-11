import type { MailService } from '../../../common/mail/mail.service';
import type { MailSendResult } from '../../../common/mail/mail.types';
import { EmailVerificationSentEvent } from '../events/email-verification-sent.event';
import { SendVerificationEmailListener } from './send-verification-email.listener';

type ListenerLogger = {
  error: (message: unknown, ...rest: unknown[]) => void;
  warn: (message: unknown, ...rest: unknown[]) => void;
};

describe('SendVerificationEmailListener', () => {
  let mailService: { sendVerificationEmail: jest.Mock };
  let listener: SendVerificationEmailListener;
  let errorSpy: jest.SpyInstance;
  const warnLogs: string[] = [];

  const event = () =>
    new EmailVerificationSentEvent('u1', 'user@example.com', 'secret-token');

  const accepted: MailSendResult = {
    ok: true,
    template: 'email_verification',
    recipient: 'u***@example.com',
    attempts: 1,
  };

  beforeEach(() => {
    warnLogs.length = 0;
    mailService = { sendVerificationEmail: jest.fn() };
    listener = new SendVerificationEmailListener(
      mailService as unknown as MailService,
    );
    const logger = (listener as unknown as { logger: ListenerLogger }).logger;
    errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    jest.spyOn(logger, 'warn').mockImplementation((message: unknown) => {
      warnLogs.push(String(message));
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('pasa email y token al MailService y correlaciona por userId', async () => {
    mailService.sendVerificationEmail.mockResolvedValue(accepted);

    await expect(listener.handle(event())).resolves.toBe(accepted);

    expect(mailService.sendVerificationEmail).toHaveBeenCalledWith(
      'user@example.com',
      'secret-token',
      { userId: 'u1' },
    );
  });

  it('NUNCA rechaza si el MailService lanza (no hay unhandled rejection)', async () => {
    mailService.sendVerificationEmail.mockRejectedValue(new Error('boom'));

    const result = await listener.handle(event());

    expect(result).toMatchObject({ ok: false, code: 'LISTENER_ERROR' });
    // Log correlacionado por userId, sin email ni token.
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('userId=u1'),
      expect.anything(),
    );
  });

  it('loguea el rechazo del mail sin PII ni token', async () => {
    mailService.sendVerificationEmail.mockResolvedValue({
      ok: false,
      template: 'email_verification',
      recipient: 'u***@example.com',
      code: 'MAIL_TIMEOUT',
      permanent: false,
      attempts: 3,
    });

    const result = await listener.handle(event());

    expect(result).toMatchObject({ ok: false, code: 'MAIL_TIMEOUT' });
    const logged = warnLogs[0];
    expect(logged).toContain('userId=u1');
    expect(logged).toContain('MAIL_TIMEOUT');
    expect(logged).not.toContain('secret-token');
    expect(logged).not.toContain('user@example.com');
  });
});
