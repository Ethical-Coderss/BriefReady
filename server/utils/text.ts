/** Shared, deterministic text helpers for mock extraction and question filtering. */

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Whole-word keyword match. "ai" matches AI, not the letters inside "email". */
export function mentionsKeyword(text: string, keyword: string): boolean {
  const regex = new RegExp(keywordRegex(keyword).source, 'gi');
  for (const match of text.matchAll(regex)) {
    if (match.index === undefined) continue;
    if (keyword.trim().toLowerCase() === 'order') {
      const before = text.slice(Math.max(0, match.index - 3), match.index);
      if (/in\s+$/i.test(before)) continue;
    }
    return true;
  }
  return false;
}

export function keywordRegex(keyword: string): RegExp {
  const parts = keyword.trim().split(/\s+/).map(escapeRegExp);
  const last = parts.pop() ?? '';
  const plural = /s$/i.test(last) ? last : `${last}(?:s|es)?`;
  return new RegExp(`\\b${[...parts, plural].join('\\s+')}\\b`, 'i');
}

export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export function isNegated(sentence: string, keyword: string): boolean {
  const match = keywordRegex(keyword).exec(sentence);
  if (!match || match.index === undefined) return false;
  const window = sentence.slice(Math.max(0, match.index - 48), match.index);
  return /\b(no|not|don't|dont|do not|without|never|won't|wont|cannot|can't)\b/i.test(window);
}

export function isHedged(sentence: string): boolean {
  return /\b(might|maybe|perhaps|possibly|not sure|unsure|undecided|tbd|to be decided|to be confirmed)\b/i.test(sentence);
}

/** Short verbatim window around the keyword, not the whole sentence. */
export function clauseContaining(sentence: string, keyword: string): string {
  const parts = sentence
    .split(/\s*,\s*|\s+\band\b\s+|\s+\bbut\b\s+/i)
    .map((part) => part.trim())
    .filter(Boolean);
  const hit = parts.find((part) => keywordRegex(keyword).test(part));
  const source = hit && sentence.includes(hit) ? hit : sentence;
  const window = new RegExp(`(?:\\S+\\s+){0,3}(?:${keywordRegex(keyword).source})(?:\\s+\\S+){0,3}`, 'i');
  const match = source.match(window);
  const phrase = match?.[0] && source.includes(match[0]) ? match[0] : source;
  return phrase.replace(/[.]+$/, '').trim();
}

export function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1)).trim()}…`;
}
