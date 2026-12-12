import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { generateAI, PROVIDER_CATALOG, resolveAiConfig } from '../services/ai/aiProvider.js';

const router = Router();
router.use(requireAuth);

router.put('/profile', async (req, res, next) => {
  try {
    const { name, department = '' } = req.body || {};
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters.' });
    }

    await db.run('UPDATE users SET name = ?, department = ? WHERE id = ?', [
      name.trim(),
      String(department).trim(),
      req.user.id,
    ]);

    const user = await db.get(
      'SELECT id, name, email, department, ai_provider, ai_model, created_at FROM users WHERE id = ?',
      [req.user.id]
    );

    res.json({ user });
  } catch (err) {
    next(err);
  }
});

router.get('/ai', (req, res) => {
  res.json(resolveAiConfig(req.user));
});

router.put('/ai', async (req, res, next) => {
  try {
    const { provider, model } = req.body || {};
    if (!provider || !PROVIDER_CATALOG[provider]) {
      return res.status(400).json({ error: 'Invalid AI provider.' });
    }
    if (!model || typeof model !== 'string' || !model.trim()) {
      return res.status(400).json({ error: 'Model identifier is required.' });
    }

    await db.run('UPDATE users SET ai_provider = ?, ai_model = ? WHERE id = ?', [
      provider,
      model.trim(),
      req.user.id,
    ]);

    const updatedUser = { ...req.user, ai_provider: provider, ai_model: model.trim() };
    res.json(resolveAiConfig(updatedUser));
  } catch (err) {
    next(err);
  }
});

router.post('/ai/test', async (req, res, next) => {
  try {
    const { provider, model } = req.body || {};
    const current = resolveAiConfig(req.user);
    const overrideConfig = {
      provider: provider || current.provider,
      model: model || current.model,
    };
    const reply = await generateAI({
      user: req.user,
      overrideConfig,
      prompt: 'Reply with exactly: ExamAI connection verified.',
    });
    res.json({
      ok: true,
      message: `Connected to ${overrideConfig.provider} (${overrideConfig.model}): "${reply.trim().slice(0, 60)}"`,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
