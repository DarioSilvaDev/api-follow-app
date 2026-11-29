import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { envs } from '../../config/envs';
import { AuthorizationModule } from '../../common/authorization.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './controllers/auth.controller';
import { PrismaAuthRepository } from './repositories/prisma-auth.repository';
import { AUTH_REPOSITORY } from './tokens';
import { RegisterHandler } from './commands/register/register.handler';
import { LoginHandler } from './commands/login/login.handler';
import { RefreshTokenHandler } from './commands/refresh-token/refresh-token.handler';
import { LogoutHandler } from './commands/logout/logout.handler';
import { RequestPasswordResetHandler } from './commands/request-password-reset/request-password-reset.handler';
import { ResetPasswordHandler } from './commands/reset-password/reset-password.handler';
import { VerifyEmailHandler } from './commands/verify-email/verify-email.handler';
import { ResendVerificationHandler } from './commands/resend-verification/resend-verification.handler';
import { ChangePasswordHandler } from './commands/change-password/change-password.handler';
import { StopImpersonateHandler } from './commands/stop-impersonate/stop-impersonate.handler';
import { GetSessionHandler } from './queries/get-session/get-session.handler';
import { ValidatePasswordResetTokenHandler } from './queries/validate-password-reset-token/validate-password-reset-token.handler';
import { RoleService } from './services/role.service';
import { SendPasswordResetEmailListener } from './listeners/send-password-reset-email.listener';
import { SendPasswordResetCompletedEmailListener } from './listeners/send-password-reset-completed-email.listener';
import { SendVerificationEmailListener } from './listeners/send-verification-email.listener';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    UsersModule,
    // Provee UserSessionCache, que JwtStrategy usa para no consultar la base
    // en cada request autenticado.
    AuthorizationModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({
      secret: envs.JWT_SECRET,
      signOptions: { expiresIn: parseInt(envs.JWT_ACCESS_EXPIRES_IN) },
    }),
  ],
  controllers: [AuthController],
  providers: [
    RegisterHandler,
    LoginHandler,
    RefreshTokenHandler,
    LogoutHandler,
    RequestPasswordResetHandler,
    ResetPasswordHandler,
    VerifyEmailHandler,
    ResendVerificationHandler,
    ChangePasswordHandler,
    StopImpersonateHandler,
    GetSessionHandler,
    ValidatePasswordResetTokenHandler,
    RoleService,
    SendPasswordResetEmailListener,
    SendPasswordResetCompletedEmailListener,
    SendVerificationEmailListener,
    JwtStrategy,
    { provide: AUTH_REPOSITORY, useClass: PrismaAuthRepository },
  ],
})
export class AuthModule {}
