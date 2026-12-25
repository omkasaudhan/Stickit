import { Router } from 'express';
import { acceptInvite, getInviteDetails } from '../controllers/inviteController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/:token', getInviteDetails);
router.post('/:token/accept', requireAuth, acceptInvite);

export default router;
