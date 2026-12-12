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

router.get('/conversations', (req, res) => {
  const conversations = db
    .prepare(
      `SELECT id, title, document_ids, created_at, updated_at
       FROM conversations WHERE user_id = ? ORDER BY updated_at DESC`
    )
    .all(req.user.id);
  res.json({ conversations });
});

router.get('/conversations/:id', (req, res) => {
  const conversation = db
    .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  const messages = db
    .prepare(
      'SELECT id, role, content, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC'
    )
    .all(conversation.id);

  res.json({ conversation, messages });
});

router.delete('/conversations/:id', (req, res) => {
  const result = db
    .prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }
  res.json({ deleted: true });
});

router.post('/stream', async (req, res) => {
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
    conversation = db
      .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
      .get(convId, req.user.id);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    db.prepare('UPDATE conversations SET document_ids = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(docIdsArray),
      now,
      convId
    );
  } else {
    convId = crypto.randomUUID();
    const title = cleanMessage.length > 52 ? `${cleanMessage.slice(0, 52)}...` : cleanMessage;
    db.prepare(
      `INSERT INTO conversations (id, user_id, title, document_ids, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(convId, req.user.id, title, JSON.stringify(docIdsArray), now, now);
    conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId);
  }

  // Load prior conversation history before inserting current message
  const priorMessages = db
    .prepare(
      'SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT 20'
    )
    .all(convId);

  const userMsgId = crypto.randomUUID();
  db.prepare(
    'INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(userMsgId, convId, 'user', cleanMessage, now);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  writeSse(res, 'meta', { conversationId: convId, conversation });

  try {
    const docs = getDocumentTextsForUser(req.user.id, docIdsArray);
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
    db.prepare(
      'INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(assistantMsgId, convId, 'assistant', fullReply, finishedAt);

    db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(finishedAt, convId);

    writeSse(res, 'done', { conversationId: convId, assistantMessageId: assistantMsgId });
    res.end();
  } catch (err) {
    writeSse(res, 'error', { error: err.message || 'Failed to generate AI response.' });
    res.end();
  }
});

router.post('/regenerate', async (req, res) => {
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

  const conversation = db
    .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
    .get(conversationId, req.user.id);

  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  const messages = db
    .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
    .all(conversationId);

  const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === 'user');
  if (lastUserIdx === -1) {
    return res.status(400).json({ error: 'No user prompt found to regenerate from.' });
  }

  const actualUserIdx = messages.length - 1 - lastUserIdx;
  const lastUserMsg = messages[actualUserIdx];
  const history = messages.slice(0, actualUserIdx).map((m) => ({ role: m.role, content: m.content }));

  // Remove trailing assistant message(s) after lastUserMsg
  const toDelete = messages.slice(actualUserIdx + 1);
  for (const m of toDelete) {
    db.prepare('DELETE FROM messages WHERE id = ?').run(m.id);
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  try {
    const docIdsArray = Array.isArray(documentIds) ? documentIds : [];
    const docs = getDocumentTextsForUser(req.user.id, docIdsArray);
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
    db.prepare(
      'INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(assistantMsgId, conversationId, 'assistant', fullReply, finishedAt);

    db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(
      finishedAt,
      conversationId
    );

    writeSse(res, 'done', { conversationId, assistantMessageId: assistantMsgId });
    res.end();
  } catch (err) {
    writeSse(res, 'error', { error: err.message || 'Failed to regenerate response.' });
    res.end();
  }
});

export default router;
