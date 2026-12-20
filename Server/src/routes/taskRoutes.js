import { Router } from 'express';
import {
  createComment,
  listComments,
} from '../controllers/commentController.js';
import {
  deleteTask,
  getTask,
  moveTask,
  updateTask,
} from '../controllers/taskController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth);

router.route('/:taskId').get(getTask).patch(updateTask).delete(deleteTask);
router.patch('/:taskId/move', moveTask);

router.route('/:taskId/comments').get(listComments).post(createComment);

export default router;
