import { z } from 'zod';
import { env } from '../config/env';
import { GeminiRequestError, QuotaExceededError } from '../utils/errorHandler';

interface GeminiPart {
  text?: string;
  thought?: boolean;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: GeminiPart[] };
    finishReason?: string;
  }>;
  error?: { message?: string };
}

export interface GenerationConfig {
  responseMimeType: 'application/json';
  maxOutputTokens: number;
  temperature?: number;
  thinkingConfig?: { thinkingLevel: 'MINIMAL'; includeThoughts: false };
}

/** Gemini 3+ ignores sampling params and expects thinkingLevel instead of thinkingBudget. */
export function isGemini3OrLater(model: string): boolean {
  return /^gemini-([3-9]|\d{2,})/i.test(model.trim());
}

export function buildGenerationConfig(model: string): GenerationConfig {
  const config: GenerationConfig = {
    responseMimeType: 'application/json',
    maxOutputTokens: 8192
  };
  if (isGemini3OrLater(model)) {
    config.thinkingConfig = { thinkingLevel: 'MINIMAL', includeThoughts: false };
  } else {
    config.temperature = 0.2;
  }
  return config;
}

/** Visible answer only. Thought parts are reasoning, not the JSON object. */
export function candidateText(data: GeminiResponse): string {
  return (data.candidates?.[0]?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('')
    .trim();
}

function stripCodeFences(text: string): string {
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : text;
}

/** Turn a model JSON value into a typed object, or a 502 if the shape is wrong. */
export function parseModelOutput<T>(schema: z.ZodType<T>, raw: unknown, label: string): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || label}: ${issue.message}`)
      .join('; ');
    throw new GeminiRequestError(`Gemini returned JSON that does not match the ${label} schema — ${details}`);
  }
  return result.data;
}

/**
 * Ask Gemini for a JSON object. Structured output is requested via
 * responseMimeType; the caller validates the result with Zod.
 */
export async function generateJSON<T>(system: string, user: string): Promise<T> {
  if (env.mockMode) {
    throw new GeminiRequestError('generateJSON called while mock mode is enabled');
  }

  const url = `${env.baseUrl}/models/${encodeURIComponent(env.model)}:generateContent`;
  const payload = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: buildGenerationConfig(env.model)
  };

  let lastProblem = 'unknown error';

  for (let attempt = 0; attempt <= env.maxRetries; attempt++) {
    let response: { ok: boolean; status: number; text(): Promise<string> };

    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.apiKey
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(env.timeoutMs)
      });
    } catch (error) {
      lastProblem = error instanceof Error ? error.message : 'network error';
      if (attempt < env.maxRetries) continue;
      throw new GeminiRequestError(`Could not reach Gemini: ${lastProblem}`);
    }

    const raw = await response.text();
    let data: GeminiResponse = {};
    try {
      data = JSON.parse(raw) as GeminiResponse;
    } catch {
      lastProblem = `non-JSON response (HTTP ${response.status})`;
      if (attempt < env.maxRetries && response.status >= 500) continue;
      throw new GeminiRequestError(`Gemini returned invalid response: ${raw.slice(0, 200)}`, response.status);
    }

    if (!response.ok) {
      const message = data.error?.message ?? `HTTP ${response.status}`;
      if (response.status === 429 || /quota|rate.limit|resource.exhausted/i.test(message)) {
        throw new QuotaExceededError(`Gemini free-tier limit reached: ${message}`);
      }
      if (response.status >= 500) {
        lastProblem = message;
        if (attempt < env.maxRetries) continue;
        throw new GeminiRequestError(`Gemini server error: ${message}`, response.status);
      }
      throw new GeminiRequestError(`Gemini API error (${response.status}): ${message}`, response.status);
    }

    const text = candidateText(data);
    if (!text) {
      lastProblem = 'empty model response';
      if (attempt < env.maxRetries) continue;
      throw new GeminiRequestError('Gemini returned an empty response');
    }

    try {
      return JSON.parse(stripCodeFences(text)) as T;
    } catch {
      lastProblem = 'model did not return valid JSON';
      if (attempt < env.maxRetries) continue;
      throw new GeminiRequestError('Gemini did not return valid JSON after retries');
    }
  }

  throw new GeminiRequestError(`Gemini request failed: ${lastProblem}`);
}
