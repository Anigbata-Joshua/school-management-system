import bcrypt from 'bcrypt';
import { BCRYPT_SALT_ROUNDS } from '../config/constants.js';

export async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, BCRYPT_SALT_ROUNDS);
}

export async function comparePassword(plainPassword, passwordHash) {
  return bcrypt.compare(plainPassword, passwordHash);
}
