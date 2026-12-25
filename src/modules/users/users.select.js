export const SAFE_USER_SELECT = Object.freeze({
  id: true,
  loginId: true,
  email: true,
  role: true,
  isActive: true,
  passwordChangedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
});

export function normalizeLoginId(loginId) {
  const trimmed = String(loginId).trim();
  return trimmed.includes('@') ? trimmed.toLowerCase() : trimmed;
}

export function isTokenIssuedBeforePasswordChange(payload, passwordChangedAt) {
  if (!passwordChangedAt) return false;
  const changedAtMs =
    passwordChangedAt instanceof Date
      ? passwordChangedAt.getTime()
      : new Date(passwordChangedAt).getTime();

  if (typeof payload?.iatMs === 'number') {
    return payload.iatMs < changedAtMs;
  }

  if (typeof payload?.iat === 'number') {
    return payload.iat < Math.floor(changedAtMs / 1000);
  }

  return true;
}
