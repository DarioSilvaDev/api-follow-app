import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { envs } from '../../../config/envs';
import { PrismaService } from '../../../common/database/prisma.service';
import {
  SessionUser,
  UserSessionCache,
} from '../../../common/cache/user-session-cache';
import {
  ImpersonationExpiredException,
  SessionExpiredException,
} from '../../../common/exceptions/coded.exception';

interface JwtPayload {
  sub: string;
  impersonated?: boolean;
  impersonatedBy?: string;
  exp?: number;
}

/**
 * JwtStrategy — D-016 A1:
 * - ignoreExpiration: true (HS256 signature is still verified)
 * - If exp is in the past: impersonated → ImpersonationExpiredException; else → SessionExpiredException
 * - Then continues with normal user active check (no alteration)
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private readonly prisma: PrismaService,
    private readonly userSessionCache: UserSessionCache,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (req: Request) => req?.cookies?.access_token ?? null,
      ]),
      ignoreExpiration: true,
      secretOrKey: envs.JWT_SECRET,
    });
  }

  async validate(payload: JwtPayload) {
    // D-016 A1: Check expiration manually
    if (payload.exp) {
      const nowEpochSeconds = Math.floor(Date.now() / 1000);
      if (payload.exp < nowEpochSeconds) {
        if (payload.impersonated) {
          throw new ImpersonationExpiredException();
        }
        throw new SessionExpiredException();
      }
    }

    const user = await this.resolveActiveUser(payload.sub);
    if (!user) {
      throw new SessionExpiredException();
    }

    return {
      id: user.id,
      email: user.email,
      impersonated: payload.impersonated,
      impersonatedBy: payload.impersonatedBy,
    };
  }

  /**
   * Resuelve el usuario de la sesión, sirviéndolo desde `UserSessionCache`
   * cuando está caliente. Sólo las cuentas `active` se cachean: un usuario
   * `pending` debe poder activarse por verify-email sin esperar un TTL, y una
   * cuenta suspendida no debe quedar "pegada" como válida.
   */
  private async resolveActiveUser(userId: string): Promise<SessionUser | null> {
    const cached = this.userSessionCache.get(userId);
    if (cached) {
      return cached.status === 'active' ? cached : null;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, status: true },
    });

    if (!user || user.status !== 'active') {
      return null;
    }

    this.userSessionCache.set(user);
    return user;
  }
}
