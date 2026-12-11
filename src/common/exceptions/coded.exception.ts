import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCode, ERROR_CODES } from './error-codes';

/**
 * Standardized HTTP exception with a stable error code (D-025).
 *
 * The `code` field is a stable identifier consumed by the frontend.
 * The `errors` field carries structured validation details when applicable.
 */
export class CodedHttpException extends HttpException {
  constructor(
    status: number,
    message: string,
    code: ErrorCode,
    errors?: Record<string, unknown>,
  ) {
    super({ statusCode: status, message, code, errors }, status);
  }

  getCode(): ErrorCode {
    return (this.getResponse() as { code: ErrorCode }).code;
  }
}

// ─── Factory exceptions ──────────────────────────────────────────────

export class InvalidContextException extends CodedHttpException {
  constructor(message = 'Invalid or unauthorized active context') {
    super(HttpStatus.FORBIDDEN, message, ERROR_CODES.INVALID_CONTEXT);
  }
}

export class SessionExpiredException extends CodedHttpException {
  constructor(message = 'Session expired') {
    super(HttpStatus.UNAUTHORIZED, message, ERROR_CODES.SESSION_EXPIRED);
  }
}

export class ImpersonationExpiredException extends CodedHttpException {
  constructor(message = 'Impersonation session expired') {
    super(HttpStatus.UNAUTHORIZED, message, ERROR_CODES.IMPERSONATION_EXPIRED);
  }
}

export class InvalidCredentialsException extends CodedHttpException {
  constructor(message = 'Invalid credentials') {
    super(HttpStatus.UNAUTHORIZED, message, ERROR_CODES.INVALID_CREDENTIALS);
  }
}

export class PermissionDeniedException extends CodedHttpException {
  constructor(message = 'Permission denied') {
    super(HttpStatus.FORBIDDEN, message, ERROR_CODES.PERMISSION_DENIED);
  }
}

/**
 * D-106 wizard de onboarding: la operación requiere una sesión activa (la
 * cuenta invitada ya existe y está activa, pero no se envió sesión).
 * 401 con código explícito para que el frontend pueda disparar su flujo de
 * login sin depender únicamente del mapeo genérico de `statusToCode`.
 */
export class AuthRequiredException extends CodedHttpException {
  constructor(message = 'Authentication required') {
    super(HttpStatus.UNAUTHORIZED, message, ERROR_CODES.AUTH_REQUIRED);
  }
}

/**
 * 401 de validación JWT (`JwtAuthGuard`): hay una sesión candidata (access
 * token enviado por header/cookie, o refresh cookie) pero el access token no
 * es utilizable (expirado, firma inválida, usuario inexistente/inactivo). El
 * frontend puede intentar `POST /auth/refresh` antes de descartar la sesión.
 * Nunca incluye el token ni la causa exacta.
 */
export class AccessTokenExpiredException extends CodedHttpException {
  constructor(message = 'El token de acceso expiró o es inválido') {
    super(HttpStatus.UNAUTHORIZED, message, ERROR_CODES.ACCESS_TOKEN_EXPIRED);
  }
}

/**
 * 401 de `GET /auth/me`: el access token era válido pero el usuario
 * referenciado ya no existe. Un refresh re-firma para el mismo userId
 * inexistente, así que no puede recuperar la sesión: el frontend debe ir a
 * login sin reintentar.
 */
export class SessionInvalidException extends CodedHttpException {
  constructor(message = 'La sesión ya no es válida') {
    super(HttpStatus.UNAUTHORIZED, message, ERROR_CODES.SESSION_INVALID);
  }
}

/**
 * C-2 reclamo público: el ticket JWT de 20 min que habilita el `commit` venció
 * o no pertenece al invite. 401 con código propio para que el frontend vuelva
 * al paso de verificación (T20) sin consumir el link.
 */
export class TicketExpiredException extends CodedHttpException {
  constructor(message = 'El ticket de verificación venció') {
    super(HttpStatus.UNAUTHORIZED, message, ERROR_CODES.TICKET_EXPIRED);
  }
}

export class InvitationInvalidException extends CodedHttpException {
  constructor(message = 'Invitation not found') {
    super(HttpStatus.NOT_FOUND, message, ERROR_CODES.INVITATION_INVALID);
  }
}

export class InvitationExpiredException extends CodedHttpException {
  constructor(message = 'Invitation expired') {
    super(HttpStatus.BAD_REQUEST, message, ERROR_CODES.INVITATION_EXPIRED);
  }
}

export class InvitationUsedException extends CodedHttpException {
  constructor(message = 'Invitation has already been used') {
    super(HttpStatus.CONFLICT, message, ERROR_CODES.INVITATION_USED);
  }
}

export class InvitationCancelledException extends CodedHttpException {
  constructor(message = 'Invitation has been cancelled') {
    super(HttpStatus.CONFLICT, message, ERROR_CODES.INVITATION_CANCELLED);
  }
}
