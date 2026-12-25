import { sendSuccess } from '../../utils/apiResponse.js';
import { usersService as defaultUsersService } from './users.service.js';

export function createUsersController(service = defaultUsersService) {
  return {
    async updateStatus(req, res) {
      const user = await service.updateStatus({
        userId: req.validated.params.id,
        isActive: req.validated.body.isActive,
        actorId: req.user.id,
      });

      return sendSuccess(res, {
        statusCode: 200,
        message: user.isActive ? 'User account activated' : 'User account deactivated',
        data: { user },
      });
    },
  };
}

export const usersController = createUsersController();
