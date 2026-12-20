import type { ParsedDocumentMetadata } from '@/features/documents/documentSchemas';
import { sanitizePlainText } from '@/lib/validation';

export type MedicineScanSourceType =
  | 'medicine_strip'
  | 'medicine_box'
  | 'prescription'
  | 'pharmacy_bill'
  | 'unknown';

export interface ParsedMedicineCandidate {
  id: string;
  medicineName: string;
  strength: string;
  manufacturer: string;
  quantity: number | null;
  expiryDate: string;
  batchNumber: string;
  dosageInstructions: string;
}

export interface ParsedMedicineScanResult {
  sourceType: MedicineScanSourceType;
  extractionMethod: ParsedDocumentMetadata['extractionMethod'];
  extractedText: string;
  sharedManufacturer: string;
  sharedBatchNumber: string;
  sharedExpiryDate: string;
  sharedQuantity: number | null;
  medicines: ParsedMedicineCandidate[];
}

const MONTH_NAME_TO_NUM: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function monthEndIso(year: number, month: number): string {
  if (year < 1990 || year > 2100 || month < 1 || month > 12) return '';
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

function normalizeYear(rawYear: string): number {
  const num = Number(rawYear);
  if (rawYear.length === 2) {
    return 2000 + num;
  }
  return num;
}

export function extractExpiryDate(text: string): string {
  // Prioritize explicit expiry markers so manufacturing/invoice dates are not confused with expiry
  const markerMatch = text.match(
    /\b(?:EXP(?:IRY)?(?:\s*DATE)?|USE\s*BEFORE|EXP\.)\s*[:.-]?\s*([^\n|;]{4,24})/i
  );
  const candidate = markerMatch ? markerMatch[1].trim() : '';
  if (!candidate) return '';

  const isoMatch = candidate.match(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) return isoMatch[0];

  const dmyMatch = candidate.match(/\b(0?[1-9]|[12]\d|3[01])[/-](0?[1-9]|1[0-2])[/-](20\d{2})\b/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const mmYyyyMatch = candidate.match(/\b(0?[1-9]|1[0-2])[/-](20\d{2}|\d{2})\b/);
  if (mmYyyyMatch) {
    return monthEndIso(normalizeYear(mmYyyyMatch[2]), Number(mmYyyyMatch[1]));
  }

  const namedMonthMatch = candidate.match(
    /\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)[.,\s/-]+(20\d{2}|\d{2})\b/i
  );
  if (namedMonthMatch) {
    const month = MONTH_NAME_TO_NUM[namedMonthMatch[1].toLowerCase()];
    if (month) {
      return monthEndIso(normalizeYear(namedMonthMatch[2]), month);
    }
  }

  return '';
}

export function extractBatchNumber(text: string): string {
  const match = text.match(
    /\b(?:Batch\s*(?:No\.?|Number|#)?|B\.?\s*No\.?|Lot\s*(?:No\.?)?)\s*[:.-]?\s*([A-Za-z0-9][A-Za-z0-9/-]{2,24})/i
  );
  if (!match?.[1]) return '';
  const cleaned = sanitizePlainText(match[1]).replace(/[|.,;]+$/, '');
  return cleaned.slice(0, 60);
}

export function extractManufacturer(text: string): string {
  const labelMatch = text.match(
    /\b(?:Mfg\.?\s*by|Manufactured\s*by|Mktd\.?\s*by|Marketed\s*by|Mfr\.?|Mfg)\s*[:.-]?\s*([^\n|;]{3,120})/i
  );
  if (labelMatch?.[1]) {
    const stopAtMeta = labelMatch[1]
      .split(/\b(?:Batch|B\.?\s*No|Lot|Exp(?:iry)?|Qty|Quantity|MRP)\b/i)[0]
      .trim();
    const cleaned = sanitizePlainText(stopAtMeta).replace(/[.,;:\s-]+$/, '');
    if (cleaned.length >= 3) {
      return cleaned.slice(0, 160);
    }
  }

  const companyLineMatch = text.match(
    /^.*?([A-Z][A-Za-z0-9&.,'\s-]{2,80}\b(?:Pharmaceuticals?|Pharma|Labs?|Laboratories|Healthcare|Lifesciences|Remedies|Formulations)\b(?:\s*(?:Pvt\.?\s*)?(?:Ltd\.?|Limited|LLP|Inc\.?))?)\b.*$/im
  );
  if (companyLineMatch?.[1]) {
    return sanitizePlainText(companyLineMatch[1]).slice(0, 160);
  }

  return '';
}

export function extractPackQuantity(text: string): number | null {
  const qtyMatch = text.match(/\b(?:Qty|Quantity|Count)\s*[:.-]?\s*(\d{1,4})\b/i);
  if (qtyMatch?.[1]) {
    const n = Number(qtyMatch[1]);
    if (n >= 1 && n <= 10000) return n;
  }

  const packMatch = text.match(
    /\b(?:Strip|Pack|Box|Bottle|Blister)\s+of\s+(\d{1,4})\s*(?:tablets?|tabs?|capsules?|caps?|pills?|ml)?\b/i
  );
  if (packMatch?.[1]) {
    const n = Number(packMatch[1]);
    if (n >= 1 && n <= 10000) return n;
  }

  // Strip-level pack count (e.g., "15 Tablets"), avoiding dosage phrases like "1 tablet twice daily"
  const safeText = text.replace(
    /\b\d+\s*(?:tablet|tablets|tab|tabs|capsule|capsules|cap|caps|pill|pills)\s+(?:once|twice|thrice|daily|at\s+bedtime|morning|night|before|after|every)\b/gi,
    ' '
  );
  const packCountMatch = safeText.match(
    /\b(\d{1,4})\s*(?:tablets?|tabs?|capsules?|caps?|pills?)\b/i
  );
  if (packCountMatch?.[1]) {
    const n = Number(packCountMatch[1]);
    if (n >= 1 && n <= 10000) return n;
  }

  return null;
}

export function extractStrength(text: string): string {
  const matches = text.match(
    /\b\d+(?:\.\d+)?\s*(?:mg|mcg|gm|iu|ml|%)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:ml|mg|g))?/gi
  );
  if (!matches || matches.length === 0) return '';

  const unique: string[] = [];
  for (const raw of matches) {
    const norm = raw.replace(/\s+/g, ' ').trim();
    if (!unique.some((existing) => existing.toLowerCase() === norm.toLowerCase())) {
      unique.push(norm);
    }
    if (unique.length >= 2) break;
  }
  return unique.join(' + ').slice(0, 60);
}

export function extractExplicitDosage(text: string): string {
  const dosageSegment = text.match(
    /\b((?:\d+\s*(?:tablet|tablets|tab|tabs|capsule|capsules|cap|caps|ml|drops?)\s+)?(?:once|twice|thrice|four\s+times)\s+(?:daily|a\s+day)(?:\s+(?:after|before)\s+(?:food|meals|breakfast|dinner))?(?:\s+if\s+needed)?|\d\s*-\s*\d\s*-\s*\d(?:\s+(?:after|before)\s+(?:food|meals))?|\d+\s*(?:tablet|tablets|capsule|capsules|cap|caps|ml|drops?)\s+(?:at\s+bedtime|in\s+the\s+morning|daily)(?:\s+daily)?(?:\s+(?:after|before)\s+(?:food|meals))?|\b(?:OD|BD|BID|TID|QID|SOS)\b)/i
  );
  return dosageSegment?.[1] ? sanitizePlainText(dosageSegment[1]).slice(0, 200) : '';
}

function cleanCandidateName(line: string): string {
  let working = line
    .replace(/^\s*(?:\d+[.)]|[-•*]|Rx[:.\s]*)\s*/i, '')
    .replace(/^\s*(?:Tab(?:let)?s?|Cap(?:sule)?s?|Syp\.?|Syrup|Inj(?:ection)?\.?|Drops|Oint(?:ment)?|Cream|Gel)\.?\s+/i, '');

  // Truncate metadata sections cleanly while keeping the primary brand/medicine name
  working = working.split(/\s*[|—]\s*/)[0] ?? working;
  working = working.split(/\b(?:Batch|B\.?\s*No|Lot|Exp(?:iry)?|Qty|Quantity|Mfg|MRP)\b/i)[0] ?? working;
  working = working.replace(/\([^)]*(?:mg|mcg|gm|iu|ml|%)[^)]*\)/gi, ' ');
  working = working.replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|gm|iu|ml|%)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:ml|mg|g))?/gi, ' ');
  working = working.replace(/\b(IP|BP|USP)\b/g, ' ');
  working = sanitizePlainText(working).replace(/^[-:.,\s]+|[-:.,\s]+$/g, '');

  return working.slice(0, 160);
}

function detectScanSourceType(text: string, fileName: string): MedicineScanSourceType {
  const combined = `${fileName} ${text}`.toLowerCase();
  if (/\b(invoice|receipt|tax invoice|total paid|amount due|pharmacy bill|bill no)\b/.test(combined)) {
    return 'pharmacy_bill';
  }
  if (/\b(rx|dr\.?|prescription|once daily|twice daily|thrice daily|1-0-1|1-1-1|follow[- ]?up)\b/.test(combined)) {
    return 'prescription';
  }
  if (/\b(box|carton)\b/.test(combined)) {
    return 'medicine_box';
  }
  if (/\b(batch|b\.?\s*no|mfg|exp|expiry|strip|blister|ip|tablets?|capsules?)\b/.test(combined)) {
    return 'medicine_strip';
  }
  return 'unknown';
}

const NON_MEDICINE_LINE_RE =
  /^(?:patient|dr\.?|doctor|clinic|hospital|medical\s+store|pharmacy|address|phone|tel|date|invoice|gst|total|subtotal|amount|paid|balance|mfg\.?|manufactured|mktd\.?|marketed|batch|b\.?\s*no|lot|exp(?:iry)?|use\s+before|follow[- ]?up|rx|notes?)\b[:.\s-]*/i;

const MEDICINE_LINE_RE =
  /(?:^\s*\d+[.)]\s+|^\s*(?:Tab(?:let)?s?|Cap(?:sule)?s?|Syp\.?|Syrup|Inj(?:ection)?\.?|Drops|Oint(?:ment)?|Cream|Gel)\.?\s+|\b\d+(?:\.\d+)?\s*(?:mg|mcg|gm|iu|ml)\b)/i;

/**
 * Deterministically extracts editable medicine inventory drafts from OCR or PDF text
 * covering medicine strips, boxes, pharmacy bills, and multi-medicine prescriptions.
 * Never fabricates missing quantities, dosages, or clinical fields.
 */
export function parseMedicineScanText(
  rawText: string,
  fileName: string,
  extractionMethod: ParsedDocumentMetadata['extractionMethod'] = 'ocr-image'
): ParsedMedicineScanResult {
  const cleanedText = sanitizePlainText(rawText).slice(0, 50000);
  const sourceType = detectScanSourceType(cleanedText, fileName);
  const sharedManufacturer = extractManufacturer(cleanedText);
  const sharedBatchNumber = extractBatchNumber(cleanedText);
  const sharedExpiryDate = extractExpiryDate(cleanedText);
  const sharedQuantity = extractPackQuantity(cleanedText);

  const lines = cleanedText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const rawBlocks: string[] = [];

  if (sourceType === 'prescription' || sourceType === 'pharmacy_bill') {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (NON_MEDICINE_LINE_RE.test(line)) {
        // Attach trailing batch/expiry/qty lines on bills onto previous item
        if (rawBlocks.length > 0 && /\b(batch|b\.?\s*no|exp|qty|mfg|daily|food)\b/i.test(line)) {
          rawBlocks[rawBlocks.length - 1] = `${rawBlocks[rawBlocks.length - 1]} | ${line}`;
        }
        continue;
      }

      if (MEDICINE_LINE_RE.test(line)) {
        rawBlocks.push(line);
      } else if (
        rawBlocks.length > 0 &&
        /\b(once|twice|thrice|daily|food|bedtime|qty|batch|exp)\b/i.test(line)
      ) {
        rawBlocks[rawBlocks.length - 1] = `${rawBlocks[rawBlocks.length - 1]} | ${line}`;
      }
    }
  } else {
    // Medicine strip / carton: keep top brand header + full strip metadata together as one candidate
    const firstNonMetaLine = lines.find(
      (line) =>
        !NON_MEDICINE_LINE_RE.test(line) &&
        !/\b(strip\s+of|pack\s+of|tablets?\s+ip|capsules?\s+ip)\b/i.test(line)
    );
    const hasMedicineSignal =
      MEDICINE_LINE_RE.test(cleanedText) ||
      Boolean(sharedBatchNumber || sharedExpiryDate || sharedManufacturer || sharedQuantity !== null);

    if (hasMedicineSignal && firstNonMetaLine) {
      rawBlocks.push(`${firstNonMetaLine}\n${cleanedText}`);
    }
  }

  const medicines: ParsedMedicineCandidate[] = [];
  rawBlocks.slice(0, 12).forEach((block, index) => {
    const firstLine = block.split('\n')[0] ?? block;
    const medicineName = cleanCandidateName(firstLine);
    if (!medicineName || medicineName.length < 2) return;

    const lineManufacturer = extractManufacturer(block);
    const lineBatch = extractBatchNumber(block);
    const lineExpiry = extractExpiryDate(block);
    const lineQty = extractPackQuantity(block);
    const lineStrength = extractStrength(block);
    const lineDosage = extractExplicitDosage(block);

    const isSinglePack = rawBlocks.length === 1;
    medicines.push({
      id: `ocr-med-${index + 1}`,
      medicineName,
      strength: lineStrength,
      manufacturer: lineManufacturer || (isSinglePack ? sharedManufacturer : ''),
      quantity: lineQty !== null ? lineQty : isSinglePack ? sharedQuantity : null,
      expiryDate: lineExpiry || (isSinglePack ? sharedExpiryDate : ''),
      batchNumber: lineBatch || (isSinglePack ? sharedBatchNumber : ''),
      dosageInstructions: lineDosage,
    });
  });

  return {
    sourceType,
    extractionMethod,
    extractedText: cleanedText,
    sharedManufacturer,
    sharedBatchNumber,
    sharedExpiryDate,
    sharedQuantity,
    medicines,
  };
}
