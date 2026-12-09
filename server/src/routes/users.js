import { Router } from 'express';
import { changeRole, listUsers } from '../controllers/userController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireRole('admin')); // FR-20: admin only

router.get('/', listUsers);
router.patch('/:id/role', changeRole);

export default router;
