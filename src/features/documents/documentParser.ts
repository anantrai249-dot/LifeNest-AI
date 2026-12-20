import type { ParsedDocumentMetadata } from '@/features/documents/documentSchemas';
import { sanitizePlainText } from '@/lib/validation';
import type { DocumentType } from '@/types/database';

export interface ParsedDocumentDraft {
  title: string;
  documentType: DocumentType;
  documentDate: string;
  extractedText: string;
  metadata: ParsedDocumentMetadata;
}

function deriveTitleFromFileName(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^/.]+$/, '');
  const spaced = withoutExt.replace(/[_-]+/g, ' ').trim();
  return sanitizePlainText(spaced).slice(0, 120) || 'Uploaded Medical Document';
}

function detectDocumentType(text: string, fileName: string): DocumentType {
  const combined = `${fileName} ${text}`.toLowerCase();

  if (/\b(vaccine|vaccination|immunization|booster|covishield|covaxin|dose\s*\d)\b/.test(combined)) {
    return 'vaccination_card';
  }
  if (/\b(invoice|receipt|pharmacy bill|medical bill|amount due|total paid|gst|tax invoice)\b/.test(combined)) {
    return 'medical_bill';
  }
  if (/\b(insurance|policy|coverage|claim|premium|subscriber)\b/.test(combined)) {
    return 'insurance';
  }
  if (/\b(rx|prescription|tablet|capsule|syrup|dosage|mg|twice daily|once daily)\b/.test(combined)) {
    return 'prescription';
  }
  if (/\b(report|lab|laboratory|hemoglobin|cbc|x-ray|mri|ultrasound|cholesterol|glucose|blood test)\b/.test(combined)) {
    return 'medical_report';
  }
  if (/\bbill\b/.test(combined)) {
    return 'medical_bill';
  }
  if (/\b(id card|aadhaar|passport|personal)\b/.test(combined)) {
    return 'personal';
  }
  return 'other';
}

const MONTH_INDEX: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

function extractFirstIsoDate(text: string): string {
  const isoMatch = text.match(/\b(20\d{2}|19\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    return isoMatch[0];
  }

  const slashMatch = text.match(/\b(0?[1-9]|[12]\d|3[01])[/-](0?[1-9]|1[0-2])[/-](20\d{2}|19\d{2})\b/);
  if (slashMatch) {
    const day = slashMatch[1].padStart(2, '0');
    const month = slashMatch[2].padStart(2, '0');
    const year = slashMatch[3];
    return `${year}-${month}-${day}`;
  }

  const namedMonthMatch = text.match(
    /\b(0?[1-9]|[12]\d|3[01])\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december),?\s+(20\d{2}|19\d{2})\b/i
  );
  if (namedMonthMatch) {
    const day = namedMonthMatch[1].padStart(2, '0');
    const month = MONTH_INDEX[namedMonthMatch[2].toLowerCase()];
    const year = namedMonthMatch[3];
    if (month) {
      return `${year}-${month}-${day}`;
    }
  }

  return '';
}

function extractDoctorName(text: string): string {
  const match = text.match(/\bDr\.?[ \t]+([A-Z][a-zA-Z.'-]*(?:[ \t]+[A-Z][a-zA-Z.'-]*){0,2})/);
  return match ? sanitizePlainText(match[0]).slice(0, 120) : '';
}

function extractMatchingLines(lines: readonly string[], pattern: RegExp, maxLines = 5): string {
  const hits: string[] = [];
  for (const line of lines) {
    if (pattern.test(line)) {
      hits.push(line);
      if (hits.length >= maxLines) break;
    }
  }
  return hits.join('\n').slice(0, 1000);
}

/**
 * Deterministically parses untrusted OCR/PDF text into editable draft fields.
 * All outputs require explicit human review before saving.
 */
export function parseDocumentText(
  rawText: string,
  fileName: string,
  extractionMethod: ParsedDocumentMetadata['extractionMethod'] = 'manual'
): ParsedDocumentDraft {
  const cleanedText = sanitizePlainText(rawText).slice(0, 50000);
  const lines = cleanedText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const medicinesText = extractMatchingLines(
    lines,
    /\b(\d+\s*(mg|mcg|ml|iu)|tablet|tab\.?|capsule|cap\.?|syrup|drops)\b/i
  );

  const dosageInstructions = extractMatchingLines(
    lines,
    /\b(once|twice|thrice|daily|morning|night|bedtime|after\s+food|before\s+food|od|bd|tid|qid|sos)\b/i
  );

  const checkupInstructions = extractMatchingLines(
    lines,
    /\b(follow[- ]?up|next\s+visit|review\s+after|revisit|fasting|blood\s+test|repeat\s+test|checkup)\b/i
  );

  return {
    title: deriveTitleFromFileName(fileName),
    documentType: detectDocumentType(cleanedText, fileName),
    documentDate: extractFirstIsoDate(cleanedText),
    extractedText: cleanedText,
    metadata: {
      doctorName: extractDoctorName(cleanedText),
      medicinesText,
      dosageInstructions,
      checkupInstructions,
      extractionMethod,
    },
  };
}
