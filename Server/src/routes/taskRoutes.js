import { Router } from 'express';
import {
  createComment,
  listComments,
} from '../controllers/commentController.js';
import {
  addAttachment,
  addSubtask,
  deleteAttachment,
  deleteSubtask,
  deleteTask,
  duplicateTask,
  getMyTasks,
  getTask,
  getTaskActivities,
  moveTask,
  updateSubtask,
  updateTask,
} from '../controllers/taskController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { uploadAttachment } from '../middleware/upload.js';

const router = Router();

router.use(requireAuth);

router.get('/my', getMyTasks);

router.route('/:taskId').get(getTask).patch(updateTask).delete(deleteTask);
router.patch('/:taskId/move', moveTask);
router.post('/:taskId/duplicate', duplicateTask);
router.get('/:taskId/activities', getTaskActivities);

router.post('/:taskId/subtasks', addSubtask);
router
  .route('/:taskId/subtasks/:subtaskId')
  .patch(updateSubtask)
  .delete(deleteSubtask);

router.post(
  '/:taskId/attachments',
  uploadAttachment.single('file'),
  addAttachment
);
router.delete('/:taskId/attachments/:attachmentId', deleteAttachment);

router.route('/:taskId/comments').get(listComments).post(createComment);

export default router;
