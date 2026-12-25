import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  changePassword,
  getMe,
  login,
  logout,
  register,
  searchUsers,
  updateProfile,
  uploadProfileAvatar,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { uploadAvatar } from '../middleware/upload.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts, please try again later.',
  },
});

router.post('/register', authLimiter, register);
router.post('/login', authLimiter, login);
router.post('/logout', logout);
router.route('/me').get(requireAuth, getMe).patch(requireAuth, updateProfile);
router.post(
  '/me/avatar',
  requireAuth,
  uploadAvatar.single('avatar'),
  uploadProfileAvatar
);
router.patch('/password', requireAuth, changePassword);
router.get('/users/search', requireAuth, searchUsers);

export default router;
