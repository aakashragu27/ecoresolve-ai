import { Router } from 'express';
import { hotspots, summary, trend } from '../controllers/analyticsController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireRole('reviewer', 'admin')); // FR-17 is for reviewers

router.get('/summary', summary);
router.get('/trend', trend);
router.get('/hotspots', hotspots);

export default router;
