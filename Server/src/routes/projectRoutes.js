import { Router } from 'express';
import {
  addColumn,
  addMember,
  createProject,
  deleteColumn,
  deleteProject,
  getProjectBoard,
  listProjects,
  removeMember,
  updateColumn,
  updateMemberRole,
  updateProject,
} from '../controllers/projectController.js';
import { createTask } from '../controllers/taskController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import {
  requireProjectMember,
  requireProjectRole,
} from '../middleware/projectAccess.js';

const router = Router();

router.use(requireAuth);

router.route('/').get(listProjects).post(createProject);

router
  .route('/:projectId')
  .get(requireProjectMember, getProjectBoard)
  .patch(requireProjectMember, updateProject)
  .delete(requireProjectMember, requireProjectRole('owner'), deleteProject);

router.post('/:projectId/columns', requireProjectMember, addColumn);
router
  .route('/:projectId/columns/:columnId')
  .patch(requireProjectMember, updateColumn)
  .delete(requireProjectMember, deleteColumn);

router.post(
  '/:projectId/members',
  requireProjectMember,
  requireProjectRole('owner', 'admin'),
  addMember
);
router.patch(
  '/:projectId/members/:userId',
  requireProjectMember,
  requireProjectRole('owner'),
  updateMemberRole
);
router.delete(
  '/:projectId/members/:userId',
  requireProjectMember,
  removeMember
);

// Project-scoped task creation
router.post('/:projectId/tasks', requireProjectMember, createTask);

export default router;
