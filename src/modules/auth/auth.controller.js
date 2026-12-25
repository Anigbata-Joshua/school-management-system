import { sendSuccess } from '../../utils/apiResponse.js';
import { authService as defaultAuthService } from './auth.service.js';

export function createAuthController(service = defaultAuthService) {
  return {
    async login(req, res) {
      const result = await service.login(req.validated.body);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Login successful',
        data: result,
      });
    },

    async refresh(req, res) {
      const refreshToken = req.validated.body.refreshToken ?? req.cookies?.refreshToken;
      const result = await service.refresh({ refreshToken });
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Token refreshed',
        data: result,
      });
    },

    async logout(req, res) {
      const refreshToken = req.validated.body.refreshToken ?? req.cookies?.refreshToken;
      await service.logout({ refreshToken });
      res.clearCookie('refreshToken');
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Logged out successfully ',
        data: null,
      });
    },

    async changePassword(req, res) {
      await service.changePassword({
        userId: req.user.id,
        currentPassword: req.validated.body.currentPassword,
        newPassword: req.validated.body.newPassword,
      });
      res.clearCookie('refreshToken');
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Password changed successfully. Please log in again.',
        data: null,
      });
    },

    async me(req, res) {
      const user = await service.getMe(req.user.id);
      return sendSuccess(res, {
        statusCode: 200,
        message: 'OK',
        data: { user },
      });
    },
  };
}

export const authController = createAuthController();
