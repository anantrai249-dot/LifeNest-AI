import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { finalizeAiQuota, reserveAiQuota } from '../_shared/aiQuota.ts';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import { callGeminiApi, stripMarkdownJsonFences } from '../_shared/gemini.ts';

const USDA_TIMEOUT_MS = 6_000;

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
  if (!apiKey || !queryTerm) {
    return { items: [], httpStatus: null as number | null };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), USDA_TIMEOUT_MS);
  try {
    const url = 'https://api.nal.usda.gov/fdc/v1/foods/search';
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Api-Key': apiKey,
      },
      body: JSON.stringify({
        query: queryTerm,
        pageSize: 3,
        dataType: ['Foundation', 'SR Legacy'],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.warn('USDA API returned non-OK status', { status: res.status });
      return { items: [], httpStatus: res.status };
    }
    const json = (await res.json()) as {
      foods?: Array<{
        description?: string;
        foodNutrients?: Array<{ nutrientName?: string; value?: number; unitName?: string }>;
      }>;
    };

    const items = (json.foods ?? []).slice(0, 3).map((food) => ({
      name: food.description ?? 'Food item',
      nutrients: (food.foodNutrients ?? []).slice(0, 4).map((n) => ({
        name: n.nutrientName ?? '',
        value: n.value ?? 0,
        unit: n.unitName ?? '',
      })),
    }));

    return { items, httpStatus: res.status };
  } catch {
    return { items: [], httpStatus: null as number | null };
  } finally {
    clearTimeout(timer);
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

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  if (!geminiKey) {
    return jsonResponse({ error: 'Gemini AI service is not configured.' }, 503);
  }

  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceRoleKey) {
    return jsonResponse({ error: 'AI quota reservation service is not configured.' }, 500);
  }

  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';

  const userClient = createClient(authResult.supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const adminClient = createClient(authResult.supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Atomically reserve 1 quota slot (and check persistent failure burst limit) BEFORE calling Gemini
  const reserved = await reserveAiQuota(adminClient, authResult.user.id);
  if ('errorResponse' in reserved) {
    return reserved.errorResponse;
  }

  let settled = false;
  try {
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

    const usdaResult = await fetchUsdaHighlights(
      dietaryPreference === 'Vegetarian' ? 'lentils' : 'oats',
      usdaKey
    );

    const systemInstruction = [
      'You are a careful nutrition planning assistant for LifeNest AI.',
      'STRICT RULES:',
      '1. Never diagnose medical conditions or prescribe therapeutic/clinical diets.',
      '2. Always prioritize doctor-prescribed restrictions and allergies above all user preferences.',
      '3. Keep suggestions practical, budget-aware, and easy to follow.',
      '4. Clearly state limitations and recommend professional doctor/dietitian review for medical dietary needs.',
      '5. Never fabricate nutritional values or claim USDA verification unless exact food data appears in usdaReference. When usdaReference is empty, provide qualitative meal suggestions only.',
      '6. Respond strictly in JSON with keys: title (string), summary (string), meals (array of { slot, suggestion, notes }), disclaimer (string).',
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
      usdaReference: usdaResult.items,
    };

    // 2. Call Gemini API cleanly
    const geminiResult = await callGeminiApi({
      apiKey: geminiKey,
      model: Deno.env.get('GEMINI_MODEL'),
      systemInstruction,
      userPrompt: JSON.stringify(sanitizedPrompt),
      responseMimeType: 'application/json',
    });

    if (!geminiResult.ok) {
      await finalizeAiQuota(adminClient, authResult.user.id, reserved.reservationId, false);
      settled = true;
      return geminiResult.errorResponse;
    }

    let generatedPlan: Record<string, unknown>;
    try {
      const cleanedJson = stripMarkdownJsonFences(geminiResult.text);
      const parsed = JSON.parse(cleanedJson) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Unexpected diet plan format');
      }
      generatedPlan = parsed as Record<string, unknown>;
    } catch {
      await finalizeAiQuota(adminClient, authResult.user.id, reserved.reservationId, false);
      settled = true;
      return jsonResponse({ error: 'Unable to parse AI diet response.' }, 502);
    }

    // 3. Idempotently commit 1 quota unit ONLY after upstream generation & JSON validation succeed
    const committed = await finalizeAiQuota(
      adminClient,
      authResult.user.id,
      reserved.reservationId,
      true
    );
    settled = true;
    if ('errorResponse' in committed) {
      return committed.errorResponse;
    }

    const memberId =
      typeof body.memberId === 'string' && body.memberId.length > 0 ? body.memberId : null;

    const usdaVerified = usdaResult.items.length > 0;
    const nutritionSummary = {
      mode,
      geminiGenerated: true,
      usdaSourceUsed: usdaVerified,
      usdaHttpStatus: usdaResult.httpStatus,
      nutritionSourceLabel: usdaVerified
        ? 'Gemini AI Meal Suggestions + USDA FoodData Central Reference'
        : 'Gemini AI Meal Suggestions (USDA Nutrition Reference Unavailable)',
      usdaItems: usdaResult.items,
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

    return jsonResponse({ plan: savedPlan, quota: committed.quota }, 200);
  } finally {
    if (!settled) {
      await finalizeAiQuota(adminClient, authResult.user.id, reserved.reservationId, false).catch(
        () => {}
      );
    }
  }
});
