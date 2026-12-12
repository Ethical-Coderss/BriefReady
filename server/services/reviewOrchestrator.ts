import { env } from '../config/env';
import { knowledgeForCategory } from '../knowledge';
import type { ProjectClassification, Requirement, RequirementExtraction } from '../schemas/project.schema';
import type { Question } from '../schemas/question.schema';
import {
  TO_BE_CONFIRMED,
  type AmbiguityFinding,
  type ChecklistItem,
  type DraftBrief
} from '../schemas/review.schema';
import { readProcessingNotice } from '../utils/processingNotice';
import { sentences } from '../utils/text';
import { evidenceText } from './evidence';
import { classifyProject } from './projectClassifier';
import { allRequirements, extractRequirements } from './requirementExtractor';
import { generateQuestions } from './questionGenerator';

const ACCEPTANCE = /\b(acceptance criteria|definition of done|done when|success means|we will accept|we'll accept|complete when)\b/i;

function ambiguityQuestion(key: string, phrase: string): string {
  if (key === 'budget') return 'What amount should the first version stay within?';
  if (key === 'timeline') return 'When does this need to be ready, and is that date fixed?';
  if (key === 'design_expectations') return 'What should people notice about how it looks, beyond a general word?';
  if (key === 'technical_preferences') return `What concrete limit does “${phrase}” refer to?`;
  return `What does “${phrase}” mean for this project?`;
}

export interface PreparedReview {
  originalRequest: string;
  classification: ProjectClassification;
  requirements: RequirementExtraction;
  confirmed: Requirement[];
  unclear: Requirement[];
  missing: Requirement[];
  evidence: Array<{ findingId: string; label: string; status: Requirement['status']; evidence: NonNullable<Requirement['evidence']> }>;
  ambiguities: AmbiguityFinding[];
  contradictions: RequirementExtraction['contradictions'];
  draft: DraftBrief;
  checklist: ChecklistItem[];
  questions: Question[];
  suggestions: string[];
  meta: {
    mode: 'mock' | 'live';
    source: 'deterministic' | 'model' | 'library-fallback';
    notice?: string;
    modelCalls: number;
    steps: Array<{ name: 'classify' | 'extract' | 'questions' | 'draft'; source: 'deterministic' | 'model' | 'library-fallback' }>;
    parallel: string[];
  };
}

function blocked(item: Requirement, requirements: RequirementExtraction): boolean {
  const quote = evidenceText(item.evidence).toLowerCase();
  return (requirements.contradictions ?? []).some((conflict) => {
    if (conflict.resolution !== 'unresolved' || conflict.certainty !== 'definite') return false;
    const first = conflict.firstQuotation.toLowerCase();
    const second = conflict.secondQuotation.toLowerCase();
    if (quote && (quote.includes(first) || first.includes(quote) || quote.includes(second) || second.includes(quote))) return true;
    if (conflict.category === 'Budget' && item.key === 'budget') return true;
    if (conflict.category === 'Deadline' && item.key === 'timeline') return true;
    if (conflict.category === 'Constraints' && item.key === 'constraints') return true;
    return false;
  });
}

function stated(item: Requirement | undefined, requirements: RequirementExtraction): string {
  if (!item || item.status !== 'confirmed' || blocked(item, requirements) || !item.value?.trim()) return TO_BE_CONFIRMED;
  return item.value.trim();
}

function orPending(items: string[]): string[] {
  const cleaned = items.map((item) => item.trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned : [TO_BE_CONFIRMED];
}

function checklistId(description: string): string {
  const slug = description.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
  return `check-${slug || 'deliverable'}`;
}

/** Draft facts come only from validated requirements. Suggestions stay in their own list. */
export function assembleDraft(
  request: string,
  classification: ProjectClassification,
  requirements: RequirementExtraction
): Omit<PreparedReview, 'questions' | 'meta' | 'originalRequest'> {
  const all = allRequirements(requirements);
  const confirmed = all.filter((item) => item.status === 'confirmed' && !blocked(item, requirements));
  const unclear = all
    .filter((item) => item.status === 'unclear' || (item.status === 'confirmed' && blocked(item, requirements)))
    .map((item) => item.status === 'confirmed'
      ? { ...item, status: 'unclear' as const, note: item.note || 'This finding is part of an unresolved contradiction.' }
      : item);
  const missing = all.filter((item) => item.status === 'missing');

  const confirmedFeatures = confirmed
    .filter((item) => item.key.startsWith('feature_') && item.value)
    .map((item) => item.value as string);
  const confirmedScope = confirmed
    .filter((item) =>
      !item.key.startsWith('feature_')
      && !item.key.startsWith('responsibility_')
      && !['objective', 'budget', 'timeline', 'deliverables', 'constraints'].includes(item.key)
      && item.value
    )
    .map((item) => `${item.label}: ${item.value}`);
  const responsibilities = confirmed
    .filter((item) => item.key.startsWith('responsibility_') && item.value)
    .map((item) => item.value as string);

  const objective = stated(requirements.objective, requirements);
  const knowledge = knowledgeForCategory(classification.category);
  const criteria = sentences(request).filter((sentence) => ACCEPTANCE.test(sentence));
  const draft: DraftBrief = {
    title: TO_BE_CONFIRMED,
    overview: `Project type: ${knowledge.label}. ${objective === TO_BE_CONFIRMED ? 'The objective is still to be confirmed.' : `Objective: ${objective}`}`,
    objective,
    confirmedScope: orPending(confirmedScope),
    confirmedFeatures: orPending(confirmedFeatures),
    deliverables: orPending(requirements.deliverables.status === 'confirmed' && !blocked(requirements.deliverables, requirements) && requirements.deliverables.value
      ? [requirements.deliverables.value]
      : []),
    constraints: stated(requirements.constraints, requirements),
    responsibilities: orPending(responsibilities),
    timeline: stated(requirements.timeline, requirements),
    budget: stated(requirements.budget, requirements),
    acceptanceCriteria: criteria.length > 0 ? criteria : [TO_BE_CONFIRMED]
  };

  const checklist: ChecklistItem[] = [];
  if (requirements.deliverables.status === 'confirmed' && requirements.deliverables.value && !blocked(requirements.deliverables, requirements)) {
    checklist.push({
      id: checklistId(requirements.deliverables.value),
      description: requirements.deliverables.value,
      evidence: requirements.deliverables.evidence,
      state: 'confirmed'
    });
  } else if (requirements.deliverables.status === 'unclear') {
    checklist.push({
      id: checklistId(requirements.deliverables.value || requirements.deliverables.note || 'unnamed deliverables'),
      description: requirements.deliverables.value || requirements.deliverables.note || 'Named handover outputs',
      evidence: requirements.deliverables.evidence,
      state: 'needs-confirmation'
    });
  } else {
    checklist.push({
      id: 'check-named-handover-outputs',
      description: 'Named handover outputs',
      evidence: null,
      state: 'needs-confirmation'
    });
  }

  const ambiguities: AmbiguityFinding[] = unclear
    .filter((item) => evidenceText(item.evidence) && /\b(modern|simple|professional|user-friendly|user friendly|quickly|asap|as soon as possible|affordable|scalable|high performance|secure|easy to use|clean|minimal)\b/i.test(evidenceText(item.evidence)))
    .map((item) => ({
      id: `ambiguity-${item.key}`,
      label: item.label,
      category: item.key,
      quotation: evidenceText(item.evidence),
      reason: item.note || 'This wording does not settle the decision.',
      question: ambiguityQuestion(item.key, evidenceText(item.evidence)),
      evidence: item.evidence
    }));

  const evidence = [...confirmed, ...unclear]
    .filter((item) => item.evidence)
    .map((item) => ({
      findingId: item.key,
      label: item.label,
      status: item.status === 'confirmed' && blocked(item, requirements) ? 'unclear' as const : item.status,
      evidence: item.evidence as NonNullable<Requirement['evidence']>
    }));

  const suggestions = knowledge.commonMissingRequirements.map((gap) => `AI suggestion — Consider defining: ${gap}.`);

  return {
    classification,
    requirements,
    confirmed,
    unclear,
    missing,
    evidence,
    ambiguities,
    contradictions: requirements.contradictions ?? [],
    draft,
    checklist,
    suggestions
  };
}

/**
 * One review classifies, extracts, then builds the draft locally while questions are generated.
 * The draft does not make its own model call. A failure in classification or extraction stops the review.
 */
export async function reviewProject(request: string): Promise<PreparedReview> {
  const mode = env.mockMode ? 'deterministic' as const : 'model' as const;
  const classification = await classifyProject(request);
  const requirements = await extractRequirements(request, classification);
  const [questions, assembled] = await Promise.all([
    generateQuestions({
      request,
      classification,
      requirements,
      answers: [],
      askedIds: [],
      limit: 8
    }),
    Promise.resolve(assembleDraft(request, classification, requirements))
  ]);
  const notice = readProcessingNotice(questions);
  const questionSource = notice ? 'library-fallback' as const : mode;
  const source = notice ? 'library-fallback' as const : mode;
  return {
    originalRequest: request,
    ...assembled,
    questions,
    meta: {
      mode: env.mockMode ? 'mock' : 'live',
      source,
      ...(notice ? { notice } : {}),
      modelCalls: env.mockMode ? 0 : 3,
      steps: [
        { name: 'classify', source: mode },
        { name: 'extract', source: mode },
        { name: 'questions', source: questionSource },
        { name: 'draft', source: 'deterministic' }
      ],
      parallel: ['questions', 'draft']
    }
  };
}
