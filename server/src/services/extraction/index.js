import { extractPdfText } from './pdfExtractor.js';
import { extractPptxText } from './pptxExtractor.js';
import { extractImageOcrText } from './ocrExtractor.js';

export async function extractTextFromFile(filePath, fileType) {
  const ext = String(fileType || '').toLowerCase();

  if (ext === 'pdf') {
    return extractPdfText(filePath);
  }
  if (ext === 'pptx' || ext === 'ppt') {
    return extractPptxText(filePath, ext);
  }
  if (ext === 'jpg' || ext === 'jpeg' || ext === 'png') {
    return extractImageOcrText(filePath);
  }

  throw new Error(`Unsupported file type "${ext}" for text extraction.`);
}
