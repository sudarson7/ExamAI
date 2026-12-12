import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '../..');
const workspaceRoot = path.resolve(serverRoot, '..');

// Load .env from workspace root or server folder if present
for (const envPath of [path.join(workspaceRoot, '.env'), path.join(serverRoot, '.env')]) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }
}

const rawClientUrls = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((u) => u.trim().replace(/\/$/, ''))
  .filter(Boolean);

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  clientUrl: rawClientUrls[0] || 'http://localhost:5173',
  clientUrls: rawClientUrls,
  jwtSecret:
    process.env.JWT_SECRET ||
    'examai-dev-secret-change-in-production-7f9a3e2c1b',
  hasCustomJwtSecret: Boolean(
    process.env.JWT_SECRET &&
      process.env.JWT_SECRET !== 'change_this_to_a_long_random_secret_in_production'
  ),
  tursoDatabaseUrl: (process.env.TURSO_DATABASE_URL || '').trim(),
  tursoAuthToken: (process.env.TURSO_AUTH_TOKEN || '').trim(),
  aiProvider: process.env.AI_PROVIDER || 'gemini',
  aiModel: process.env.AI_MODEL || 'gemini-3.5-flash-lite',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  groqApiKey: process.env.GROQ_API_KEY || '',
  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  customAiBaseUrl: process.env.CUSTOM_AI_BASE_URL || '',
  customAiApiKey: process.env.CUSTOM_AI_API_KEY || '',
  paths: {
    serverRoot,
    workspaceRoot,
    dataDir: process.env.DATA_DIR
      ? path.resolve(process.env.DATA_DIR)
      : path.join(serverRoot, 'data'),
    uploadsDir: process.env.UPLOADS_DIR
      ? path.resolve(process.env.UPLOADS_DIR)
      : path.join(serverRoot, 'uploads'),
    clientDistDir: path.join(workspaceRoot, 'client', 'dist'),
  },
};
