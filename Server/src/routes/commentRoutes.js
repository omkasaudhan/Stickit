import { Router } from 'express';
import {
  deleteComment,
  updateComment,
} from '../controllers/commentController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);

router.route('/:commentId').patch(updateComment).delete(deleteComment);

export default router;
