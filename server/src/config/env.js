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
  r2AccountId: (process.env.R2_ACCOUNT_ID || '').trim(),
  r2AccessKeyId: (process.env.R2_ACCESS_KEY_ID || '').trim(),
  r2SecretAccessKey: (process.env.R2_SECRET_ACCESS_KEY || '').trim(),
  r2BucketName: (process.env.R2_BUCKET_NAME || '').trim(),
  r2Endpoint: (
    process.env.R2_ENDPOINT ||
    (process.env.R2_ACCOUNT_ID
      ? `https://${process.env.R2_ACCOUNT_ID.trim()}.r2.cloudflarestorage.com`
      : '')
  ).trim(),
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

export function validateProductionEnv(config = env) {
  if (!config.isProduction) return { warnings: [] };

  if (!config.hasCustomJwtSecret) {
    throw new Error('JWT_SECRET must be set to a strong secret in production.');
  }

  if (config.tursoDatabaseUrl && !config.tursoAuthToken) {
    throw new Error('TURSO_AUTH_TOKEN is required when TURSO_DATABASE_URL is configured.');
  }

  const r2Parts = [
    config.r2Endpoint,
    config.r2AccessKeyId,
    config.r2SecretAccessKey,
    config.r2BucketName,
  ];
  const anyR2 = r2Parts.some(Boolean);
  const allR2 = r2Parts.every(Boolean);
  if (anyR2 && !allR2) {
    throw new Error(
      'Incomplete Cloudflare R2 configuration. Set R2_ACCOUNT_ID (or R2_ENDPOINT), R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.'
    );
  }

  const warnings = [];
  if (!config.tursoDatabaseUrl) {
    warnings.push('TURSO_DATABASE_URL is not set; using local SQLite on ephemeral disk.');
  }
  if (!allR2) {
    warnings.push('Cloudflare R2 variables are not set; using local upload directory.');
  }
  return { warnings };
}
