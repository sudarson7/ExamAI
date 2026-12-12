import fs from 'node:fs/promises';
import JSZip from 'jszip';

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractXmlTextRuns(xml) {
  const paragraphs = xml.split(/<\/a:p>/);
  const lines = [];
  for (const para of paragraphs) {
    const matches = [...para.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)];
    if (matches.length > 0) {
      const line = matches.map((m) => decodeXmlEntities(m[1])).join('').trim();
      if (line) lines.push(line);
    }
  }
  return lines.join('\n');
}

function slideNumberFromPath(filePath) {
  const match = filePath.match(/(\d+)\.xml$/);
  return match ? Number(match[1]) : 0;
}

export async function extractPptxText(filePath, ext) {
  const buffer = await fs.readFile(filePath);

  if (ext === 'ppt') {
    // Legacy binary .ppt fallback: extract readable UTF-16LE / ASCII text blocks
    const asciiMatches = buffer.toString('latin1').match(/[A-Za-z0-9 ,.;:()\-/?'"%]{12,}/g) || [];
    const cleaned = asciiMatches
      .map((s) => s.trim())
      .filter((s) => !s.includes('PowerPoint') && !s.includes('Root Entry'))
      .join('\n');

    if (cleaned.length < 30) {
      throw new Error(
        'Legacy binary .ppt format could not be cleanly parsed. Please save or export as .pptx or .pdf and upload again.'
      );
    }
    return {
      text: cleaned,
      method: 'legacy-ppt-text-scan',
    };
  }

  const zip = await JSZip.loadAsync(buffer);
  const slidePaths = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => slideNumberFromPath(a) - slideNumberFromPath(b));

  if (slidePaths.length === 0) {
    throw new Error('No slides found inside this PPTX presentation.');
  }

  const sections = [];
  for (const slidePath of slidePaths) {
    const slideNum = slideNumberFromPath(slidePath);
    const slideXml = await zip.files[slidePath].async('string');
    const slideText = extractXmlTextRuns(slideXml);

    const notePath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    let noteText = '';
    if (zip.files[notePath]) {
      const noteXml = await zip.files[notePath].async('string');
      noteText = extractXmlTextRuns(noteXml);
    }

    if (slideText || noteText) {
      let block = `--- Slide ${slideNum} ---\n${slideText}`;
      if (noteText) block += `\n[Speaker Notes]\n${noteText}`;
      sections.push(block.trim());
    }
  }

  const finalText = sections.join('\n\n').trim();
  if (!finalText) {
    throw new Error(
      'This presentation appears to contain only images without embedded text. Export slides as PNG/JPG for OCR.'
    );
  }

  return {
    text: finalText,
    method: `jszip-pptx (${slidePaths.length} slides)`,
  };
}
