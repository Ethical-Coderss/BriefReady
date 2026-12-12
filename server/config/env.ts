import dotenv from 'dotenv';

dotenv.config();

/** Current Flash-Lite model. gemini-2.5-flash was deprecated on 2026-12-01. */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

function readMockMode(): boolean {
  const flag = process.env.MOCK_MODE?.trim().toLowerCase();
  const hasKey = (process.env.GEMINI_API_KEY ?? '').trim().length > 0;
  if (flag === undefined || flag === '') return !hasKey;
  if (flag === 'true' || flag === '1' || flag === 'yes') return true;
  if (flag === 'false' || flag === '0' || flag === 'no') return false;
  throw new Error('MOCK_MODE must be true or false.');
}

function readInt(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  if (!/^\d+$/.test(raw.trim())) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  const value = Number(raw.trim());
  if (value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function readModel(): string {
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) {
    throw new Error('GEMINI_MODEL must contain only letters, numbers, dots, underscores and hyphens.');
  }
  return model;
}

function readBaseUrl(): string {
  const raw = (process.env.GEMINI_API_BASE_URL?.trim() || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('GEMINI_API_BASE_URL must be a valid URL.');
  }
  const isLoopback = url.hostname === 'localhost'
    || url.hostname === '127.0.0.1'
    || url.hostname === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopback)) {
    throw new Error('GEMINI_API_BASE_URL must use HTTPS, except for a loopback test server.');
  }
  if (url.username || url.password) {
    throw new Error('GEMINI_API_BASE_URL must not include credentials.');
  }
  return raw;
}

export const env = {
  get apiKey(): string {
    return (process.env.GEMINI_API_KEY ?? '').trim();
  },
  get mockMode(): boolean {
    return readMockMode();
  },
  get model(): string {
    return readModel();
  },
  get baseUrl(): string {
    return readBaseUrl();
  },
  get port(): number {
    return readInt('PORT', 3000, 1, 65535);
  },
  get timeoutMs(): number {
    return readInt('GEMINI_TIMEOUT_MS', 30_000, 1_000, 120_000);
  },
  get maxRetries(): number {
    return readInt('GEMINI_MAX_RETRIES', 2, 0, 5);
  }
};

export function assertLiveConfig(): void {
  void env.mockMode;
  void env.port;
  void env.timeoutMs;
  void env.maxRetries;
  void env.model;
  void env.baseUrl;
  if (!env.mockMode && !env.apiKey) {
    throw new Error('MOCK_MODE=false requires GEMINI_API_KEY. Set a key or enable mock mode.');
  }
}
