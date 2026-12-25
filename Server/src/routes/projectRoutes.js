import { Router } from 'express';
import {
  createProjectInvite,
  listProjectInvites,
  revokeProjectInvite,
} from '../controllers/inviteController.js';
import {
  addColumn,
  addMember,
  createProject,
  deleteColumn,
  deleteProject,
  getArchivedTasks,
  getProjectActivities,
  getProjectAnalytics,
  getProjectBoard,
  getTemplates,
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

router.get('/templates', getTemplates);
router.route('/').get(listProjects).post(createProject);

router
  .route('/:projectId')
  .get(requireProjectMember, getProjectBoard)
  .patch(requireProjectMember, updateProject)
  .delete(requireProjectMember, requireProjectRole('owner'), deleteProject);

router.get('/:projectId/activities', requireProjectMember, getProjectActivities);
router.get('/:projectId/analytics', requireProjectMember, getProjectAnalytics);
router.get('/:projectId/tasks/archived', requireProjectMember, getArchivedTasks);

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

router
  .route('/:projectId/invites')
  .get(requireProjectMember, requireProjectRole('owner', 'admin'), listProjectInvites)
  .post(requireProjectMember, requireProjectRole('owner', 'admin'), createProjectInvite);

router.delete(
  '/:projectId/invites/:inviteId',
  requireProjectMember,
  requireProjectRole('owner', 'admin'),
  revokeProjectInvite
);

// Project-scoped task creation
router.post('/:projectId/tasks', requireProjectMember, createTask);

export default router;
