import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';

const ALLOWED_TYPES = new Set([
  'prescription',
  'medical_report',
  'vaccination_card',
  'medical_bill',
  'insurance',
  'personal',
  'other',
]);

function cleanString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  let result = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    const isAllowedControl = code === 9 || code === 10 || code === 13;
    const isControl = (code >= 0 && code <= 31) || code === 127;
    if (!isControl || isAllowedControl) {
      result += value[i];
    }
  }
  return result.trim().slice(0, maxLength);
}

Deno.serve(async (req: Request): Promise<Response> => {
  const preflight = handleCorsPreflight(req);
  if (preflight) {
    return preflight;
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const authResult = await requireAuthenticatedUser(req);
  if (authResult instanceof Response) {
    return authResult;
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
  }

  const title = cleanString(payload.title, 200);
  if (!title) {
    return jsonResponse({ error: 'Document title is required.' }, 400);
  }

  const rawType = cleanString(payload.documentType, 40);
  const documentType = ALLOWED_TYPES.has(rawType) ? rawType : 'other';

  const normalized = {
    userId: authResult.user.id,
    title,
    documentType,
    doctorName: cleanString(payload.doctorName, 120),
    medicinesText: cleanString(payload.medicinesText, 1000),
    dosageInstructions: cleanString(payload.dosageInstructions, 1000),
    checkupInstructions: cleanString(payload.checkupInstructions, 1000),
    // Never treat extracted medical information as automatically verified
    verificationStatus: 'pending_review',
  };

  return jsonResponse({ normalized }, 200);
});
