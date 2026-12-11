export function withProcessingNotice<T extends object>(value: T, notice?: string): T {
  if (notice) {
    Object.defineProperty(value, 'processingNotice', { value: notice, enumerable: false });
  }
  return value;
}

export function readProcessingNotice(value: object): string | undefined {
  const notice = (value as { processingNotice?: unknown }).processingNotice;
  return typeof notice === 'string' && notice.trim() ? notice.trim() : undefined;
}

export const KNOWLEDGE_FALLBACK_NOTICE =
  'The live model response could not be used. These results came from the built-in project library instead.';
