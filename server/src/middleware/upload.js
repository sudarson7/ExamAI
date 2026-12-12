import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.ppt', '.pptx', '.jpg', '.jpeg', '.png']);
const ALLOWED_MIME_PREFIXES = [
  'application/pdf',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/jpeg',
  'image/png',
  'application/octet-stream',
];

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, env.paths.uploadsDir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return cb(
      new AppError(
        `Unsupported file extension "${ext}". Supported: PDF, PPT, PPTX, JPG, PNG.`,
        400
      )
    );
  }
  const mime = (file.mimetype || '').toLowerCase();
  if (mime && !ALLOWED_MIME_PREFIXES.some((allowed) => mime.startsWith(allowed))) {
    return cb(new AppError(`Unsupported file MIME type "${mime}".`, 400));
  }
  cb(null, true);
}

export const uploadSingle = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB
  },
}).single('file');
