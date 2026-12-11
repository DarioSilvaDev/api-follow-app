import { Global, Module } from '@nestjs/common';
import { MailService } from './mail.service';
import { EMAIL_MESSAGE_REPOSITORY } from './email-message.repository';
import { PrismaEmailMessageRepository } from './prisma-email-message.repository';

@Global()
@Module({
  providers: [
    MailService,
    {
      provide: EMAIL_MESSAGE_REPOSITORY,
      useClass: PrismaEmailMessageRepository,
    },
  ],
  exports: [MailService, EMAIL_MESSAGE_REPOSITORY],
})
export class MailModule {}
