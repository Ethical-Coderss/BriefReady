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
  type RequirementExtraction,
  type RequirementStatus
} from '../schemas/project.schema';
import { clauseContaining, isHedged, isNegated, keywordRegex, sentences } from '../utils/text';

const WEAK_KEYWORDS = new Set([
  'app', 'card', 'data', 'form', 'item', 'list', 'manage', 'need', 'page', 'pay', 'product',
  'service', 'show', 'site', 'system', 'tool', 'user', 'view', 'want', 'web', 'platform'
]);

const FIELD_TOPIC: Record<string, RegExp> = {
  budget: /budget|[$£€₹]/i,
  timeline: /\b\d+\s*(?:day|days|week|weeks|month|months|year|years)\b|\b(launch|deadline|timeline)\b/i,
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

function unclear(key: string, label: string, note: string): Requirement {
  return requirement(key, label, 'unclear', null, null, note);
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
  if (/\btimeline\b|\bdeadline\b|\blaunch date\b|\bwhen do you\b|\bhow soon\b/.test(text)) return 'timeline';
  if (/\btarget audience\b|\bwho will use\b|\bwho is this for\b|\bwho are the users\b/.test(text)) return 'target_audience';
  if (/\bdesign\b|\bbrand\b|\bvisual\b|\blook and feel\b|\bcolour\b|\bcolor\b/.test(text)) return 'design_expectations';
  if (/\bframework\b|\bplatform\b|\btechnology\b|\btech stack\b|\bdatabase\b/.test(text)) return 'technical_preferences';
  if (/\bdeliverable\b|\bhandover\b|\bhand over\b/.test(text)) return 'deliverables';
  if (/\bconstraint\b|\brestriction\b|\bcompliance\b|\bmust not\b/.test(text)) return 'constraints';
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

function extractObjective(text: string): Requirement {
  const intent = /\b(build|create|make|develop|design|need|want|looking for|platform|website|app|system|dashboard|tool|portal|chatbot)\b/i;
  const sentence = sentences(text).find((item) => item.length >= 20 && intent.test(item) && !isHedged(item));
  if (!sentence) return unclear('objective', 'Project objective', 'The request does not state a clear project objective.');
  return requirement('objective', 'Project objective', 'confirmed', sentence, sentence);
}

function extractBudget(text: string): Requirement {
  for (const sentence of sentences(text)) {
    if (/\b(no budget|budget (?:is )?(?:not|unknown|tbd|undecided)|without a budget)\b/i.test(sentence) && !MONEY.test(sentence)) {
      return unclear('budget', 'Budget', 'Budget was mentioned, but no amount was stated.');
    }
    if (isHedged(sentence) && /\bbudget\b|[$£€₹]/i.test(sentence)) {
      return unclear('budget', 'Budget', 'A budget was hinted at, but it was not decided.');
    }
    const amount = sentence.match(MONEY);
    if (amount && /\bbudget\b|[$£€₹]/i.test(sentence) && !isNegated(sentence, amount[0])) {
      return requirement('budget', 'Budget', 'confirmed', amount[0].trim(), sentence);
    }
  }
  if (/\bbudget\b/i.test(text)) return unclear('budget', 'Budget', 'Budget was mentioned, but no amount was stated.');
  return absent('budget', 'Budget', 'No budget information provided.');
}

function extractTimeline(text: string): Requirement {
  for (const sentence of sentences(text)) {
    if (/\b(no|not|without)\b[^.]{0,24}\b(deadline|timeline|launch date)\b/i.test(sentence) && !DURATION.test(sentence)) {
      return unclear('timeline', 'Timeline', 'Timing was mentioned, but no date or duration was stated.');
    }
    const duration = sentence.match(DURATION);
    if (duration?.[1] && !isHedged(sentence) && !isNegated(sentence, duration[1])) {
      return requirement('timeline', 'Timeline', 'confirmed', duration[1], sentence);
    }
    if (isHedged(sentence) && DURATION.test(sentence)) {
      return unclear('timeline', 'Timeline', 'A possible timeline was mentioned, but it was not committed.');
    }
  }
  if (/\b(deadline|timeline|launch)\b/i.test(text)) {
    return unclear('timeline', 'Timeline', 'Timing was mentioned, but no date or duration was stated.');
  }
  return absent('timeline', 'Timeline', 'No timeline information provided.');
}

function extractDesign(text: string): Requirement {
  for (const sentence of sentences(text)) {
    const match = sentence.match(DESIGN);
    if (match && !isNegated(sentence, match[0]) && !isHedged(sentence)) {
      const value = clauseContaining(sentence, match[1] || match[3] || 'design');
      return requirement('design_expectations', 'Design expectations', 'confirmed', value, sentence);
    }
  }
  if (/\b(design|colour|color|look and feel|visual style)\b/i.test(text)) {
    return unclear('design_expectations', 'Design expectations', 'Design was mentioned, but no specific expectation was stated.');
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
  const pattern = /\b(source code|documentation|handover|hand over|deliverables?|exports?\s+as\s+[a-z0-9]+)\b/i;
  for (const sentence of sentences(text)) {
    const match = sentence.match(pattern);
    if (match && !isNegated(sentence, match[0]) && !isHedged(sentence)) {
      return requirement('deliverables', 'Deliverables', 'confirmed', match[0], sentence);
    }
  }
  return absent('deliverables', 'Deliverables', 'Expected handover items were not stated.');
}

function extractConstraints(text: string): Requirement {
  const pattern = /\b(must|cannot|can't|must not|offline|gdpr|hipaa|compliance)\b|\bonly\s+\w+\s+should\b/i;
  for (const sentence of sentences(text)) {
    const match = sentence.match(pattern);
    if (match && !isHedged(sentence) && !/\bno\b[^.]{0,12}\bmust\b/i.test(sentence)) {
      return requirement('constraints', 'Constraints', 'confirmed', sentence.replace(/[.]+$/, ''), sentence);
    }
  }
  return absent('constraints', 'Constraints', 'No constraints were stated.');
}

function extractFeatures(text: string, classification: ProjectClassification): Requirement[] {
  const knowledge = getKnowledge(classification.knowledgeId);
  const features: Requirement[] = [];
  for (const feature of knowledge.typicalFeatures) {
    const keywords = [...feature.keywords].sort((a, b) => b.length - a.length);
    let hit: { sentence: string; keyword: string } | null = null;
    for (const sentence of sentences(text)) {
      for (const keyword of keywords) {
        if (keywordRegex(keyword).test(sentence)) {
          hit = { sentence, keyword };
          break;
        }
      }
      if (hit) break;
    }
    if (!hit) continue;
    const key = `feature_${slug(feature.name)}`;
    if (isHedged(hit.sentence) || isNegated(hit.sentence, hit.keyword) || WEAK_KEYWORDS.has(hit.keyword.toLowerCase())) {
      features.push(unclear(
        key,
        feature.name,
        `The request mentions "${hit.keyword}" but that is not enough to confirm ${feature.name}.`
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
    features.push(requirement(
      key,
      fullyNamed ? feature.name : clause,
      'confirmed',
      clause,
      hit.sentence,
      fullyNamed ? '' : `Grouped from the client's words. Not a confirmation of the broader label "${feature.name}".`
    ));
  }
  return features;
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
  if (!fromQuestion && !(/\bbudget\b/i.test(answer) && MONEY.test(answer))) return null;
  const parsed = extractBudget(answer);
  if (parsed.status === 'confirmed' && parsed.value && answer.includes(parsed.value)) {
    return requirement('budget', 'Budget', 'confirmed', parsed.value, answer);
  }
  if (fromQuestion) {
    return unclear('budget', 'Budget', `The client answered “${answer}”, but no amount was stated.`);
  }
  return null;
}

function applyTimeline(answer: string, fromQuestion: boolean): Requirement | null {
  const explicit = /\b(launch|deadline|go live|timeline)\b/i.test(answer) && DURATION.test(answer);
  if (!fromQuestion && !explicit) return null;
  const parsed = extractTimeline(answer);
  if (parsed.status === 'confirmed' && parsed.value && answer.includes(parsed.value)) {
    return requirement('timeline', 'Timeline', 'confirmed', parsed.value, answer);
  }
  if (fromQuestion) {
    return unclear('timeline', 'Timeline', `The client answered “${answer}”, but no date or duration was stated.`);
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

function applyAnswers(extraction: RequirementExtraction, answers: QATurn[]): RequirementExtraction {
  const features = [...extraction.features];
  const next: RequirementExtraction = { ...extraction, features };
  for (const turn of answers) {
    const answer = turn.answer.trim();
    const slot = slotFor(turn.question);
    let consumedValue: string | null = null;
    if (slot) {
      const updated = applySlot(slot, answer, true);
      const existing = next[fieldKey(slot)];
      if (updated && existing && typeof existing === 'object' && 'status' in existing) {
        const keepExisting = updated.status !== 'confirmed' && existing.status === 'confirmed' && !contradicts(slot, answer);
        if (!keepExisting) {
          Object.assign(next, { [fieldKey(slot)]: updated });
          consumedValue = updated.status === 'confirmed' ? updated.value : answer;
        }
      }
    } else {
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
    if (consumedValue && answerIsJust(answer, consumedValue)) continue;
    features.push(requirement(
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
    const evidence = item.evidence?.trim() ?? '';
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
    if (!fullAnswer && evidence.length < 12 && !MONEY.test(evidence) && !DURATION.test(evidence)) {
      return downgrade(item, 'Evidence is too fragmentary to confirm this requirement.');
    }
    if (!valueConsistent(item.value, evidence)) {
      return downgrade(item, 'Extracted value is not supported by the evidence quote.');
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

  return requirementExtractionSchema.parse({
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
  });
}

function mockExtract(
  request: string,
  classification: ProjectClassification,
  answers: QATurn[]
): RequirementExtraction {
  const audience = extractAudience(request);
  const extraction = requirementExtractionSchema.parse({
    objective: extractObjective(request),
    targetAudience: audience
      ? requirement('target_audience', 'Target audience', 'confirmed', audience.value, audience.evidence)
      : absent('target_audience', 'Target audience', 'No target audience was stated.'),
    features: extractFeatures(request, classification),
    deliverables: extractDeliverables(request),
    designExpectations: extractDesign(request),
    technicalPreferences: extractTechnical(request),
    budget: extractBudget(request),
    timeline: extractTimeline(request),
    constraints: extractConstraints(request)
  });
  return applyAnswers(extraction, latestAnswers(answers));
}

export async function extractRequirements(
  request: string,
  classification: ProjectClassification,
  answers: QATurn[] = []
): Promise<RequirementExtraction> {
  const current = latestAnswers(answers);
  if (env.mockMode) return verifyEvidence(mockExtract(request, classification, current), request, current);

  const raw = await generateJSON<unknown>(
    systemPrompt('extract'),
    `Client request:\n"""${request}"""\n\nClassification:\n${JSON.stringify(classification)}\n\nQuestion-and-answer history:\n${JSON.stringify(current)}\n\nReturn the extraction JSON. Use an answer as evidence only for the requirement that answer is about.`
  );
  return verifyEvidence(parseModelOutput(requirementExtractionSchema, raw, 'extraction'), request, current);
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
