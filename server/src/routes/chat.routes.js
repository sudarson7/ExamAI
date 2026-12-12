import { Router } from 'express';
import crypto from 'node:crypto';
import { db, getDocumentTextsForUser } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { streamAI } from '../services/ai/aiProvider.js';
import { getChatSystemPrompt } from '../services/ai/prompts.js';

const router = Router();
router.use(requireAuth);

function writeSse(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

router.get('/conversations', async (req, res, next) => {
  try {
    const conversations = await db.all(
      `SELECT id, title, document_ids, created_at, updated_at
       FROM conversations WHERE user_id = ? ORDER BY updated_at DESC`,
      [req.user.id]
    );
    res.json({ conversations });
  } catch (err) {
    next(err);
  }
});

router.get('/conversations/:id', async (req, res, next) => {
  try {
    const conversation = await db.get(
      'SELECT * FROM conversations WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const messages = await db.all(
      'SELECT id, role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC',
      [conversation.id]
    );

    res.json({ conversation, messages });
  } catch (err) {
    next(err);
  }
});

router.delete('/conversations/:id', async (req, res, next) => {
  try {
    const result = await db.run(
      'DELETE FROM conversations WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.post('/stream', async (req, res, next) => {
  try {
    const {
      conversationId,
      message,
      documentIds = [],
      language = 'en',
      voiceMode = false,
      explanationStyle = 'standard',
    } = req.body || {};
    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Message text is required.' });
    }

    const cleanMessage = message.trim();
    const docIdsArray = Array.isArray(documentIds) ? documentIds : [];
    const now = new Date().toISOString();

    let convId = conversationId;
    let conversation = null;

    if (convId) {
      conversation = await db.get(
        'SELECT * FROM conversations WHERE id = ? AND user_id = ?',
        [convId, req.user.id]
      );
      if (!conversation) {
        return res.status(404).json({ error: 'Conversation not found.' });
      }
      await db.run(
        'UPDATE conversations SET document_ids = ?, updated_at = ? WHERE id = ?',
        [JSON.stringify(docIdsArray), now, convId]
      );
    } else {
      convId = crypto.randomUUID();
      const title = cleanMessage.length > 52 ? `${cleanMessage.slice(0, 52)}...` : cleanMessage;
      await db.run(
        `INSERT INTO conversations (id, user_id, title, document_ids, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [convId, req.user.id, title, JSON.stringify(docIdsArray), now, now]
      );
      conversation = await db.get('SELECT * FROM conversations WHERE id = ?', [convId]);
    }

    // Load prior conversation history before inserting current message
    const priorMessages = await db.all(
      'SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT 20',
      [convId]
    );

    const userMsgId = crypto.randomUUID();
    await db.run(
      'INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
      [userMsgId, convId, 'user', cleanMessage, now]
    );

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    writeSse(res, 'meta', { conversationId: convId, conversation });

    try {
      const docs = await getDocumentTextsForUser(req.user.id, docIdsArray);
      const systemInstruction = getChatSystemPrompt(docs, {
        language,
        voiceMode,
        explanationStyle,
      });

      const fullReply = await streamAI({
        user: req.user,
        systemInstruction,
        prompt: cleanMessage,
        history: priorMessages,
        onToken: (piece) => {
          writeSse(res, 'token', { text: piece });
        },
      });

      const assistantMsgId = crypto.randomUUID();
      const finishedAt = new Date().toISOString();
      await db.run(
        'INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
        [assistantMsgId, convId, 'assistant', fullReply, finishedAt]
      );

      await db.run('UPDATE conversations SET updated_at = ? WHERE id = ?', [
        finishedAt,
        convId,
      ]);

      writeSse(res, 'done', { conversationId: convId, assistantMessageId: assistantMsgId });
      res.end();
    } catch (err) {
      writeSse(res, 'error', { error: err.message || 'Failed to generate AI response.' });
      res.end();
    }
  } catch (err) {
    next(err);
  }
});

router.post('/regenerate', async (req, res, next) => {
  try {
    const {
      conversationId,
      documentIds = [],
      language = 'en',
      voiceMode = false,
      explanationStyle = 'standard',
    } = req.body || {};
    if (!conversationId) {
      return res.status(400).json({ error: 'conversationId is required.' });
    }

    const conversation = await db.get(
      'SELECT * FROM conversations WHERE id = ? AND user_id = ?',
      [conversationId, req.user.id]
    );

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }

    const messages = await db.all(
      'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC',
      [conversationId]
    );

    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) {
      return res.status(400).json({ error: 'No user prompt found to regenerate from.' });
    }

    const actualUserIdx = messages.length - 1 - lastUserIdx;
    const lastUserMsg = messages[actualUserIdx];
    const history = messages
      .slice(0, actualUserIdx)
      .map((m) => ({ role: m.role, content: m.content }));

    // Remove trailing assistant message(s) after lastUserMsg
    const toDelete = messages.slice(actualUserIdx + 1);
    for (const m of toDelete) {
      await db.run('DELETE FROM messages WHERE id = ?', [m.id]);
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    try {
      const docIdsArray = Array.isArray(documentIds) ? documentIds : [];
      const docs = await getDocumentTextsForUser(req.user.id, docIdsArray);
      const systemInstruction = getChatSystemPrompt(docs, {
        language,
        voiceMode,
        explanationStyle,
      });

      const fullReply = await streamAI({
        user: req.user,
        systemInstruction,
        prompt: lastUserMsg.content,
        history,
        onToken: (piece) => {
          writeSse(res, 'token', { text: piece });
        },
      });

      const assistantMsgId = crypto.randomUUID();
      const finishedAt = new Date().toISOString();
      await db.run(
        'INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)',
        [assistantMsgId, conversationId, 'assistant', fullReply, finishedAt]
      );

      await db.run('UPDATE conversations SET updated_at = ? WHERE id = ?', [
        finishedAt,
        conversationId,
      ]);

      writeSse(res, 'done', { conversationId, assistantMessageId: assistantMsgId });
      res.end();
    } catch (err) {
      writeSse(res, 'error', { error: err.message || 'Failed to regenerate response.' });
      res.end();
    }
  } catch (err) {
    next(err);
  }
});

export default router;
