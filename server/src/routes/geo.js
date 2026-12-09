import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { reverseGeocode } from '../services/geocoder.js';
import HttpError from '../utils/httpError.js';

const router = Router();

// GET /api/geo/reverse?lat=..&lng=.. — signed-in users. The report form shows
// the pin's place name with it. Goes through the server so the geocoder's
// rate limit, cache and User-Agent are shared by every user.
router.get('/reverse', requireAuth, async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'lat and lng must be valid coordinates');
  }
  res.json({ place: await reverseGeocode(lat, lng) });
});

export default router;
