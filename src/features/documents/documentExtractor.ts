import type { ParsedDocumentMetadata } from '@/features/documents/documentSchemas';

export interface ExtractionResult {
  rawText: string;
  method: ParsedDocumentMetadata['extractionMethod'];
}

const MAX_PDF_TEXT_PAGES = 8;
const MAX_PDF_OCR_PAGES = 3;

async function runTesseractOcr(
  input: File | HTMLCanvasElement,
  onProgress?: (message: string) => void
): Promise<string> {
  onProgress?.('Initializing browser OCR engine...');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    logger: (info) => {
      if (info.status === 'recognizing text' && typeof info.progress === 'number') {
        onProgress?.(`Scanning text (${Math.round(info.progress * 100)}%)...`);
      }
    },
  });

  try {
    const result = await worker.recognize(input);
    return result.data.text ?? '';
  } finally {
    await worker.terminate();
  }
}

async function extractFromPdf(
  file: File,
  onProgress?: (message: string) => void
): Promise<ExtractionResult> {
  onProgress?.('Reading PDF document...');
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const textParts: string[] = [];
  const totalPages = Math.min(pdf.numPages, MAX_PDF_TEXT_PAGES);

  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
    onProgress?.(`Extracting text from PDF page ${pageNumber} of ${totalPages}...`);
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
      .join(' ')
      .trim();
    if (pageText) {
      textParts.push(pageText);
    }
  }

  const combinedText = textParts.join('\n').trim();
  if (combinedText.length >= 25) {
    return { rawText: combinedText, method: 'pdf-text' };
  }

  // Fallback for scanned image-only PDFs: render first few pages to canvas and OCR them
  const ocrParts: string[] = [];
  const ocrPageCount = Math.min(pdf.numPages, MAX_PDF_OCR_PAGES);

  for (let pageNumber = 1; pageNumber <= ocrPageCount; pageNumber++) {
    onProgress?.(`Rendering scanned PDF page ${pageNumber} of ${ocrPageCount} for OCR...`);
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1.75 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) continue;

    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const ocrText = await runTesseractOcr(canvas, onProgress);
    if (ocrText.trim()) {
      ocrParts.push(ocrText.trim());
    }
  }

  return {
    rawText: ocrParts.join('\n').trim(),
    method: 'ocr-pdf',
  };
}

/**
 * Extracts text locally in the browser using PDF.js for PDFs and Tesseract.js for images/scanned PDFs.
 */
export async function extractDocumentTextInBrowser(
  file: File,
  onProgress?: (message: string) => void
): Promise<ExtractionResult> {
  if (file.type === 'application/pdf') {
    return extractFromPdf(file, onProgress);
  }

  const text = await runTesseractOcr(file, onProgress);
  return {
    rawText: text.trim(),
    method: 'ocr-image',
  };
}
