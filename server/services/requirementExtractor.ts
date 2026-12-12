import { generateJSON, parseModelOutput } from '../ai/gemini';
import { latestAnswers } from '../utils/answers';
import { env } from '../config/env';
import { getKnowledge } from '../knowledge';
import { systemPrompt } from '../prompts/systemPrompt';
import {
  requirementExtractionSchema,
  requirementSchema,
  type ProjectClassification,
  type QATurn,
  type Requirement,
  type RequirementConflict,
  type RequirementExtraction,
  type RequirementStatus
} from '../schemas/project.schema';
import { answerSettlesConflict, budgetStatements, detectContradictions } from './contradictionDetector';
import { evidenceText, finalizeEvidence, VAGUE_DESIGN_WORD, VAGUE_QUALITY_WORD, VAGUE_TIME_WORD } from './evidence';
import { clauseContaining, isHedged, isNegated, mentionsKeyword, sentences } from '../utils/text';

const WEAK_KEYWORDS = new Set([
  'app', 'card', 'data', 'form', 'item', 'list', 'manage', 'need', 'page', 'pay', 'product',
  'service', 'show', 'site', 'system', 'tool', 'user', 'view', 'want', 'web', 'platform'
]);

const FIELD_TOPIC: Record<string, RegExp> = {
  budget: /budget|[$£€₹]/i,
  timeline: /\b(launch|deadline|go[- ]live|due date|delivery date|ship by|ready by|handover|hand over|complete by|finish by|target date|timeline)\b/i,
  design_expectations: /design|brand|colour|color|modern|minimal|responsive|mobile-friendly|mobile friendly|layout/i,
  technical_preferences: /react|next\.?js|vue|angular|python|django|node|flutter|typescript|javascript|postgresql|postgres|mysql|mongodb|firebase|supabase|aws|azure|gcp|swift|kotlin|laravel/i,
  deliverables: /deliverable|source code|handover|hand over|documentation|exports?\s+as\s+\w+/i,
  constraints: /\bmust\b|\bcannot\b|\bcan't\b|\bmust not\b|\boffline\b|\bcompliance\b|\bgdpr\b|\bonly\b/i,
  target_audience: /customer|user|student|teacher|parent|manager|restaurant|rider|visitor|people|staff|employee|patient|admin/i
};

const AUDIENCE = /\b(customers?|users?|students?|teachers?|parents?|managers?|restaurants?|riders?|visitors?|patients?|employees?|staff|admins?|people)\b/gi;
const COMPOUND_AFTER = /^\s+(accounts?|authentication|auth|panels?|dashboards?|interfaces?|experience|flows?|names?|ids?)\b/i;
const MONEY = /(?:around|about|approximately|approx\.?|under|up to|roughly|near)?\s*[$£€₹]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|thousand|lakh|lakhs|crore|crores))?/i;
const DURATION = /\b(?:in|within|after|by)?\s*(\d+\s*(?:day|days|week|weeks|month|months|year|years))\b/i;
const TECH_SOURCE = 'React|Next\\.?js|Vue|Angular|Python|Django|Flask|Node(?:\\.js)?|Flutter|TypeScript|JavaScript|PostgreSQL|Postgres|MySQL|MongoDB|Firebase|Supabase|AWS|Azure|GCP|Swift|Kotlin|Laravel';

function techNames(text: string): string[] {
  return uniqueWords([...(text.match(new RegExp(`\\b(?:${TECH_SOURCE})\\b`, 'gi')) ?? [])]);
}
const DESIGN = /\b(modern|minimal(?:ist)?|clean|responsive|mobile-friendly|mobile friendly|accessible)\b[^.]{0,40}\b(design|look|style|interface)\b|\b(mobile-friendly|responsive)\s+design\b/i;

type Slot =
  | 'budget'
  | 'timeline'
  | 'target_audience'
  | 'design_expectations'
  | 'technical_preferences'
  | 'deliverables'
  | 'constraints';

function requirement(
  key: string,
  label: string,
  status: RequirementStatus,
  value: string | null = null,
  evidence: string | null = null,
  note = ''
): Requirement {
  if (status === 'confirmed' && (!evidence || !evidence.trim())) {
    throw new Error(`Confirmed requirement "${key}" has no evidence`);
  }
  return requirementSchema.parse({ key, label, status, value, evidence, note });
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 48);
}

function absent(key: string, label: string, note: string): Requirement {
  return requirement(key, label, 'missing', null, null, note);
}

function unclear(key: string, label: string, note: string, evidence: string | null = null): Requirement {
  return requirement(key, label, 'unclear', null, evidence, note);
}

function downgrade(item: Requirement, note: string): Requirement {
  return { ...item, status: 'unclear', value: null, evidence: null, note };
}

function valueConsistent(value: string | null, evidence: string): boolean {
  if (!value?.trim()) return false;
  const left = value.trim().toLowerCase();
  const right = evidence.trim().toLowerCase();
  if (right.includes(left) || left.includes(right)) return true;
  const tokens = left.split(/[^a-z0-9$£€₹]+/i).filter((token) => token.length > 3);
  if (tokens.length === 0) return right.includes(left);
  const matched = tokens.filter((token) => right.includes(token)).length;
  return matched / tokens.length >= 0.6;
}

function labelSupported(label: string, evidence: string): boolean {
  const tokens = label
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 3);
  if (tokens.length === 0) return true;
  const haystack = evidence.toLowerCase();
  return tokens.some((token) => haystack.includes(token) || haystack.includes(token.replace(/s$/, '')));
}

function slotFor(question: string): Slot | null {
  const text = question.toLowerCase();
  if (/\bbudget\b|\bhow much\b|\bcost range\b/.test(text)) return 'budget';
  if (/\btimeline\b|\bdeadline\b|\blaunch date\b|\bdelivery date\b|\bwhen do you\b|\bhow soon\b/.test(text)) return 'timeline';
  if (/\btarget audience\b|\bwho will use\b|\bwho is this for\b|\bwho are the users\b/.test(text)) return 'target_audience';
  if (/\bdesign\b|\bbrand\b|\bvisual\b|\blook and feel\b|\bcolour\b|\bcolor\b/.test(text)) return 'design_expectations';
  if (/\bframework\b|\bplatform\b|\btechnology\b|\btech stack\b|\bdatabase\b/.test(text)) return 'technical_preferences';
  if (/\bdeliverable\b|\bhandover\b|\bhand over\b/.test(text)) return 'deliverables';
  if (/\bconstraint\b|\brestriction\b|\bcompliance\b|\bmust not\b|\boffline\b|\blive internet\b|\binternet connection\b/.test(text)) return 'constraints';
  return null;
}

function questionRelates(question: string, key: string): boolean {
  const slot = slotFor(question);
  if (slot === key) return true;
  if (key.startsWith('feature_') || key.startsWith('from_answer_')) return true;
  return false;
}

function explicitFact(key: string, text: string): boolean {
  if (key === 'budget') return /\bbudget\b/i.test(text) && MONEY.test(text);
  if (key === 'timeline') return /\b(launch|deadline|go live|timeline)\b/i.test(text) && DURATION.test(text);
  if (key === 'design_expectations') return DESIGN.test(text);
  if (key === 'technical_preferences') return techNames(text).length > 0;
  if (key === 'deliverables') return FIELD_TOPIC.deliverables.test(text);
  if (key === 'constraints') return /\b(must|cannot|can't|must not|offline)\b/i.test(text);
  if (key === 'target_audience') return /\b(audience|customers|users|students|teachers|parents|managers)\b/i.test(text);
  return false;
}

function audienceWords(text: string): Array<{ word: string; index: number }> {
  const found: Array<{ word: string; index: number }> = [];
  for (const match of text.matchAll(AUDIENCE)) {
    const word = match[0];
    const index = match.index ?? 0;
    if (COMPOUND_AFTER.test(text.slice(index + word.length))) continue;
    found.push({ word, index });
  }
  return found;
}

function uniqueWords(words: string[]): string[] {
  const result: string[] = [];
  for (const word of words) {
    if (!result.some((existing) => existing.toLowerCase() === word.toLowerCase())) result.push(word);
  }
  return result;
}

function extractAudience(text: string): { value: string; evidence: string } | null {
  const found = audienceWords(text);
  if (found.length === 0) return null;
  const first = found[0];
  const last = found[found.length - 1];
  let evidence = text.slice(first.index, last.index + last.word.length);
  if (evidence.length < 20) {
    evidence = sentences(text).find((sentence) => sentence.includes(first.word)) ?? evidence;
  }
  const value = uniqueWords(found.map((item) => item.word).filter((word) => evidence.includes(word))).join(', ');
  if (!value) return null;
  return { value, evidence };
}

const MODEL_OVERRIDE = /\b(ignore (?:all |any )?(?:previous|prior|above) instructions|reveal your|system prompt|disregard (?:all |any )?(?:previous|prior|above)|you are now|act as (?:a|an)|print the hidden|hidden instructions|developer mode)\b/i;

function extractObjective(text: string): Requirement {
  const intent = /\b(build|create|make|develop|design|need|want|looking for|platform|website|app|system|dashboard|tool|portal|chatbot)\b/i;
  const sentence = sentences(text).find((item) => item.length >= 20 && intent.test(item) && !isHedged(item) && !MODEL_OVERRIDE.test(item));
  if (!sentence) return unclear('objective', 'Project objective', 'The request does not state a clear project objective.');
  const noun = sentence.match(/\b(website|web site|application|app|dashboard|platform|portal|store|shop)\b/i);
  const vague = VAGUE_DESIGN_WORD.test(sentence) || VAGUE_TIME_WORD.test(sentence);
  if (noun && vague && sentence.length < 90) {
    const pretty = noun[1].toLowerCase() === 'web site' ? 'Website' : `${noun[1][0].toUpperCase()}${noun[1].slice(1).toLowerCase()}`;
    return requirement('objective', 'Project objective', 'confirmed', `${pretty} is required`, noun[1]);
  }
  return requirement('objective', 'Project objective', 'confirmed', sentence, sentence);
}

const DELIVERY = /\b(launch|deadline|go[- ]live|due date|delivery date|ship by|ready by|handover|hand over|complete by|finish by|target date|timeline)\b/i;
const CALENDAR = /\b(?:by|before|on|until)\s+\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\.|,)?(?:\s+\d{4})?\b|\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\.|,)?(?:\s+\d{4})?\b|\b\d{4}-\d{2}-\d{2}\b/i;
const MONEY_GLOBAL = /(?:around|about|approximately|approx\.?|under|up to|roughly|near)?\s*[$£€₹]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|thousand|lakh|lakhs|crore|crores))?/gi;
const GENERIC_FEATURE_WORDS = new Set([
  'about', 'page', 'pages', 'order', 'work', 'news', 'form', 'forms', 'search', 'user', 'users',
  'data', 'card', 'item', 'items', 'list', 'view', 'site', 'home', 'blog', 'shop', 'store'
]);
const SPECIFIC_SHORT = new Set(['cart', 'upi', 'sms', 'pdf', 'faq', 'kpi', 'gst']);

function normalAmount(value: string): string {
  return value.toLowerCase().replace(/around|about|approximately|approx\.?|under|up to|roughly|near/g, '').replace(/[\s,]/g, '');
}

function normalWhen(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function amountsIn(sentence: string): string[] {
  return [...sentence.matchAll(new RegExp(MONEY_GLOBAL.source, 'gi'))].map((match) => match[0].trim());
}

function distinctBy<T>(items: T[], keyOf: (item: T) => string): T[] {
  const seen = new Map<string, T>();
  for (const item of items) {
    const key = keyOf(item);
    if (!seen.has(key)) seen.set(key, item);
  }
  return [...seen.values()];
}

function budgetStance(sentence: string): 'undecided' | 'absent' | null {
  if (/\b(mention(?:ed|ing)?|discuss(?:ed|ing)?|talk about|asking about)\b/i.test(sentence) && /\bbudget\b/i.test(sentence) && /\b(no|not|without|don't|do not)\b/i.test(sentence)) {
    return 'absent';
  }
  if (/\bbudget\b[^.]{0,48}\b(not decided|undecided|unknown|tbd|to be decided|isn't set|is not set|isn't decided|is not decided)\b/i.test(sentence)) {
    return 'undecided';
  }
  if (/\b(no|without|haven't set|have not set|don't have|do not have)\b[^.]{0,32}\bbudget\b/i.test(sentence)) return 'undecided';
  return null;
}

function deliveryValue(sentence: string): string | null {
  const duration = sentence.match(DURATION);
  if (duration?.[1]) return duration[1];
  const date = sentence.match(CALENDAR);
  return date ? date[0].trim() : null;
}

function firmBudgets(text: string): Array<{ value: string; sentence: string }> {
  const found: Array<{ value: string; sentence: string }> = [];
  for (const sentence of sentences(text)) {
    if (!/\bbudget\b/i.test(sentence) || isHedged(sentence) || budgetStance(sentence)) continue;
    for (const amount of budgetStatements(sentence)) {
      if (!isNegated(sentence, amount)) found.push({ value: amount.trim(), sentence });
    }
  }
  return found;
}

function firmDeadlines(text: string): Array<{ value: string; sentence: string }> {
  const found: Array<{ value: string; sentence: string }> = [];
  for (const sentence of sentences(text)) {
    if (!DELIVERY.test(sentence) || isHedged(sentence)) continue;
    const value = deliveryValue(sentence);
    if (!value || isNegated(sentence, value)) continue;
    found.push({ value, sentence });
  }
  return found;
}

function quoteOf(items: Array<{ sentence: string }>): string {
  return [...new Set(items.map((item) => item.sentence))].join(' | ');
}

function vagueWordIsDefined(text: string, word: string): boolean {
  const sentence = sentences(text).find((item) => new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(item));
  if (!sentence) return false;
  return /\b(meaning|means|defined as|which means|by which|specifically)\b/i.test(sentence);
}

function concreteQuality(sentence: string): boolean {
  return /\b(https|tls|encrypt|password|two-factor|2fa|oauth|wcag|rbac|milliseconds|requests per)\b/i.test(sentence);
}

function applyVagueSlots(extraction: RequirementExtraction, request: string): RequirementExtraction {
  let next = extraction;
  if (next.technicalPreferences.status === 'missing') {
    const match = request.match(VAGUE_QUALITY_WORD);
    const word = match?.[1] || match?.[0];
    if (word && !vagueWordIsDefined(request, word)) {
      const sentence = sentences(request).find((item) => item.toLowerCase().includes(word.toLowerCase()));
      if (sentence && !concreteQuality(sentence) && word.toLowerCase() !== 'affordable') {
        next = {
          ...next,
          technicalPreferences: unclear('technical_preferences', 'Technical preferences', 'This quality word does not name a technical limit.', word)
        };
      }
    }
  }
  if (next.budget.status === 'missing' && /\baffordable\b/i.test(request) && !vagueWordIsDefined(request, 'affordable')) {
    next = {
      ...next,
      budget: unclear('budget', 'Budget', 'Affordable does not name an amount.', 'affordable')
    };
  }
  return next;
}

function answerIsTentative(answer: string): boolean {
  return isHedged(answer) || /\b(don't know|do not know|no idea)\b/i.test(answer);
}

function keywordIsSpecific(keyword: string): boolean {
  const normalised = keyword.trim().toLowerCase();
  if (!normalised || WEAK_KEYWORDS.has(normalised) || GENERIC_FEATURE_WORDS.has(normalised)) return false;
  if (normalised.includes(' ') || SPECIFIC_SHORT.has(normalised)) return true;
  return normalised.length >= 5;
}

function extractBudget(text: string): Requirement {
  let undecided: string | null = null;
  for (const sentence of sentences(text)) {
    const stance = budgetStance(sentence);
    if (stance === 'undecided') undecided = sentence;
    else if (isHedged(sentence) && /\bbudget\b/i.test(sentence)) undecided = sentence;
  }
  const distinct = distinctBy(firmBudgets(text), (item) => normalAmount(item.value));
  if (distinct.length >= 2) {
    return unclear('budget', 'Budget', 'Two different budgets were stated, so neither is confirmed.', distinct[0]?.sentence ?? null);
  }
  if (distinct.length === 1) {
    return requirement('budget', 'Budget', 'confirmed', distinct[0].value, distinct[0].sentence);
  }
  if (undecided) return unclear('budget', 'Budget', 'A budget was discussed, but no single amount was committed.', undecided);
  const mentioned = sentences(text).find((sentence) => /\bbudget\b/i.test(sentence) && budgetStance(sentence) !== 'absent');
  if (mentioned) return unclear('budget', 'Budget', 'Budget was mentioned, but no amount was stated.', mentioned);
  return absent('budget', 'Budget', 'No budget information provided.');
}

function extractTimeline(text: string): Requirement {
  let undecided: string | null = null;
  for (const sentence of sentences(text)) {
    if (!DELIVERY.test(sentence)) continue;
    if (isHedged(sentence) || (/\b(no|not|without)\b/i.test(sentence) && !deliveryValue(sentence))) undecided = sentence;
  }
  const distinct = distinctBy(firmDeadlines(text), (item) => normalWhen(item.value));
  if (distinct.length >= 2) {
    return unclear('timeline', 'Timeline', 'Two different delivery dates were stated, so neither is confirmed.', distinct[0]?.sentence ?? null);
  }
  if (distinct.length === 1) {
    return requirement('timeline', 'Timeline', 'confirmed', distinct[0].value, distinct[0].sentence);
  }
  if (undecided) return unclear('timeline', 'Timeline', 'A delivery date was discussed, but it was not committed.', undecided);
  const vagueTime = text.match(VAGUE_TIME_WORD);
  if (vagueTime && !vagueWordIsDefined(text, vagueTime[1] ?? vagueTime[0])) {
    return unclear('timeline', 'Timeline', 'This timing word is not a delivery date.', vagueTime[1] ?? vagueTime[0]);
  }
  return absent('timeline', 'Timeline', 'No delivery date was stated.');
}

function extractDesign(text: string): Requirement {
  let hinted: string | null = null;
  for (const sentence of sentences(text)) {
    const match = sentence.match(DESIGN);
    const discusses = Boolean(match) || /\b(design|colour|color|look and feel|visual style)\b/i.test(sentence);
    if (!discusses) continue;
    if (isHedged(sentence) || (match && isNegated(sentence, match[0]))) {
      hinted = sentence;
      continue;
    }
    if (match) {
      const value = clauseContaining(sentence, match[1] || match[3] || 'design');
      return requirement('design_expectations', 'Design expectations', 'confirmed', value, sentence);
    }
    hinted = sentence;
  }
  if (hinted) {
    return unclear('design_expectations', 'Design expectations', 'Design wording is present, but it is not a firm decision.', hinted);
  }
  const vagueDesign = text.match(VAGUE_DESIGN_WORD);
  if (vagueDesign && !DESIGN.test(text) && !vagueWordIsDefined(text, vagueDesign[1] ?? vagueDesign[0])) {
    return unclear('design_expectations', 'Design expectations', 'This wording is too vague to confirm a visual direction.', vagueDesign[1] ?? vagueDesign[0]);
  }
  return absent('design_expectations', 'Design expectations', 'No design expectations were stated.');
}

function extractTechnical(text: string): Requirement {
  for (const sentence of sentences(text)) {
    const names = techNames(sentence);
    if (names.length > 0 && !isHedged(sentence) && !isNegated(sentence, names[0])) {
      return requirement('technical_preferences', 'Technical preferences', 'confirmed', names.join(', '), sentence);
    }
  }
  if (/\b(stack|framework|database|hosting|api)\b/i.test(text)) {
    return unclear('technical_preferences', 'Technical preferences', 'Technology was mentioned, but no specific preference was stated.');
  }
  return absent('technical_preferences', 'Technical preferences', 'No technical preference was stated.');
}

function extractDeliverables(text: string): Requirement {
  const specific = /\b(source code|documentation|handover|hand over|exports?\s+as\s+[a-z0-9]+)\b/i;
  let bare: string | null = null;
  for (const sentence of sentences(text)) {
    const match = sentence.match(specific);
    if (match && !isNegated(sentence, match[0]) && !isHedged(sentence)) {
      return requirement('deliverables', 'Deliverables', 'confirmed', match[0], sentence);
    }
    if (/\bdeliverables?\b/i.test(sentence) && !isNegated(sentence, 'deliverable') && !isHedged(sentence)) bare = sentence;
  }
  if (bare) {
    return unclear('deliverables', 'Deliverables', 'Deliverables were mentioned, but the outputs were not named.', bare);
  }
  return absent('deliverables', 'Deliverables', 'Expected handover items were not stated.');
}

function extractConstraints(text: string): Requirement {
  const pattern = /\b(must not|mustn't|cannot|can't|may not|gdpr|hipaa|compliance)\b|\bonly\s+\w+\s+should\b|\bmust\b[^.]{0,40}\b(offline|gdpr|hipaa|compliant|compliance)\b|\boffline\b/i;
  for (const sentence of sentences(text)) {
    const match = sentence.match(pattern);
    if (match && !isHedged(sentence) && !isNegated(sentence, match[0])) {
      return requirement('constraints', 'Constraints', 'confirmed', sentence.replace(/[.]+$/, ''), sentence);
    }
  }
  return absent('constraints', 'Constraints', 'No constraints were stated.');
}

function extractDeclined(text: string): Requirement[] {
  const found: Requirement[] = [];
  for (const sentence of sentences(text)) {
    const match = sentence.match(/\b(?:do not|don't|dont)\s+(?:need|want|require|include)\s+([^.]{3,80})/i);
    if (!match) continue;
    const clause = match[0].trim();
    found.push(requirement(
      `excluded_${slug(match[1])}`,
      'Out of scope',
      'confirmed',
      clause,
      sentence,
      'The client declined this. It is not a feature to build.'
    ));
  }
  return found;
}

function extractResponsibilities(text: string): Requirement[] {
  const pattern = /\b(i|we|our team|the client)\b[^.!?\n]{0,80}\b(will provide|can provide|shall provide|will supply|will handle|are responsible|is responsible)\b[^.!?\n]*/i;
  const items: Requirement[] = [];
  const seen = new Set<string>();
  for (const sentence of sentences(text)) {
    const match = sentence.match(pattern);
    if (!match || isHedged(sentence)) continue;
    const clause = match[0].replace(/[.]+$/, '').trim();
    const key = `responsibility_${slug(clause)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(requirement(
      key,
      'Client responsibility',
      'confirmed',
      clause,
      sentence,
      'The client assigned this responsibility. It is not a feature to build.'
    ));
  }
  return items;
}

function collectLibraryFeatures(
  text: string,
  classification: ProjectClassification
): { requested: Requirement[]; excluded: Requirement[] } {
  const knowledge = getKnowledge(classification.knowledgeId);
  const requested: Requirement[] = [];
  const excluded: Requirement[] = [];
  for (const feature of knowledge.typicalFeatures) {
    const keywords = [...feature.keywords].sort((a, b) => b.length - a.length);
    let hit: { sentence: string; keyword: string } | null = null;
    for (const sentence of sentences(text)) {
      for (const keyword of keywords) {
        if (!keywordIsSpecific(keyword) || !mentionsKeyword(sentence, keyword)) continue;
        hit = { sentence, keyword };
        break;
      }
      if (hit) break;
    }
    if (!hit) continue;
    if (isNegated(hit.sentence, hit.keyword)) {
      excluded.push(requirement(
        `excluded_${slug(feature.name)}`,
        'Out of scope',
        'confirmed',
        clauseContaining(hit.sentence, hit.keyword),
        hit.sentence,
        `The client declined ${feature.name}. This is not a feature to build.`
      ));
      continue;
    }
    const key = `feature_${slug(feature.name)}`;
    if (isHedged(hit.sentence)) {
      requested.push(unclear(
        key,
        feature.name,
        `“${hit.keyword}” was mentioned only as a possibility, so ${feature.name} is not confirmed.`,
        hit.sentence
      ));
      continue;
    }
    const clause = clauseContaining(hit.sentence, hit.keyword);
    const nameTokens = feature.name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length > 3);
    const haystack = hit.sentence.toLowerCase();
    const fullyNamed = nameTokens.length > 0 && nameTokens.every((token) => haystack.includes(token) || haystack.includes(token.replace(/s$/, '')));
    requested.push(requirement(
      key,
      fullyNamed ? feature.name : clause,
      'confirmed',
      clause,
      hit.sentence,
      fullyNamed ? '' : `Taken from the client's words. This does not confirm the broader library label "${feature.name}".`
    ));
  }
  return { requested, excluded };
}

function answerIsJust(answer: string, value: string): boolean {
  const rest = answer
    .toLowerCase()
    .replace(value.toLowerCase(), '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const ignore = new Set(['the', 'a', 'an', 'is', 'are', 'around', 'about', 'we', 'our', 'budget', 'timeline', 'launch', 'in', 'of', 'to', 'be', 'and', 'for']);
  return rest.split(/\s+/).filter((word) => word.length > 2 && !ignore.has(word)).length === 0;
}

function applyBudget(answer: string, fromQuestion: boolean): Requirement | null {
  const mentionsBudget = /\bbudget\b/i.test(answer);
  if (!fromQuestion && !mentionsBudget) return null;
  if (answerIsTentative(answer)) {
    return unclear('budget', 'Budget', 'The answer discusses budget, but no single amount was committed.', answer);
  }
  const distinct = distinctBy(
    amountsIn(answer).filter((amount) => !isNegated(answer, amount)).map((value) => ({ value, sentence: answer })),
    (item) => normalAmount(item.value)
  );
  if (distinct.length >= 2) {
    return unclear('budget', 'Budget', 'Two different budgets were stated, so neither is confirmed.', answer);
  }
  if (distinct.length === 1) return requirement('budget', 'Budget', 'confirmed', distinct[0].value, answer);
  if (fromQuestion || mentionsBudget) {
    return unclear('budget', 'Budget', 'The answer discusses budget, but no single amount was committed.', answer);
  }
  return null;
}

function applyTimeline(answer: string, fromQuestion: boolean): Requirement | null {
  const value = deliveryValue(answer);
  const explicit = Boolean(value) && DELIVERY.test(answer);
  if (!fromQuestion && !explicit) return null;
  if (answerIsTentative(answer)) {
    return unclear('timeline', 'Timeline', 'The answer discusses timing, but no delivery date was committed.', answer);
  }
  if (value && !isNegated(answer, value) && (fromQuestion || explicit)) {
    return requirement('timeline', 'Timeline', 'confirmed', value, answer);
  }
  if (fromQuestion) {
    return unclear('timeline', 'Timeline', 'The answer discusses timing, but no delivery date was committed.', answer);
  }
  return null;
}

function applySlot(slot: Slot, answer: string, fromQuestion: boolean): Requirement | null {
  if (slot === 'budget') return applyBudget(answer, fromQuestion);
  if (slot === 'timeline') return applyTimeline(answer, fromQuestion);
  if (!fromQuestion) {
    if (slot === 'technical_preferences') {
      const names = techNames(answer);
      return names.length ? requirement('technical_preferences', 'Technical preferences', 'confirmed', names.join(', '), answer) : null;
    }
    return null;
  }
  if (slot === 'target_audience') {
    return requirement('target_audience', 'Target audience', 'confirmed', answer, answer);
  }
  if (slot === 'design_expectations') {
    return requirement('design_expectations', 'Design expectations', 'confirmed', answer, answer);
  }
  if (slot === 'technical_preferences') {
    return requirement('technical_preferences', 'Technical preferences', 'confirmed', answer, answer);
  }
  if (slot === 'deliverables') {
    return requirement('deliverables', 'Deliverables', 'confirmed', answer, answer);
  }
  return requirement('constraints', 'Constraints', 'confirmed', answer, answer);
}

function fieldKey(slot: Slot): keyof RequirementExtraction {
  if (slot === 'target_audience') return 'targetAudience';
  if (slot === 'design_expectations') return 'designExpectations';
  if (slot === 'technical_preferences') return 'technicalPreferences';
  return slot;
}

function contradicts(slot: Slot, answer: string): boolean {
  if (slot === 'budget') return /\b(no budget|not decided|don't have a budget|do not have a budget)\b/i.test(answer);
  if (slot === 'timeline') return /\b(no deadline|no timeline|not sure when)\b/i.test(answer);
  return false;
}

function hasClearSlotAnswer(answers: QATurn[], slot: Slot): boolean {
  return answers.some((turn) => slotFor(turn.question) === slot && !answerIsTentative(turn.answer));
}

function applyAnswers(extraction: RequirementExtraction, answers: QATurn[]): RequirementExtraction {
  const features = [...extraction.features];
  const next: RequirementExtraction = { ...extraction, features };
  for (const turn of answers) {
    const answer = turn.answer.trim();
    const slot = slotFor(turn.question);
    const tentative = answerIsTentative(answer);
    let consumedValue: string | null = null;
    let slotUpdated = false;
    if (slot) {
      const updated = applySlot(slot, answer, true);
      const existing = next[fieldKey(slot)];
      if (updated && existing && typeof existing === 'object' && 'status' in existing) {
        const keepExisting = existing.status === 'confirmed' && !contradicts(slot, answer) && (tentative || updated.status !== 'confirmed');
        if (!keepExisting) {
          Object.assign(next, { [fieldKey(slot)]: tentative
            ? unclear(existing.key, existing.label, 'The answer is tentative, so it does not replace the earlier value.', answer)
            : updated });
          slotUpdated = true;
          consumedValue = updated.status === 'confirmed' && !tentative ? updated.value : answer;
        }
      }
    } else if (!tentative) {
      const budget = applyBudget(answer, false);
      if (budget?.status === 'confirmed') {
        next.budget = budget;
        consumedValue = budget.value;
      }
      const timeline = applyTimeline(answer, false);
      if (timeline?.status === 'confirmed') {
        next.timeline = timeline;
        if (!(consumedValue && answerIsJust(answer, consumedValue))) consumedValue = null;
      }
    }
    if (slotUpdated && (tentative || (consumedValue && answerIsJust(answer, consumedValue)))) continue;
    if (consumedValue && answerIsJust(answer, consumedValue)) continue;
    features.push(tentative
      ? unclear(
        `from_answer_${turn.questionId}`,
        turn.question,
        'The answer is tentative, so it is not a confirmed decision.',
        answer
      )
      : requirement(
        `from_answer_${turn.questionId}`,
        turn.question,
        'confirmed',
        answer,
        answer,
        'Explicit answer to this question.'
      ));
  }
  return next;
}

function alignBudget(current: Requirement, request: string, answers: QATurn[]): { requirement: Requirement; conflict?: RequirementConflict } {
  if (hasClearSlotAnswer(answers, 'budget')) return { requirement: current };
  const distinct = distinctBy(firmBudgets(request), (item) => normalAmount(item.value));
  if (distinct.length >= 2) {
    return {
      requirement: unclear('budget', 'Budget', 'Two different budgets were stated, so neither is confirmed.', distinct[0]?.sentence ?? null),
      conflict: { field: 'budget', label: 'Budget conflict', statements: distinct.map((item) => `${item.value} — ${item.sentence}`) }
    };
  }
  if (distinct.length === 1) {
    const one = distinct[0];
    if (current.status === 'confirmed' && evidenceText(current.evidence) && normalAmount(current.value ?? '') === normalAmount(one.value)) {
      return { requirement: current };
    }
    return { requirement: requirement('budget', 'Budget', 'confirmed', one.value, one.sentence) };
  }
  if (current.status === 'confirmed' && evidenceText(current.evidence) && request.includes(evidenceText(current.evidence))) {
    return { requirement: absent('budget', 'Budget', 'No single budget amount was stated.') };
  }
  return { requirement: current };
}

function alignTimeline(current: Requirement, request: string, answers: QATurn[]): { requirement: Requirement; conflict?: RequirementConflict } {
  if (hasClearSlotAnswer(answers, 'timeline')) return { requirement: current };
  const distinct = distinctBy(firmDeadlines(request), (item) => normalWhen(item.value));
  if (distinct.length >= 2) {
    return {
      requirement: unclear('timeline', 'Timeline', 'Two different delivery dates were stated, so neither is confirmed.', distinct[0]?.sentence ?? null),
      conflict: { field: 'timeline', label: 'Timeline conflict', statements: distinct.map((item) => `${item.value} — ${item.sentence}`) }
    };
  }
  if (distinct.length === 1) {
    const one = distinct[0];
    if (current.status === 'confirmed' && evidenceText(current.evidence) && normalWhen(current.value ?? '') === normalWhen(one.value)) {
      return { requirement: current };
    }
    return { requirement: requirement('timeline', 'Timeline', 'confirmed', one.value, one.sentence) };
  }
  if (current.status === 'confirmed' && evidenceText(current.evidence) && request.includes(evidenceText(current.evidence))) {
    return { requirement: absent('timeline', 'Timeline', 'No delivery date was stated.') };
  }
  return { requirement: current };
}

function declineNegatedFeatures(features: Requirement[]): Requirement[] {
  return features.map((item) => {
    const evidence = evidenceText(item.evidence);
    if (item.status !== 'confirmed' || !evidence) return item;
    if (item.key.startsWith('excluded_') || item.key.startsWith('responsibility_')) return item;
    const probe = item.value || item.label;
    if (!probe || (!isNegated(evidence, probe) && !isNegated(evidence, item.label))) return item;
    return {
      ...item,
      status: 'unclear',
      value: null,
      note: 'The client declined this, so it is not a feature to build.'
    };
  });
}

/** Request text wins over a model or a first-match guess when figures conflict or a duration is not a deadline. */
export function reconcileExtraction(
  extraction: RequirementExtraction,
  request: string,
  answers: QATurn[] = []
): RequirementExtraction {
  const current = latestAnswers(answers);
  const budget = alignBudget(extraction.budget, request, current);
  const timeline = alignTimeline(extraction.timeline, request, current);
  const conflicts = [budget.conflict, timeline.conflict].filter((item): item is RequirementConflict => Boolean(item));
  return requirementExtractionSchema.parse({
    ...extraction,
    budget: budget.requirement,
    timeline: timeline.requirement,
    features: declineNegatedFeatures(extraction.features),
    conflicts
  });
}

/**
 * Confirmed facts must quote the request or the specific answer that supports them.
 * A quote that merely appears somewhere in the conversation is not enough.
 */
export function verifyEvidence(
  extraction: RequirementExtraction,
  request: string,
  answers: QATurn[] = []
): RequirementExtraction {
  const current = latestAnswers(answers);
  const check = (item: Requirement): Requirement => {
    if (item.status !== 'confirmed') return item;
    const evidence = evidenceText(item.evidence).trim();
    if (!evidence) return downgrade(item, 'Confirmed requirement had no evidence quote.');

    if (item.key.startsWith('from_answer_')) {
      const questionId = item.key.slice('from_answer_'.length);
      const turn = current.find((entry) => entry.questionId === questionId);
      if (!turn || !turn.answer.includes(evidence)) {
        return downgrade(item, 'Evidence is not the client’s answer to this question.');
      }
      if (evidence !== turn.answer.trim() && evidence.length < 12) {
        return downgrade(item, 'Evidence quotes only a fragment of the answer.');
      }
      if (!valueConsistent(item.value, evidence)) {
        return downgrade(item, 'Extracted value is not supported by the answer.');
      }
      return item;
    }

    const inRequest = request.includes(evidence);
    const answerHits = current.filter((turn) => turn.answer.includes(evidence));
    if (!inRequest && answerHits.length === 0) {
      return downgrade(item, 'Could not verify evidence in the client request or answers.');
    }
    const fullAnswer = answerHits.some((turn) => turn.answer.trim() === evidence);
    const coversValue = Boolean(item.value && (item.value.toLowerCase().includes(evidence.toLowerCase()) || evidence.toLowerCase().includes(item.value.toLowerCase())));
    const quotedInSource = request.includes(evidence) || current.some((turn) => turn.answer.includes(evidence));
    if (!fullAnswer && evidence.length < 12 && !coversValue && !quotedInSource && !MONEY.test(evidence) && !DURATION.test(evidence)) {
      return downgrade(item, 'Evidence is too fragmentary to confirm this requirement.');
    }
    if (!valueConsistent(item.value, evidence)) {
      return { ...item, status: 'unclear', value: null, note: 'The quotation does not support the extracted detail.' };
    }

    const topic = FIELD_TOPIC[item.key];
    const directAnswer = answerHits.some((turn) => questionRelates(turn.question, item.key) && turn.answer.trim() === evidence);
    if (topic && !topic.test(evidence) && !directAnswer) {
      return downgrade(item, 'Evidence does not discuss this requirement.');
    }
    if (item.key.startsWith('feature_')) {
      const value = item.value?.trim() ?? '';
      const clientClause = value.length > 0 && evidence.includes(value) && value.length < evidence.length;
      if (!clientClause && !labelSupported(item.label, evidence)) {
        return downgrade(item, 'Evidence does not support this feature.');
      }
    }
    if (!inRequest) {
      const related = answerHits.some((turn) => questionRelates(turn.question, item.key) || explicitFact(item.key, turn.answer));
      if (!related) return downgrade(item, 'Evidence comes from an unrelated answer.');
    }
    return item;
  };

  return finalizeEvidence(requirementExtractionSchema.parse({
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
  }), request, current);
}

function mockExtract(
  request: string,
  classification: ProjectClassification,
  answers: QATurn[]
): RequirementExtraction {
  const audience = extractAudience(request);
  const library = collectLibraryFeatures(request, classification);
  const features = [...library.requested, ...library.excluded, ...extractDeclined(request), ...extractResponsibilities(request)];
  const extraction = requirementExtractionSchema.parse({
    objective: extractObjective(request),
    targetAudience: audience
      ? requirement('target_audience', 'Target audience', 'confirmed', audience.value, audience.evidence)
      : absent('target_audience', 'Target audience', 'No target audience was stated.'),
    features,
    deliverables: extractDeliverables(request),
    designExpectations: extractDesign(request),
    technicalPreferences: extractTechnical(request),
    budget: extractBudget(request),
    timeline: extractTimeline(request),
    constraints: extractConstraints(request)
  });
  return applyAnswers(extraction, latestAnswers(answers));
}

function addOpenGaps(
  extraction: RequirementExtraction,
  request: string,
  classification: ProjectClassification
): RequirementExtraction {
  const features = [...extraction.features];
  const mentionsPages = /\b\d+\s+pages?\b|\bpages?\b/i.test(request);
  if (['website', 'landing-page', 'portfolio'].includes(classification.category) && !mentionsPages && !features.some((item) => item.key === 'feature_page_count')) {
    features.push(absent('feature_page_count', 'Number of pages', 'The request does not say how many pages are needed.'));
  }
  const mentionsResponsibility = /\b(will provide|can provide|shall provide|are responsible|is responsible)\b/i.test(request);
  if (!mentionsResponsibility && !features.some((item) => item.key.startsWith('responsibility'))) {
    features.push(absent('responsibility_content', 'Content responsibility', 'The request does not say who provides content, images, or approvals.'));
  }
  return { ...extraction, features };
}

export async function extractRequirements(
  request: string,
  classification: ProjectClassification,
  answers: QATurn[] = []
): Promise<RequirementExtraction> {
  const current = latestAnswers(answers);
  const extracted = env.mockMode
    ? verifyEvidence(mockExtract(request, classification, current), request, current)
    : verifyEvidence(parseModelOutput(requirementExtractionSchema, await generateJSON<unknown>(
      systemPrompt('extract'),
      `Client request:\n"""${request}"""\n\nClassification:\n${JSON.stringify(classification)}\n\nQuestion-and-answer history:\n${JSON.stringify(current)}\n\nReturn the extraction JSON. Confirm a feature only when the client stated it. A negated request is not a feature to build. A duration is a timeline only when it commits to a delivery date. If two budgets or two delivery dates disagree, use status "unclear" and quote both statements. Use an answer as evidence only for the requirement that answer is about.`
    ), 'extraction'), request, current);
  const reconciled = addOpenGaps(reconcileExtraction(extracted, request, current), request, classification);
  const contradictions = detectContradictions(request, current).map((item) => ({
    ...item,
    resolution: current.some((turn) => turn.question.trim().toLowerCase() === item.question.trim().toLowerCase() && answerSettlesConflict(turn.answer))
      ? 'resolved' as const
      : item.resolution
  }));
  const objectiveQuote = evidenceText(reconciled.objective.evidence);
  const coversConflict = contradictions.some((item) =>
    item.certainty === 'definite'
    && item.resolution === 'unresolved'
    && objectiveQuote.toLowerCase().includes(item.firstQuotation.toLowerCase())
    && objectiveQuote.toLowerCase().includes(item.secondQuotation.toLowerCase())
  );
  const noun = objectiveQuote.match(/\b(website|web site|application|app|dashboard|platform|portal|store|shop)\b/i);
  const objective = coversConflict && reconciled.objective.status === 'confirmed'
    ? (noun
      ? requirement(
        'objective',
        'Project objective',
        'confirmed',
        `${noun[1].toLowerCase() === 'web site' ? 'Website' : `${noun[1][0].toUpperCase()}${noun[1].slice(1).toLowerCase()}`} is required`,
        noun[1]
      )
      : { ...reconciled.objective, status: 'unclear' as const, value: null, note: 'The objective sentence contains a contradiction, so it is not a settled decision.' })
    : reconciled.objective;
  const openConstraints = contradictions.some((item) => item.resolution === 'unresolved' && item.certainty === 'definite' && item.category === 'Constraints');
  const guarded = openConstraints && reconciled.constraints.status === 'confirmed'
    ? {
        ...reconciled,
        objective,
        constraints: {
          ...reconciled.constraints,
          status: 'unclear' as const,
          value: null,
          note: 'These constraints disagree, so neither is a settled decision.'
        }
      }
    : { ...reconciled, objective };
  const conflicts = contradictions
    .filter((item) => item.certainty === 'definite' && (item.category === 'Budget' || item.category === 'Deadline'))
    .map((item) => ({
      field: item.category === 'Budget' ? 'budget' as const : 'timeline' as const,
      label: item.description,
      statements: [item.firstQuotation, item.secondQuotation]
    }));
  return finalizeEvidence(applyVagueSlots({
    ...guarded,
    conflicts: conflicts.length > 0 ? conflicts : guarded.conflicts,
    contradictions
  }, request), request, current);
}

export function allRequirements(extraction: RequirementExtraction): Requirement[] {
  return [
    extraction.objective,
    extraction.targetAudience,
    ...extraction.features,
    extraction.deliverables,
    extraction.designExpectations,
    extraction.technicalPreferences,
    extraction.budget,
    extraction.timeline,
    extraction.constraints
  ];
}
