import fs from 'node:fs';
import path from 'node:path';
import { env } from '../src/config/env.js';
import { db, initDatabase } from '../src/db/database.js';
import {
  buildDocumentObjectKey,
  isR2Enabled,
  isR2StoredPath,
  uploadLocalFileToR2,
  verifyR2Object,
} from '../src/services/storage/storageService.js';

const isDryRun = process.argv.includes('--dry-run');

function resolveLocalFileCandidate(doc) {
  if (doc.file_path && !isR2StoredPath(doc.file_path) && fs.existsSync(doc.file_path)) {
    return doc.file_path;
  }
  if (doc.stored_name) {
    const fallback = path.join(env.paths.uploadsDir, doc.stored_name);
    if (fs.existsSync(fallback)) return fallback;
  }
  return null;
}

async function run() {
  await initDatabase();

  const docs = await db.all(
    'SELECT id, user_id, original_name, stored_name, file_path, mime_type, file_size FROM documents ORDER BY created_at ASC'
  );

  console.log(`Database mode: ${db.mode}`);
  console.log(`Total document records found: ${docs.length}`);

  const alreadyR2 = docs.filter((d) => isR2StoredPath(d.file_path));
  const pending = docs.filter((d) => !isR2StoredPath(d.file_path));

  console.log(`Already in R2: ${alreadyR2.length}`);
  console.log(`Local/pending migration: ${pending.length}`);

  let missingLocalCount = 0;
  for (const doc of pending) {
    const localPath = resolveLocalFileCandidate(doc);
    if (!localPath) {
      missingLocalCount += 1;
      console.log(`  - [MISSING LOCAL FILE] ${doc.original_name} (${doc.id})`);
    } else {
      const size = fs.statSync(localPath).size;
      console.log(`  - [READY] ${doc.original_name} (${size} bytes) -> ${localPath}`);
    }
  }

  if (isDryRun) {
    console.log(
      `\n[Dry Run] R2 configured: ${isR2Enabled()}. No files uploaded and no DB rows or local files modified.`
    );
    return;
  }

  if (!isR2Enabled()) {
    console.error(
      '\nCloudflare R2 credentials (R2_ENDPOINT / R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME) are not configured.'
    );
    process.exitCode = 1;
    return;
  }

  let migrated = 0;
  let skipped = 0;

  for (const doc of pending) {
    const localPath = resolveLocalFileCandidate(doc);
    if (!localPath) {
      skipped += 1;
      continue;
    }

    const storedName = doc.stored_name || path.basename(localPath);
    const key = buildDocumentObjectKey(doc.user_id, storedName);

    const uploaded = await uploadLocalFileToR2({
      localFilePath: localPath,
      key,
      contentType: doc.mime_type || 'application/octet-stream',
    });

    const verified = await verifyR2Object(key);
    if (!verified.exists || verified.contentLength !== uploaded.size) {
      throw new Error(`R2 verification mismatch for ${doc.original_name} (${key})`);
    }

    await db.run('UPDATE documents SET file_path = ? WHERE id = ?', [
      uploaded.storedPath,
      doc.id,
    ]);

    migrated += 1;
    console.log(`  ✓ Uploaded & verified: ${doc.original_name} -> ${uploaded.storedPath}`);
  }

  console.log(
    `\nR2 upload migration complete. Migrated=${migrated}, Skipped/Missing=${skipped}, AlreadyInR2=${alreadyR2.length}.`
  );
  console.log('Local files in server/uploads/ were preserved and not deleted.');
}

run().catch((err) => {
  console.error('\nR2 migration failed:', err.message);
  process.exit(1);
});
