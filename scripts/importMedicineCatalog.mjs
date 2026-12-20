import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

export const DEFAULT_SOURCE_NAME = 'indian_medicine_dataset_mit';
const ALLOWED_MEDICINE_TYPES = new Set([
  'allopathy',
  'ayurveda',
  'homeopathy',
  'unani',
  'siddha',
  'supplement',
  'other',
]);

function cleanCell(value, maxLen) {
  if (value === undefined || value === null) return '';
  let out = '';
  const str = String(value);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if ((code >= 32 && code !== 127) || code === 9) {
      out += str[i];
    }
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Parses a single RFC-4180 CSV line supporting quoted fields and escaped "" quotes.
 */
export function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function parseBooleanFlag(value) {
  const norm = String(value ?? '').trim().toLowerCase();
  return norm === 'true' || norm === '1' || norm === 'yes';
}

function extractStrength(comp1, comp2, name) {
  const matches = [];
  for (const src of [comp1, comp2]) {
    if (!src) continue;
    const paren = src.match(/\(([^)]+)\)/);
    if (paren?.[1]) matches.push(paren[1].trim());
  }
  if (matches.length > 0) {
    return matches.join(' + ').slice(0, 80);
  }
  const nameMatch = name.match(/\b(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%))\b/i);
  return nameMatch ? nameMatch[1].replace(/\s+/g, ' ').slice(0, 80) : null;
}

function extractDosageForm(packLabel, name) {
  const combined = `${packLabel} ${name}`.toLowerCase();
  const forms = [
    ['tablet', 'Tablet'],
    ['capsule', 'Capsule'],
    ['syrup', 'Syrup'],
    ['suspension', 'Suspension'],
    ['drops', 'Drops'],
    ['injection', 'Injection'],
    ['inhaler', 'Inhaler'],
    ['cream', 'Cream'],
    ['ointment', 'Ointment'],
    ['gel', 'Gel'],
    ['powder', 'Powder'],
    ['spray', 'Spray'],
    ['solution', 'Solution'],
  ];
  for (const [needle, label] of forms) {
    if (combined.includes(needle)) return label;
  }
  return null;
}

function extractGenericName(comp1, comp2) {
  const parts = [comp1, comp2]
    .filter(Boolean)
    .map((c) => c.replace(/\([^)]*\)/g, '').trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  return parts.join(' + ').slice(0, 240);
}

/**
 * Maps a raw Indian Medicine Dataset CSV object onto validated public.medicine_catalog columns.
 * Returns null if the row lacks a valid medicine name.
 */
export function mapIndianMedicineRow(raw, sourceName = DEFAULT_SOURCE_NAME) {
  const medicineName = cleanCell(raw.medicine_name ?? raw.name, 240);
  if (!medicineName) return null;

  const short1 = cleanCell(raw.short_composition1 ?? raw.composition1, 240) || null;
  const short2 = cleanCell(raw.short_composition2 ?? raw.composition2, 240) || null;
  const saltCombined = [short1, short2].filter(Boolean).join(' + ').slice(0, 500) || null;
  const packSizeLabel = cleanCell(raw.pack_size_label, 120) || null;
  const manufacturerName = cleanCell(raw.manufacturer_name, 180) || null;

  const rawType = cleanCell(raw.medicine_type ?? raw.type, 40).toLowerCase();
  const medicineType = ALLOWED_MEDICINE_TYPES.has(rawType) ? rawType : 'allopathy';

  const rawPrice = raw['price(₹)'] ?? raw.price_inr ?? raw.price;
  const parsedPrice =
    rawPrice !== undefined && rawPrice !== null && String(rawPrice).trim() !== ''
      ? Number(rawPrice)
      : NaN;
  const priceInr =
    Number.isFinite(parsedPrice) && parsedPrice >= 0
      ? Number(parsedPrice.toFixed(2))
      : null;

  const isDiscontinued = parseBooleanFlag(raw.Is_discontinued ?? raw.is_discontinued);
  const rawExternalId = cleanCell(raw.external_source_id ?? raw.id, 120);
  const fallbackHash = crypto
    .createHash('sha256')
    .update(`${medicineName.toLowerCase()}|${(packSizeLabel ?? '').toLowerCase()}|${(manufacturerName ?? '').toLowerCase()}`)
    .digest('hex')
    .slice(0, 24);

  return {
    medicine_name: medicineName,
    generic_name: extractGenericName(short1, short2),
    salt_composition: saltCombined,
    short_composition1: short1,
    short_composition2: short2,
    strength: extractStrength(short1, short2, medicineName),
    dosage_form: extractDosageForm(packSizeLabel ?? '', medicineName),
    pack_size_label: packSizeLabel,
    manufacturer_name: manufacturerName,
    medicine_type: medicineType,
    price_inr: priceInr,
    is_discontinued: isDiscontinued,
    is_active: !isDiscontinued,
    source_name: cleanCell(sourceName, 80) || DEFAULT_SOURCE_NAME,
    external_source_id: rawExternalId || `hash_${fallbackHash}`,
  };
}

/**
 * Deduplicates mapped rows by (source_name, external_source_id) and normalized signature.
 */
export function deduplicateCatalogRows(rows) {
  const seenExternal = new Set();
  const seenSignature = new Set();
  const unique = [];

  for (const row of rows) {
    const extKey = `${row.source_name}:${row.external_source_id}`;
    const sigKey = `${row.medicine_name.toLowerCase()}|${(row.pack_size_label ?? '').toLowerCase()}|${(row.manufacturer_name ?? '').toLowerCase()}`;
    if (seenExternal.has(extKey) || seenSignature.has(sigKey)) {
      continue;
    }
    seenExternal.add(extKey);
    seenSignature.add(sigKey);
    unique.push(row);
  }
  return unique;
}

export function parseCsvDataset(csvContent, options = {}) {
  const {
    limit = 25000,
    includeDiscontinued = false,
    sourceName = DEFAULT_SOURCE_NAME,
  } = options;

  const lines = csvContent.split(/\r?\n/);
  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const mapped = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line || !line.trim()) continue;

    const values = parseCsvLine(line);
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = values[c] ?? '';
    }

    const row = mapIndianMedicineRow(obj, sourceName);
    if (!row) continue;
    if (!includeDiscontinued && row.is_discontinued) continue;

    mapped.push(row);
    if (mapped.length >= limit * 2) break;
  }

  return deduplicateCatalogRows(mapped).slice(0, limit);
}

function parseCliArgs(argv) {
  const args = { file: '', limit: 25000, batchSize: 500, dryRun: false, includeDiscontinued: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--file' && argv[i + 1]) args.file = argv[++i];
    else if (a === '--limit' && argv[i + 1]) args.limit = Math.max(1, Number(argv[++i]) || 25000);
    else if (a === '--batch-size' && argv[i + 1]) args.batchSize = Math.min(1000, Math.max(1, Number(argv[++i]) || 500));
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--include-discontinued') args.includeDiscontinued = true;
  }
  return args;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (!opts.file) {
    console.error('Usage: node scripts/importMedicineCatalog.mjs --file <path-to-csv> [--limit 25000] [--dry-run]');
    process.exit(1);
  }

  const csvContent = fs.readFileSync(opts.file, 'utf8');
  const rows = parseCsvDataset(csvContent, {
    limit: opts.limit,
    includeDiscontinued: opts.includeDiscontinued,
  });

  console.log(`Parsed and deduplicated ${rows.length} validated catalog rows (dryRun=${opts.dryRun}).`);
  if (opts.dryRun) {
    console.log('Sample mapped row:', rows[0] ?? null);
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
    process.exit(1);
  }

  const client = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let imported = 0;
  for (let i = 0; i < rows.length; i += opts.batchSize) {
    const batch = rows.slice(i, i + opts.batchSize);
    const { error } = await client
      .from('medicine_catalog')
      .upsert(batch, { onConflict: 'source_name,external_source_id' });

    if (error) {
      throw new Error(`Batch upsert failed at offset ${i}: ${error.message}`);
    }
    imported += batch.length;
    console.log(`Upserted ${imported}/${rows.length} rows...`);
  }

  console.log(`Import complete: ${imported} rows upserted with source "${DEFAULT_SOURCE_NAME}".`);
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
