import { Router } from 'express';
import authRoutes from '../modules/auth/auth.routes.js';
import userRoutes from '../modules/users/users.routes.js';
import { sendSuccess } from '../utils/apiResponse.js';

const router = Router();

router.get('/', (_req, res) => {
  return sendSuccess(res, {
    message: 'School Management System API v1',
    data: { version: '1.0.0' },
  });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);

export default router;
