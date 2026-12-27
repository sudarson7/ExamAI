import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../../config/env.js';

const R2_PREFIX = 'r2://';
let s3Client = null;

export function isR2Enabled() {
  return Boolean(
    env.r2Endpoint &&
      env.r2AccessKeyId &&
      env.r2SecretAccessKey &&
      env.r2BucketName
  );
}

export function isR2StoredPath(filePath = '') {
  return typeof filePath === 'string' && filePath.startsWith(R2_PREFIX);
}

export function extractR2Key(filePath = '') {
  return isR2StoredPath(filePath) ? filePath.slice(R2_PREFIX.length) : '';
}

export function toR2StoredPath(key) {
  return `${R2_PREFIX}${key}`;
}

export function buildDocumentObjectKey(userId, storedName) {
  return `documents/${userId}/${storedName}`;
}

function getClient() {
  if (!isR2Enabled()) {
    throw new Error('Cloudflare R2 storage is not configured.');
  }
  if (!s3Client) {
    s3Client = new S3Client({
      region: 'auto',
      endpoint: env.r2Endpoint,
      credentials: {
        accessKeyId: env.r2AccessKeyId,
        secretAccessKey: env.r2SecretAccessKey,
      },
    });
  }
  return s3Client;
}

async function streamToFile(body, destPath) {
  if (body instanceof Readable) {
    await fsp.writeFile(destPath, body);
    return;
  }
  if (body?.transformToByteArray) {
    const bytes = await body.transformToByteArray();
    await fsp.writeFile(destPath, Buffer.from(bytes));
    return;
  }
  const webStream = Readable.fromWeb(body);
  await fsp.writeFile(destPath, webStream);
}

export async function uploadLocalFileToR2({ localFilePath, key, contentType }) {
  const client = getClient();
  const buffer = await fsp.readFile(localFilePath);
  await client.send(
    new PutObjectCommand({
      Bucket: env.r2BucketName,
      Key: key,
      Body: buffer,
      ContentType: contentType || 'application/octet-stream',
    })
  );
  return {
    key,
    storedPath: toR2StoredPath(key),
    size: buffer.length,
  };
}

export async function verifyR2Object(key) {
  const client = getClient();
  const head = await client.send(
    new HeadObjectCommand({
      Bucket: env.r2BucketName,
      Key: key,
    })
  );
  return {
    exists: true,
    contentLength: Number(head.ContentLength || 0),
    contentType: head.ContentType || 'application/octet-stream',
  };
}

/**
 * Persists a freshly uploaded file to Cloudflare R2 when configured,
 * removing the temporary local Multer file. Falls back to keeping the local
 * path in development when R2 is not configured.
 */
export async function persistUploadedDocument({
  localFilePath,
  userId,
  storedName,
  contentType,
}) {
  if (!isR2Enabled()) {
    return {
      storage: 'local',
      storedPath: localFilePath,
    };
  }

  const key = buildDocumentObjectKey(userId, storedName);
  await uploadLocalFileToR2({ localFilePath, key, contentType });
  await fsp.unlink(localFilePath).catch(() => {});

  return {
    storage: 'r2',
    storedPath: toR2StoredPath(key),
  };
}

/**
 * Provides a readable local file path to extraction helpers regardless of
 * whether the document is stored locally or in Cloudflare R2.
 * Automatically cleans up temporary downloaded files in R2 mode.
 */
export async function withStoredDocumentFile(doc, handler) {
  if (isR2StoredPath(doc.file_path)) {
    const key = extractR2Key(doc.file_path);
    const client = getClient();
    const res = await client.send(
      new GetObjectCommand({
        Bucket: env.r2BucketName,
        Key: key,
      })
    );
    const ext = path.extname(doc.original_name || '') || `.${doc.file_type || 'bin'}`;
    const tempPath = path.join(env.paths.uploadsDir, `r2-tmp-${crypto.randomUUID()}${ext}`);
    await streamToFile(res.Body, tempPath);
    try {
      return await handler(tempPath);
    } finally {
      await fsp.unlink(tempPath).catch(() => {});
    }
  }

  try {
    await fsp.access(doc.file_path);
  } catch {
    const err = new Error(
      'Original uploaded file is no longer in temporary server storage after a server restart; your extracted study text is still saved in the database. Re-upload the file if you want to re-extract it.'
    );
    err.statusCode = 404;
    throw err;
  }

  return handler(doc.file_path);
}

export async function getSignedDownloadUrl(doc, expiresIn = 120) {
  if (!isR2StoredPath(doc.file_path)) return null;
  const key = extractR2Key(doc.file_path);
  const client = getClient();
  const cmd = new GetObjectCommand({
    Bucket: env.r2BucketName,
    Key: key,
    ResponseContentDisposition: `attachment; filename="${encodeURIComponent(
      doc.original_name || 'document'
    )}"`,
  });
  return getSignedUrl(client, cmd, { expiresIn });
}

/**
 * Streams the original file directly over Express for authenticated downloads
 * in both Cloudflare R2 and local fallback modes.
 */
export async function streamStoredDocument(doc, res) {
  const safeFilename = String(doc.original_name || `document.${doc.file_type || 'bin'}`).replace(
    /["\r\n]/g,
    '_'
  );
  res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodeURIComponent(safeFilename)}`
  );

  if (isR2StoredPath(doc.file_path)) {
    const key = extractR2Key(doc.file_path);
    const client = getClient();
    const out = await client.send(
      new GetObjectCommand({
        Bucket: env.r2BucketName,
        Key: key,
      })
    );
    if (out.ContentLength) {
      res.setHeader('Content-Length', String(out.ContentLength));
    }
    const stream =
      out.Body instanceof Readable ? out.Body : Readable.fromWeb(out.Body);
    await new Promise((resolve, reject) => {
      stream.on('error', reject);
      res.on('finish', resolve);
      stream.pipe(res);
    });
    return;
  }

  try {
    await fsp.access(doc.file_path);
  } catch {
    const err = new Error(
      'Original uploaded file is no longer in temporary server storage. Only extracted text remains available.'
    );
    err.statusCode = 404;
    throw err;
  }

  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(doc.file_path);
    stream.on('error', reject);
    res.on('finish', resolve);
    stream.pipe(res);
  });
}

export async function deleteStoredDocumentFile(doc) {
  if (!doc?.file_path) return;

  if (isR2StoredPath(doc.file_path)) {
    if (!isR2Enabled()) return;
    const key = extractR2Key(doc.file_path);
    const client = getClient();
    await client
      .send(
        new DeleteObjectCommand({
          Bucket: env.r2BucketName,
          Key: key,
        })
      )
      .catch(() => {});
    return;
  }

  await fsp.unlink(doc.file_path).catch(() => {});
}
