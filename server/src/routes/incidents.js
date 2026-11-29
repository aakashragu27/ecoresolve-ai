import { Router } from 'express';
import {
  createIncident,
  getIncident,
  listMyIncidents,
} from '../controllers/incidentController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { uploadPhoto } from '../middleware/upload.js';

const router = Router();

router.use(requireAuth); // every incident route needs a signed-in user

router.post('/', requireRole('citizen'), uploadPhoto, createIncident);
router.get('/mine', requireRole('citizen'), listMyIncidents);
router.get('/:id', getIncident); // owner or reviewer, checked in the controller

export default router;
