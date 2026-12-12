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

export const env = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret:
    process.env.JWT_SECRET ||
    'examai-dev-secret-change-in-production-7f9a3e2c1b',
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
    dataDir: path.join(serverRoot, 'data'),
    uploadsDir: path.join(serverRoot, 'uploads'),
    clientDistDir: path.join(workspaceRoot, 'client', 'dist'),
  },
};
