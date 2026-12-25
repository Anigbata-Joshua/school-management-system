import { Router } from 'express';
import { sendSuccess } from '../utils/apiResponse.js';

const router = Router();

router.get('/', (_req, res) => {
  return sendSuccess(res, {
    message: 'School Management System API v1',
    data: { version: '1.0.0' },
  });
});

// Phase 2+: mount module routers here
// router.use('/auth', authRoutes);
// router.use('/users', userRoutes);
// router.use('/students', studentRoutes);
// ...

export default router;
