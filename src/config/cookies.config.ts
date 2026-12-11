import { CookieOptions } from 'express';
import { envs } from './envs';

// const isProduction = envs.NODE_ENV === 'production';

export const accessTokenCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: envs.COOKIE_SAMESITE,
  path: '/',
  maxAge: parseInt(envs.JWT_ACCESS_EXPIRES_IN) * 1000,
};

export const refreshTokenCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: envs.COOKIE_SAMESITE,
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

export const impersonationTokenCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: envs.COOKIE_SAMESITE,
  path: '/',
  maxAge: 60 * 60 * 1000, // 1 hour
};

export const clearAccessTokenCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: envs.COOKIE_SAMESITE,
  path: '/',
  maxAge: 0,
};

export const clearRefreshTokenCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: envs.COOKIE_SAMESITE,
  path: '/',
  maxAge: 0,
};
