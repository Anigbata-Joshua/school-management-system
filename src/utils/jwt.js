import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const JWT_ISSUER = 'school-management-system';
const JWT_ACCESS_AUDIENCE = 'sms-api';
const JWT_REFRESH_AUDIENCE = 'sms-refresh';

export function signAccessToken(payload) {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL,
    issuer: JWT_ISSUER,
    audience: JWT_ACCESS_AUDIENCE,
  });
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: JWT_ISSUER,
    audience: JWT_ACCESS_AUDIENCE,
  });
}

export function signRefreshToken(payload) {
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_TTL,
    issuer: JWT_ISSUER,
    audience: JWT_REFRESH_AUDIENCE,
  });
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, env.JWT_REFRESH_SECRET, {
    issuer: JWT_ISSUER,
    audience: JWT_REFRESH_AUDIENCE,
  });
}
