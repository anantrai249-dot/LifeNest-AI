import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

function cleanText(value: unknown, maxLength: number): string {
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

async function fetchUsdaHighlights(queryTerm: string, apiKey: string | undefined) {
  if (!apiKey || !queryTerm) return [];
  try {
    const url = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(queryTerm)}&pageSize=3`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const json = (await res.json()) as {
      foods?: Array<{
        description?: string;
        foodNutrients?: Array<{ nutrientName?: string; value?: number; unitName?: string }>;
      }>;
    };

    return (json.foods ?? []).slice(0, 3).map((food) => ({
      name: food.description ?? 'Food item',
      nutrients: (food.foodNutrients ?? []).slice(0, 4).map((n) => ({
        name: n.nutrientName ?? '',
        value: n.value ?? 0,
        unit: n.unitName ?? '',
      })),
    }));
  } catch {
    return [];
  }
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

  let body: {
    mode?: unknown;
    memberId?: unknown;
    userRequest?: unknown;
    dietaryPreference?: unknown;
    allergies?: unknown;
    dislikedFoods?: unknown;
    userGoal?: unknown;
    doctorRestrictions?: unknown;
    budget?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const mode = body.mode === 'doctor_based' ? 'doctor_based' : 'user_requirement';
  const userRequest = cleanText(body.userRequest, 1000);
  if (!userRequest) {
    return jsonResponse({ error: 'Please enter a dietary request.' }, 400);
  }

  const doctorRestrictions = cleanText(body.doctorRestrictions, 1000);
  if (mode === 'doctor_based' && !doctorRestrictions) {
    return jsonResponse(
      { error: 'Doctor-based mode requires verified doctor dietary restrictions.' },
      400
    );
  }

  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  const userClient = createClient(authResult.supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Enforce daily per-account and global AI quota
  const { data: quotaRows, error: quotaError } = await userClient.rpc(
    'check_and_consume_ai_quota',
    { p_daily_limit: 5, p_global_daily_limit: 250, p_increment: true }
  );

  if (quotaError || !Array.isArray(quotaRows) || quotaRows.length === 0) {
    return jsonResponse({ error: 'Unable to verify AI quota.' }, 500);
  }

  const quota = quotaRows[0];
  if (!quota.allowed) {
    return jsonResponse(
      {
        error: `Daily AI limit (${quota.account_limit}/day) reached. Try again tomorrow.`,
        quota,
      },
      429
    );
  }

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  if (!geminiKey) {
    return jsonResponse({ error: 'Gemini AI service is not configured.' }, 503);
  }

  const usdaKey = Deno.env.get('USDA_API_KEY');
  const dietaryPreference = cleanText(body.dietaryPreference, 120) || 'Balanced';
  const userGoal = cleanText(body.userGoal, 300);
  const budget = cleanText(body.budget, 120);
  const allergies = Array.isArray(body.allergies)
    ? body.allergies.map((a) => cleanText(a, 60)).filter(Boolean)
    : [];
  const dislikedFoods = Array.isArray(body.dislikedFoods)
    ? body.dislikedFoods.map((d) => cleanText(d, 60)).filter(Boolean)
    : [];

  const usdaHighlights = await fetchUsdaHighlights(
    dietaryPreference === 'Vegetarian' ? 'lentils oats spinach' : 'oats chicken salmon',
    usdaKey
  );

  const systemInstruction = [
    'You are a careful nutrition planning assistant for LifeNest AI.',
    'STRICT RULES:',
    '1. Never diagnose medical conditions or prescribe therapeutic/clinical diets.',
    '2. Always prioritize doctor-prescribed restrictions and allergies above all user preferences.',
    '3. Keep suggestions practical, budget-aware, and easy to follow.',
    '4. Clearly state limitations and recommend professional doctor/dietitian review for medical dietary needs.',
    '5. Respond strictly in JSON with keys: title (string), summary (string), meals (array of { slot, suggestion, notes }), disclaimer (string).',
  ].join('\n');

  // Never include personal identifiers (name, email, DOB) in the external AI prompt
  const sanitizedPrompt = {
    mode,
    dietaryPreference,
    allergies,
    dislikedFoods,
    userGoal,
    doctorRestrictions,
    budget,
    userRequest,
    usdaReference: usdaHighlights,
  };

  let generatedPlan: Record<string, unknown>;
  try {
    const geminiRes = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(geminiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: JSON.stringify(sanitizedPrompt) }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.4,
        },
      }),
    });

    if (!geminiRes.ok) {
      return jsonResponse({ error: 'AI diet generation service is temporarily unavailable.' }, 502);
    }

    const geminiJson = (await geminiRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    generatedPlan = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Unable to parse AI diet response.' }, 502);
  }

  const memberId =
    typeof body.memberId === 'string' && body.memberId.length > 0 ? body.memberId : null;

  const nutritionSummary = {
    mode,
    usdaSourceUsed: usdaHighlights.length > 0,
    usdaItems: usdaHighlights,
  };

  const { data: savedPlan, error: saveError } = await userClient
    .from('diet_plans')
    .insert({
      user_id: authResult.user.id,
      member_id: memberId,
      user_request: userRequest,
      meal_plan: generatedPlan,
      nutrition_summary: nutritionSummary,
      source_document_ids: [],
    })
    .select('*')
    .single();

  if (saveError || !savedPlan) {
    return jsonResponse({ error: 'Generated plan could not be saved.' }, 500);
  }

  return jsonResponse({ plan: savedPlan, quota }, 200);
});
