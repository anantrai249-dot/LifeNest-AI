import { jsonResponse } from './cors.ts';

// Recommended active free-tier model after gemini-2.5-flash deprecation
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_TIMEOUT_MS = 15_000;

export function resolveGeminiModel(configuredModel?: string): string {
  const trimmed = configuredModel?.trim() ?? '';
  if (/^[a-zA-Z0-9._-]{3,64}$/.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_GEMINI_MODEL;
}

export function buildGeminiEndpoint(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

export function stripMarkdownJsonFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export interface GeminiCallOptions {
  apiKey: string;
  model?: string;
  systemInstruction: string;
  userPrompt: string;
  responseMimeType?: 'application/json' | 'text/plain';
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export type GeminiCallResult =
  | { ok: true; text: string; model: string }
  | { ok: false; errorResponse: Response; upstreamStatus: number };

/**
 * Calls the Gemini Developer API securely via the x-goog-api-key header, enforces
 * an AbortController timeout, and translates upstream failures into safe client responses
 * without ever exposing API keys or sensitive prompts.
 */
export async function callGeminiApi(options: GeminiCallOptions): Promise<GeminiCallResult> {
  const model = resolveGeminiModel(options.model);
  const endpoint = buildGeminiEndpoint(model);
  const timeoutMs = options.timeoutMs ?? GEMINI_TIMEOUT_MS;
  const fetchFn = options.fetchImpl ?? fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const generationConfig: Record<string, unknown> = {};
  if (options.responseMimeType) {
    generationConfig.responseMimeType = options.responseMimeType;
  }

  let geminiRes: Response;
  try {
    geminiRes = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': options.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: options.systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: options.userPrompt }] }],
        ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
      }),
      signal: controller.signal,
    });
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    console.error('Gemini fetch error', { model, isAbort });
    if (isAbort) {
      return {
        ok: false,
        upstreamStatus: 504,
        errorResponse: jsonResponse(
          { error: 'Gemini AI request timed out. Routine local queries still work normally.' },
          504
        ),
      };
    }
    return {
      ok: false,
      upstreamStatus: 502,
      errorResponse: jsonResponse(
        { error: 'Unable to reach Gemini AI service right now. Try again shortly.' },
        502
      ),
    };
  } finally {
    clearTimeout(timer);
  }

  if (!geminiRes.ok) {
    let upstreamCode = '';
    try {
      const errJson = (await geminiRes.json()) as { error?: { status?: string; code?: number } };
      upstreamCode = typeof errJson.error?.status === 'string' ? errJson.error.status : '';
    } catch {
      // Ignore non-JSON upstream error bodies
    }

    console.error('Gemini upstream HTTP error', {
      model,
      status: geminiRes.status,
      upstreamCode,
    });

    if (geminiRes.status === 401 || geminiRes.status === 403) {
      return {
        ok: false,
        upstreamStatus: geminiRes.status,
        errorResponse: jsonResponse(
          {
            error:
              'Gemini API authentication failed. Please check GEMINI_API_KEY configuration in Supabase Secrets.',
          },
          503
        ),
      };
    }

    if (geminiRes.status === 429) {
      return {
        ok: false,
        upstreamStatus: 429,
        errorResponse: jsonResponse(
          { error: 'Gemini free-tier rate limit reached. Please wait briefly and try again.' },
          429
        ),
      };
    }

    if (geminiRes.status === 404) {
      return {
        ok: false,
        upstreamStatus: 404,
        errorResponse: jsonResponse(
          { error: 'Configured Gemini model is unavailable. Check GEMINI_MODEL settings.' },
          502
        ),
      };
    }

    return {
      ok: false,
      upstreamStatus: geminiRes.status,
      errorResponse: jsonResponse(
        { error: 'Gemini AI service is temporarily unavailable.' },
        502
      ),
    };
  }

  try {
    const geminiJson = (await geminiRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
    if (!text) {
      return {
        ok: false,
        upstreamStatus: 502,
        errorResponse: jsonResponse(
          { error: 'Gemini AI returned an empty response. Please rephrase and try again.' },
          502
        ),
      };
    }
    return { ok: true, text, model };
  } catch {
    return {
      ok: false,
      upstreamStatus: 502,
      errorResponse: jsonResponse({ error: 'Unable to parse Gemini AI response.' }, 502),
    };
  }
}
