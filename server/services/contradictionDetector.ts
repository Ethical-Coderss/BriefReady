import { createHash } from 'node:crypto';
import type { Contradiction, QATurn } from '../schemas/project.schema';
import { locateQuotation } from './evidence';
import { sentences } from '../utils/text';

interface Hit {
  quotation: string;
}

const MONEY = /(?:around|about|approximately|approx\.?|under|up to|roughly|near)?\s*[$£€₹]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|thousand))?/gi;
const DURATION = /\b(\d+\s*(?:day|days|week|weeks|month|months|year|years))\b/i;
const DELIVERY = /\b(launch|deadline|go[- ]live|due date|delivery date|ship by|ready by|timeline)\b/i;

function stableId(category: string, first: string, second: string): string {
  const hash = createHash('sha1').update(`${category}|${first}|${second}`).digest('hex').slice(0, 8);
  return `conflict-${category.toLowerCase().replace(/[^a-z]+/g, '-')}-${hash}`;
}

function phrase(source: string, pattern: RegExp): Hit | null {
  const match = pattern.exec(source);
  pattern.lastIndex = 0;
  if (!match || match.index === undefined) return null;
  const quotation = match[0];
  const located = locateQuotation(source, quotation);
  if (!located) return null;
  return { quotation: located.quotation };
}

function makeContradiction(
  category: string,
  certainty: Contradiction['certainty'],
  severity: Contradiction['severity'],
  description: string,
  first: string,
  second: string,
  explanation: string,
  question: string
): Contradiction {
  return {
    id: stableId(category, first, second),
    category,
    certainty,
    severity,
    description,
    firstQuotation: first,
    secondQuotation: second,
    explanation,
    question,
    resolution: 'unresolved'
  };
}

function normalAmount(value: string): string {
  return value.toLowerCase().replace(/around|about|approximately|approx\.?|under|up to|roughly|near/g, '').replace(/[\s,]/g, '');
}

function moneyAmounts(sentence: string): string[] {
  return [...sentence.matchAll(new RegExp(MONEY.source, 'gi'))].map((match) => match[0].trim());
}

function isBudgetRange(sentence: string, amounts: string[]): boolean {
  if (amounts.length < 2) return false;
  return /\bbetween\b|\bfrom\b[^.]{0,48}\bto\b|\b(up to|at most|no more than|maximum)\b/i.test(sentence);
}

function isBudgetAlternative(sentence: string, amounts: string[]): boolean {
  return amounts.length >= 2 && /\bor\b/i.test(sentence) && !/\bbetween\b/i.test(sentence);
}

function revisedAmount(sentence: string, amounts: string[]): string | null {
  if (amounts.length < 2) return null;
  if (!/\b(revised|updated|instead)\b|\binitially\b[^.]{0,80}\bbut\b/i.test(sentence)) return null;
  const marker = sentence.search(/\b(revised|updated|instead)\b|\bbut\b/i);
  const later = moneyAmounts(marker >= 0 ? sentence.slice(marker) : sentence);
  return later.at(-1) ?? amounts.at(-1) ?? null;
}

function rangePhrase(sentence: string, amounts: string[]): string | null {
  if (!isBudgetRange(sentence, amounts)) return null;
  const start = sentence.indexOf(amounts[0]);
  const last = amounts[amounts.length - 1];
  const end = sentence.indexOf(last);
  if (start < 0 || end < 0) return null;
  return sentence.slice(start, end + last.length);
}

/** One statement per sentence: a range, a revision, alternatives, or each firm figure. */
export function budgetStatements(sentence: string): string[] {
  const amounts = moneyAmounts(sentence);
  if (amounts.length === 0 || isBudgetAlternative(sentence, amounts)) return [];
  const range = rangePhrase(sentence, amounts);
  if (range) return [range];
  const revised = revisedAmount(sentence, amounts);
  if (revised) return [revised];
  return amounts;
}

export function answerSettlesConflict(answer: string): boolean {
  const text = answer.trim();
  if (text.length < 8) return false;
  return !/\b(might|maybe|perhaps|possibly|not sure|unsure|undecided|don't know|do not know|no idea|tbd|to be decided)\b/i.test(text);
}

function budgetHits(text: string): Hit[] {
  const hits: Hit[] = [];
  const seen = new Set<string>();
  for (const sentence of sentences(text)) {
    if (!/\bbudget\b/i.test(sentence) || /\b(might|maybe|not sure|not decided|undecided)\b/i.test(sentence)) continue;
    for (const value of budgetStatements(sentence)) {
      const key = normalAmount(value);
      if (seen.has(key)) continue;
      seen.add(key);
      const located = locateQuotation(text, value);
      if (located) hits.push({ quotation: located.quotation });
    }
  }
  return hits;
}

const CALENDAR = /\b(?:by|before|on|until)\s+\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\.|,)?(?:\s+\d{4})?\b|\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\.|,)?(?:\s+\d{4})?\b|\b\d{4}-\d{2}-\d{2}\b/i;
const MILESTONE = /\b(beta|phase\s+\d|milestone|preview|soft launch)\b/i;

function deadlineHits(text: string): Hit[] {
  const hits: Hit[] = [];
  const seen = new Set<string>();
  for (const sentence of sentences(text)) {
    if (!DELIVERY.test(sentence) || /\b(might|maybe|not sure|not decided)\b/i.test(sentence)) continue;
    if (MILESTONE.test(sentence)) continue;
    const duration = sentence.match(DURATION);
    const date = sentence.match(CALENDAR);
    const value = duration?.[1] || date?.[0]?.trim();
    if (!value) continue;
    const key = value.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) continue;
    seen.add(key);
    const located = locateQuotation(text, value);
    if (located) hits.push({ quotation: located.quotation });
  }
  return hits;
}

function pair(
  text: string,
  left: RegExp,
  right: RegExp
): { first: string; second: string } | null {
  const first = phrase(text, left);
  const second = phrase(text, right);
  if (!first || !second) return null;
  if (first.quotation.toLowerCase() === second.quotation.toLowerCase()) return null;
  return { first: first.quotation, second: second.quotation };
}

/**
 * Finds definite conflicts and softer tensions.
 * Compatible statements, such as mobile and desktop, are not flagged.
 * Nothing here picks a winner.
 */
export function detectContradictions(request: string, answers: QATurn[] = []): Contradiction[] {
  const text = [request, ...answers.map((turn) => turn.answer)].filter(Boolean).join('\n');
  const found: Contradiction[] = [];

  const offlineOnline = pair(
    text,
    /\b(?:work |run |operate )?(?:entirely|fully|completely) offline\b|\bentirely offline\b|\bno internet at all\b/i,
    /\bevery action must require\b[^.]{0,40}\b(?:live internet|internet connection|online)\b|\bmust require a live internet connection\b|\balways be online\b/i
  );
  if (offlineOnline) {
    found.push(makeContradiction(
      'Constraints',
      'definite',
      'high',
      'Offline use conflicts with mandatory live connectivity.',
      offlineOnline.first,
      offlineOnline.second,
      'One statement says the product works offline, and another says actions need a live internet connection. Both cannot be true for the same actions.',
      'Which behaviour is actually required: offline use, a live internet connection, or each one in a different situation?'
    ));
  }

  const budgets = budgetHits(text);
  if (budgets.length >= 2) {
    found.push(makeContradiction(
      'Budget',
      'definite',
      'high',
      'Two different budgets were stated.',
      budgets[0].quotation,
      budgets[1].quotation,
      'The request names more than one budget figure. Neither figure is a settled decision until the client chooses.',
      'Which budget should the first version stay within?'
    ));
  }

  const deadlines = deadlineHits(text);
  if (deadlines.length >= 2) {
    found.push(makeContradiction(
      'Deadline',
      'definite',
      'high',
      'Two different delivery dates were stated.',
      deadlines[0].quotation,
      deadlines[1].quotation,
      'The request names more than one delivery date. Planning cannot treat either date as agreed.',
      'Which delivery date is the real target, and is it fixed?'
    ));
  }

  const platforms = pair(text, /\b(?:ios|iphone) only\b/i, /\bandroid only\b/i);
  if (platforms) {
    found.push(makeContradiction(
      'Platform',
      'definite',
      'high',
      'The request names two exclusive phone platforms.',
      platforms.first,
      platforms.second,
      'iOS only and Android only cannot both describe the same first release.',
      'Should the first version run on iPhone, Android, or both?'
    ));
  }

  const content = pair(
    text,
    /\b(?:i|we) will (?:provide|write) all (?:the )?(?:content|copy)\b/i,
    /\b(?:you|the team|the agency) (?:must|should|need to) (?:write|create) all (?:the )?(?:content|copy)\b/i
  );
  if (content) {
    found.push(makeContradiction(
      'Responsibilities',
      'definite',
      'high',
      'Content ownership is assigned to both sides.',
      content.first,
      content.second,
      'The client both promises to supply all content and asks the team to write all of it.',
      'Who will provide the text and images, and who approves them?'
    ));
  }

  const payments = pair(
    text,
    /\b(?:do not|don't|dont) need (?:online )?payments?\b/i,
    /\b(?:must|need to) (?:accept|take|include) (?:online )?payments?\b/i
  );
  if (payments) {
    found.push(makeContradiction(
      'Features',
      'definite',
      'high',
      'Payments are both declined and required.',
      payments.first,
      payments.second,
      'One statement drops online payments and another requires them.',
      'Do you need online payments in the first version, or not?'
    ));
  }

  const design = pair(
    text,
    /\b(?:only our existing brand|follow our brand guidelines exactly)\b/i,
    /\b(?:completely new visual identity|invent a new brand)\b/i
  );
  if (design) {
    found.push(makeContradiction(
      'Design',
      'definite',
      'medium',
      'The visual direction both follows an existing brand and replaces it.',
      design.first,
      design.second,
      'An existing brand and a new identity are different design jobs.',
      'Should the work follow the current brand, or create a new visual identity?'
    ));
  }

  const fast = phrase(text, /\b(quickly|as soon as possible|asap)\b/i);
  const longWait = deadlines.find((item) => /\b(?:month|months|year|years)\b/i.test(item.quotation));
  if (fast && longWait && !found.some((item) => item.category === 'Deadline' && item.certainty === 'definite' && item.firstQuotation === fast.quotation)) {
    found.push(makeContradiction(
      'Deadline',
      'potential',
      'medium',
      'A vague rush sits next to a long delivery date.',
      fast.quotation,
      longWait.quotation,
      'A word like “quickly” and a date many months away may be compatible, or they may describe different expectations. This is a tension, not proof they conflict.',
      'Does “quickly” mean the same thing as the longer date, or is one of them the real target?'
    ));
  }

  return found.map((item) => ({
    ...item,
    resolution: answers.some((turn) => turn.question.trim().toLowerCase() === item.question.trim().toLowerCase() && answerSettlesConflict(turn.answer)) ? 'resolved' : 'unresolved'
  }));
}
