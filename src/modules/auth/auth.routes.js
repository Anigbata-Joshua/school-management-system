import { Router } from 'express';
import { authenticate as defaultAuthenticate } from '../../middlewares/authenticate.js';
import { authLimiter } from '../../middlewares/rateLimit.js';
import { validate } from '../../middlewares/validate.js';
import { authController as defaultAuthController } from './auth.controller.js';
import {
  changePasswordSchema,
  loginSchema,
  logoutSchema,
  refreshSchema,
} from './auth.validator.js';

export function createAuthRouter({
  controller = defaultAuthController,
  authenticate = defaultAuthenticate,
  loginLimiter = authLimiter,
} = {}) {
  const router = Router();

  router.post('/login', loginLimiter, validate(loginSchema), controller.login);
  router.post('/refresh', validate(refreshSchema), controller.refresh);
  router.post('/logout', validate(logoutSchema), controller.logout);
  router.patch(
    '/change-password',
    authenticate,
    validate(changePasswordSchema),
    controller.changePassword,
  );
  router.get('/me', authenticate, controller.me);

  return router;
}

export default createAuthRouter();
