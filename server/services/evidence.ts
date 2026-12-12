import type { QATurn, Requirement, RequirementExtraction } from '../schemas/project.schema';

export interface LocatedQuote {
  quotation: string;
  start: number;
  end: number;
}

const ALLOWED_EXTRA = new Set(['required', 'client', 'project', 'need', 'needs', 'needed', 'request', 'requested']);
const VAGUE_ONLY = new Set(['modern', 'clean', 'sleek', 'beautiful', 'elegant', 'simple', 'nice', 'minimal', 'quickly', 'soon', 'asap', 'urgent', 'shortly', 'cheap', 'affordable']);
export const VAGUE_DESIGN_WORD = /\b(modern|clean|sleek|beautiful|elegant|simple|nice|minimal|professional|user-friendly|user friendly|easy to use)\b/i;
export const VAGUE_TIME_WORD = /\b(quickly|soon|asap|as soon as possible|urgent|shortly)\b/i;
export const VAGUE_QUALITY_WORD = /\b(scalable|high performance|secure|affordable)\b/i;

export function evidenceText(evidence: Requirement['evidence'] | string | null | undefined): string {
  if (!evidence) return '';
  if (typeof evidence === 'string') return evidence;
  return evidence.quotation ?? '';
}

export type SourceHighlight =
  | { kind: 'request'; before: string; match: string; after: string; start: number; end: number }
  | { kind: 'answer'; match: string };

/**
 * Locate a validated quotation for the workspace.
 * Offsets win when they slice the exact quote. A supplied offset that does not match is rejected.
 * Answer evidence is not painted onto the original request.
 */
export function highlightSource(
  text: string,
  evidence?: { sourceType?: 'request' | 'answer'; quotation?: string; start?: number | null; end?: number | null } | string | null
): SourceHighlight | null {
  if (!evidence || typeof evidence === 'string') return null;
  const quote = evidence.quotation || '';
  if (!quote) return null;
  if (evidence.sourceType === 'answer') return { kind: 'answer', match: quote };
  const start = evidence.start ?? -1;
  const end = evidence.end ?? -1;
  const offsetsMatch = start >= 0 && end > start && end <= text.length && text.slice(start, end) === quote;
  if (!offsetsMatch && start >= 0) return null;
  const found = offsetsMatch ? start : text.indexOf(quote);
  if (found < 0) return null;
  const matchEnd = found + quote.length;
  return {
    kind: 'request',
    before: text.slice(0, found),
    match: quote,
    after: text.slice(matchEnd),
    start: found,
    end: matchEnd
  };
}

/** Find a verbatim quotation and the offsets of that exact slice. */
export function locateQuotation(source: string, quotation: string): LocatedQuote | null {
  const needle = quotation.trim();
  if (!needle || !source) return null;
  const exact = source.indexOf(needle);
  if (exact >= 0) {
    return { quotation: source.slice(exact, exact + needle.length), start: exact, end: exact + needle.length };
  }
  const folded = source.toLowerCase().indexOf(needle.toLowerCase());
  if (folded < 0) return null;
  const end = folded + needle.length;
  return { quotation: source.slice(folded, end), start: folded, end };
}

function significantTokens(value: string): string[] {
  return value.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
}

/** A confirmed value may not add concrete details that the quotation does not contain. */
export function valueAddsUnsupportedDetail(value: string | null, quotation: string): boolean {
  if (!value?.trim()) return false;
  const quote = quotation.toLowerCase();
  return significantTokens(value).some((token) => !ALLOWED_EXTRA.has(token) && !quote.includes(token));
}

export function isVagueOnly(quotation: string): boolean {
  return VAGUE_ONLY.has(quotation.trim().toLowerCase());
}

function looseIncludes(source: string, quotation: string): boolean {
  return locateQuotation(source, quotation) !== null;
}

/**
 * Confirmed and unclear findings keep a quotation only when it sits verbatim
 * in the original request or in the current answer. Missing findings never keep one.
 * A quote from a replaced answer is rejected.
 */
export function finalizeEvidence(
  extraction: RequirementExtraction,
  request: string,
  answers: QATurn[] = []
): RequirementExtraction {
  const check = (item: Requirement): Requirement => {
    if (item.status === 'missing') {
      return item.evidence ? { ...item, evidence: null } : item;
    }
    const quotation = evidenceText(item.evidence);
    if (!quotation) {
      if (item.status === 'confirmed') {
        return { ...item, status: 'unclear', value: null, evidence: null, note: item.note || 'No quotation supports this finding.' };
      }
      return item;
    }

    const answerId = item.key.startsWith('from_answer_') ? item.key.slice('from_answer_'.length) : item.evidence?.sourceId ?? null;
    const currentAnswer = answerId ? answers.find((turn) => turn.questionId === answerId) : undefined;
    let source = request;
    let sourceType: 'request' | 'answer' = 'request';
    let sourceId: string | null = null;

    if (currentAnswer) {
      if (!looseIncludes(currentAnswer.answer, quotation)) {
        return { ...item, status: 'unclear', value: null, evidence: null, note: 'Evidence came from an answer that is no longer current.' };
      }
      source = currentAnswer.answer;
      sourceType = 'answer';
      sourceId = currentAnswer.questionId;
    } else if (looseIncludes(request, quotation)) {
      source = request;
    } else {
      const turn = answers.find((entry) => looseIncludes(entry.answer, quotation));
      if (!turn) {
        return { ...item, status: item.status === 'confirmed' ? 'unclear' : item.status, value: item.status === 'confirmed' ? null : item.value, evidence: null, note: 'The quotation is not in the request or a current answer.' };
      }
      source = turn.answer;
      sourceType = 'answer';
      sourceId = turn.questionId;
    }

    const located = locateQuotation(source, quotation);
    if (!located || source.slice(located.start, located.end) !== located.quotation) {
      return { ...item, status: 'unclear', value: null, evidence: null, note: 'The quotation offsets do not match the source.' };
    }

    let status = item.status;
    let value = item.value;
    let note = item.note;
    if (status === 'confirmed' && (isVagueOnly(located.quotation) || valueAddsUnsupportedDetail(value, located.quotation))) {
      status = 'unclear';
      value = null;
      note = isVagueOnly(located.quotation)
        ? 'This wording is too vague to confirm a detail.'
        : 'The quotation does not support the extra detail, so this stays unclear.';
    }

    return {
      ...item,
      status,
      value,
      note,
      evidence: {
        sourceType,
        quotation: located.quotation,
        sourceId,
        start: located.start,
        end: located.end
      }
    };
  };

  return {
    ...extraction,
    objective: check(extraction.objective),
    targetAudience: check(extraction.targetAudience),
    deliverables: check(extraction.deliverables),
    designExpectations: check(extraction.designExpectations),
    technicalPreferences: check(extraction.technicalPreferences),
    budget: check(extraction.budget),
    timeline: check(extraction.timeline),
    constraints: check(extraction.constraints),
    features: extraction.features.map(check)
  };
}
