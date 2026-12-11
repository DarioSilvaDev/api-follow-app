import {
  ConflictException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { v4 as uuid } from 'uuid';
import * as bcrypt from 'bcrypt';
import { USER_REPOSITORY } from '../../../users/tokens';
import type { UserRepository } from '../../../users/repositories/user.repository';
import { PrismaService } from '../../../../common/database/prisma.service';
import { envs } from '../../../../config/envs';
import { UserResponseDto } from '../../../users/dto/user-response.dto';
import { buildE164, isValidPair } from '../../../../common/phone/phone.util';
import { RegisterResponseDto } from '../../dto/register-response.dto';
import type { EmailVerificationState } from '../../dto/auth-response.dto';
import { UserRegisteredEvent } from '../../events/user-registered.event';
import { EmailVerificationSentEvent } from '../../events/email-verification-sent.event';
import { RegisterCommand } from './register.command';

@Injectable()
export class RegisterHandler {
  private readonly logger = new Logger(RegisterHandler.name);

  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepository,
    private readonly prisma: PrismaService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async execute(command: RegisterCommand) {
    const { email } = command.dto;

    const existing = await this.userRepository.findByEmail(email);
    if (existing) {
      // D-032: duplicate registration is a resource conflict (409), not an
      // authentication failure. Deliberate enumeration: register is a public
      // endpoint where the user enters their own email, and the frontend maps
      // 409 CONFLICT (D-025) to show this message.
      throw new ConflictException('Ya existe una cuenta con este email');
    }

    // D-173: celular obligatorio en el alta por ValidationPipe (presencia) —
    // acá se valida el par (ambos ≥ 2 dígitos) y se persiste E.164 + display.
    const phoneAreaCode = (command.dto.phone?.areaCode ?? '').replace(/\D/g, '');
    const phoneNationalNumber = (command.dto.phone?.nationalNumber ?? '').replace(
      /\D/g,
      '',
    );
    if (!isValidPair({ areaCode: phoneAreaCode, nationalNumber: phoneNationalNumber })) {
      throw new BadRequestException(
        'Ingresá un celular válido (código de área y número)',
      );
    }
    const phoneE164 = buildE164({
      areaCode: phoneAreaCode,
      nationalNumber: phoneNationalNumber,
      countryCode: envs.DEFAULT_PHONE_COUNTRY_CODE,
    });
    if (!phoneE164) {
      throw new BadRequestException(
        'Ingresá un celular válido (código de área y número)',
      );
    }

    const { password, ...rest } = command.dto;
    const passwordHash = await bcrypt.hash(password, 10);

    const user = await this.userRepository.create({
      email: rest.email,
      firstName: rest.firstName,
      lastName: rest.lastName,
      phone: phoneE164,
      phoneAreaCode,
      phoneNationalNumber,
      passwordHash,
    });

    const verificationToken = uuid();
    const expiresAt = new Date();
    expiresAt.setHours(
      expiresAt.getHours() + envs.VERIFICATION_TOKEN_EXPIRY_HOURS,
    );

    await this.prisma.emailVerification.create({
      data: {
        userId: user.id,
        token: verificationToken,
        expiresAt,
      },
    });

    this.eventEmitter.emit(
      'auth.user.registered',
      new UserRegisteredEvent(user.id, user.email),
    );

    // D-110: register responde SIEMPRE 201. Nunca 503 por un fallo de email:
    // la cuenta ya está creada, así que un 5xx haría que el usuario reintente
    // el registro y reciba 409 "ya existe una cuenta con este email", sin
    // entender que él mismo acaba de crearla. Ese deadlock ya ocurrió en
    // producción el 2026-09-26.
    //
    // P-3 (auditoría): el envío del email de verificación NO se espera. Antes
    // se usaba `emitAsync` y el request pagaba los 3 reintentos + timeout de
    // 15 s de `MailService` (hasta ~50 s con el proveedor caído). Ahora el
    // evento se despacha y la respuesta sale de inmediato; el resultado real
    // del handshake lo loguea el listener con correlación por `userId`.
    // D-109 sigue vigente: el fallo del mail jamás revierte la cuenta.
    const delivery = this.dispatchVerificationEmail(
      user.id,
      user.email,
      verificationToken,
    );

    return RegisterResponseDto.fromRegistration(
      UserResponseDto.from(user),
      delivery,
    );
  }

  /**
   * Despacha el email de verificación sin esperar al proveedor.
   *
   * El contrato HTTP se mantiene (`accepted | failed`), pero desde P-3
   * `accepted` significa "el evento fue aceptado por el despachador
   * in-process", NO que el relay haya aceptado el mensaje (D-115). El
   * handshake real se resuelve en background y se registra en el log del
   * listener; un consumidor no puede seguir infiriéndolo de esta respuesta.
   *
   * Nunca lanza: `emit` corre los listeners de forma síncrona hasta su primer
   * `await` y el listener de verificación atrapa sus propios errores, así que
   * tampoco produce unhandled rejection.
   */
  private dispatchVerificationEmail(
    userId: string,
    email: string,
    token: string,
  ): EmailVerificationState {
    try {
      const dispatched = this.eventEmitter.emit(
        'auth.email.verification.sent',
        new EmailVerificationSentEvent(userId, email, token),
      );
      return dispatched ? 'accepted' : 'failed';
    } catch (error) {
      // Red de seguridad: si la emisión misma falla, la cuenta YA está
      // creada y D-109 prohíbe revertirla. Se reporta el fallo en el estado,
      // nunca con una excepción.
      this.logger.error(
        `Verification email dispatch failed (userId=${userId})`,
        error instanceof Error ? error.stack : undefined,
      );
      return 'failed';
    }
  }
}
