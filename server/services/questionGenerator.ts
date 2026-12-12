import { generateJSON } from '../ai/gemini';
import { env } from '../config/env';
import { knowledgeForCategory } from '../knowledge';
import { analysisForPrompt, conversationForPrompt, systemPrompt } from '../prompts/systemPrompt';
import type { QATurn, ProjectClassification, Requirement, RequirementExtraction } from '../schemas/project.schema';
import { aiQuestionListSchema, type Priority, type Question } from '../schemas/question.schema';
import { evidenceText } from './evidence';
import { allRequirements } from './requirementExtractor';
import { alreadyProvided, knownCorpus, tooSimilar } from '../utils/coverage';
import { isClientLanguage } from '../utils/clientLanguage';
import { makeQuestionId } from '../utils/questionIds';
import { KNOWLEDGE_FALLBACK_NOTICE, withProcessingNotice } from '../utils/processingNotice';

export interface QuestionInput {
  request: string;
  classification: ProjectClassification;
  requirements: RequirementExtraction;
  answers: QATurn[];
  askedIds: string[];
  askedTexts?: string[];
  limit?: number;
}

const PRIORITY_ORDER: Record<Priority, number> = { Critical: 0, Important: 1, Optional: 2 };
export const INITIAL_QUESTION_LIMIT = 8;

function boundedLimit(limit?: number): number {
  return Math.max(0, Math.min(limit ?? INITIAL_QUESTION_LIMIT, INITIAL_QUESTION_LIMIT));
}

function relatedFor(text: string): string {
  if (/\bbudget\b/i.test(text)) return 'budget';
  if (/\blaunch|deadline|when do you|timeline\b/i.test(text)) return 'timeline';
  if (/\bdesign|brand|colour|color|look\b/i.test(text)) return 'design_expectations';
  if (/\bcontent|image|approval\b/i.test(text)) return 'responsibility_content';
  if (/\bpage\b/i.test(text)) return 'feature_page_count';
  if (/\bdeliverable|handover|hand over\b/i.test(text)) return 'deliverables';
  if (/\baudience|who is this for|who will use\b/i.test(text)) return 'target_audience';
  return 'scope';
}

function priorityFor(item: Requirement): Priority {
  if (['budget', 'timeline', 'objective', 'feature_page_count'].includes(item.key)) return 'Critical';
  if (item.key.startsWith('responsibility') || ['deliverables', 'constraints', 'design_expectations', 'target_audience'].includes(item.key)) {
    return 'Important';
  }
  return item.status === 'unclear' ? 'Important' : 'Optional';
}

function questionFor(item: Requirement): string | null {
  if (item.status === 'confirmed') return null;
  if (item.key === 'budget') return 'What budget range should the first version stay within?';
  if (item.key === 'timeline') return 'When does this need to be ready, and is that date fixed?';
  if (item.key === 'design_expectations') return 'What should people notice about how it looks, beyond a general word?';
  if (item.key === 'feature_page_count') return 'How many pages or sections do you need at launch?';
  if (item.key === 'responsibility_content' || item.key.startsWith('responsibility_')) return 'Who will provide the text, images, and approvals?';
  if (item.key === 'deliverables') return 'What do you need handed over when the work is finished?';
  if (item.key === 'target_audience') return 'Who is this for, and what should they be able to do?';
  if (item.key === 'objective') return 'What should this project achieve?';
  if (item.key === 'constraints') {
    const quote = evidenceText(item.evidence);
    if (item.status === 'unclear' && quote) return `The request says “${quote}”. What limit should the first version follow?`;
    return 'What limit must the first version follow?';
  }
  if (item.status === 'unclear') return `Can you confirm the detail behind “${item.label}”?`;
  return null;
}

function findingQuestions(requirements: RequirementExtraction): Question[] {
  const questions: Question[] = [];
  for (const conflict of requirements.contradictions ?? []) {
    if (conflict.resolution === 'resolved') continue;
    questions.push({
      id: makeQuestionId('Contradiction', conflict.question),
      category: conflict.category,
      text: conflict.question,
      priority: conflict.certainty === 'definite' ? 'Critical' : 'Important',
      reason: conflict.explanation,
      relatedId: conflict.id,
      answered: false
    });
  }
  const constraintConflict = (requirements.contradictions ?? []).some(
    (conflict) => conflict.resolution !== 'resolved' && conflict.category === 'Constraints'
  );
  for (const item of allRequirements(requirements)) {
    if (item.key === 'constraints' && constraintConflict) continue;
    const text = questionFor(item);
    if (!text) continue;
    questions.push({
      id: makeQuestionId(item.label, text),
      category: item.label,
      text,
      priority: priorityFor(item),
      reason: item.note || `This is ${item.status} and it affects planning.`,
      relatedId: item.key,
      answered: false
    });
  }
  return questions;
}

function selectQuestions(
  candidates: Question[],
  limit: number,
  askedIds: Set<string>,
  corpus: string,
  askedTexts: string[],
  answeredTexts: string[] = []
): Question[] {
  const seen = new Set(askedIds);
  const texts = [...askedTexts];
  const result: Question[] = [];
  const sorted = [...candidates].sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  for (const question of sorted) {
    if (!question.text.trim() || seen.has(question.id)) continue;
    if (!isClientLanguage(question.text)) continue;
    const unresolvedConflict = (question.relatedId || '').startsWith('conflict-');
    if (!unresolvedConflict && alreadyProvided(question.text, corpus)) continue;
    if (!unresolvedConflict && answeredTexts.some((text) => tooSimilar(text, question.text))) continue;
    if (texts.some((text) => tooSimilar(text, question.text))) continue;
    const slot = question.relatedId ?? '';
    if (slot && slot !== 'scope' && result.some((item) => item.relatedId === slot)) continue;
    seen.add(question.id);
    texts.push(question.text);
    result.push(question);
    if (result.length >= limit) break;
  }
  return result;
}

function confirmedKeys(requirements: RequirementExtraction): Set<string> {
  return new Set(allRequirements(requirements).filter((item) => item.status === 'confirmed').map((item) => item.key));
}

export async function generateQuestions(input: QuestionInput): Promise<Question[]> {
  const asked = new Set(input.askedIds);
  const askedTexts = [...(input.askedTexts ?? [])];
  const answeredTexts = input.answers.map((turn) => turn.question);
  const limit = boundedLimit(input.limit);
  const corpus = knownCorpus(input.request, input.answers);
  const settled = confirmedKeys(input.requirements);
  const ranked = findingQuestions(input.requirements);
  const fallback = () => selectQuestions(ranked, limit, asked, corpus, askedTexts, answeredTexts);

  if (!env.mockMode) {
    try {
      const knowledge = knowledgeForCategory(input.classification.category);
      const raw = await generateJSON<unknown>(
        systemPrompt('questions', knowledge),
        `Client request:\n"""${input.request}"""\n\nAnalysis:\n${analysisForPrompt(input.classification, input.requirements)}\n\nAlready answered:\n${conversationForPrompt([], input.answers)}\n\nAsk up to ${limit} questions about information that is still missing. Return fewer, or none, when few decisions remain. Do not ask for facts already present in the request or answers. Do not ask who the audience is when the request already names them. Include how the main activity should work for the person using it. Do not ask about technology or how the app will be built.`
      );
      const parsed = aiQuestionListSchema.parse(raw);
      const questions = parsed.questions
        .map((question) => ({
          ...question,
          id: makeQuestionId(question.category, question.text),
          relatedId: question.relatedId ?? relatedFor(question.text),
          answered: question.answered ?? false
        }))
        .filter((question) => !question.relatedId || !settled.has(question.relatedId));
      return selectQuestions([...ranked, ...questions], limit, asked, corpus, askedTexts, answeredTexts);
    } catch (error) {
      console.error('[briefready] question generation failed, using open findings:', error instanceof Error ? error.message : error);
      return withProcessingNotice(fallback(), KNOWLEDGE_FALLBACK_NOTICE);
    }
  }

  return fallback();
}
