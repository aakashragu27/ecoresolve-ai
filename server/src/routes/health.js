import { Router } from 'express';
import { aiHealth } from '../services/aiClient.js';

const router = Router();

// GET /api/health — anyone can call it. Render wakes the API with this before a demo.
router.get('/', (req, res) => {
  res.json({ ok: true });
});

// GET /api/health/ai — also wakes the AI service and says which agents are live.
// Open it before a review demo: a sleeping AI host can take a minute to start.
router.get('/ai', async (req, res) => {
  try {
    res.json({ ok: true, ai: await aiHealth() });
  } catch (err) {
    res.status(502).json({
      error: { code: 'AI_UNAVAILABLE', message: `AI service unreachable: ${err.message}` },
    });
  }
});

export default router;
