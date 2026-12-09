import { Router } from 'express';
import {
  changeStatus,
  correctCategory,
  createIncident,
  downloadReport,
  getIncident,
  listIncidents,
  listMyIncidents,
  rerunAnalysis,
} from '../controllers/incidentController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { uploadPhoto } from '../middleware/upload.js';

const router = Router();
const reviewer = requireRole('reviewer', 'admin'); // admin is a reviewer with one extra right

router.use(requireAuth); // every incident route needs a signed-in user

router.post('/', requireRole('citizen'), uploadPhoto, createIncident);
router.get('/', reviewer, listIncidents); // FR-08
router.get('/mine', requireRole('citizen'), listMyIncidents);
router.get('/:id', getIncident); // owner or reviewer, checked in the controller
router.get('/:id/report.pdf', downloadReport); // owner or reviewer (FR-15)
router.patch('/:id/status', reviewer, changeStatus); // FR-09
router.post('/:id/analyze', reviewer, rerunAnalysis); // FR-19
router.patch('/:id/category', reviewer, correctCategory); // FR-16

export default router;
