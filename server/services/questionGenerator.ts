import { generateJSON } from '../ai/gemini';
import { env } from '../config/env';
import { knowledgeForCategory } from '../knowledge';
import { analysisForPrompt, conversationForPrompt, systemPrompt } from '../prompts/systemPrompt';
import type { QATurn, ProjectClassification, RequirementExtraction } from '../schemas/project.schema';
import { aiQuestionListSchema, type Priority, type Question } from '../schemas/question.schema';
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

function selectQuestions(
  candidates: Question[],
  limit: number,
  askedIds: Set<string>,
  corpus: string,
  askedTexts: string[]
): Question[] {
  const seen = new Set(askedIds);
  const texts = [...askedTexts];
  const result: Question[] = [];
  const sorted = [...candidates].sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  for (const question of sorted) {
    if (!question.text.trim() || seen.has(question.id)) continue;
    if (!isClientLanguage(question.text)) continue;
    if (alreadyProvided(question.text, corpus)) continue;
    if (texts.some((text) => tooSimilar(text, question.text))) continue;
    seen.add(question.id);
    texts.push(question.text);
    result.push(question);
    if (result.length >= limit) break;
  }
  return result;
}

function libraryQuestions(category: ProjectClassification['category']): Question[] {
  const knowledge = knowledgeForCategory(category);
  return knowledge.questionCategories.flatMap((group) =>
    group.questions.map((question) => ({
      id: makeQuestionId(group.name, question.text),
      category: group.name,
      text: question.text,
      priority: question.priority,
      reason: question.reason
    }))
  );
}

export async function generateQuestions(input: QuestionInput): Promise<Question[]> {
  const asked = new Set(input.askedIds);
  const askedTexts = input.askedTexts ?? [];
  const limit = input.limit ?? 12;
  const corpus = knownCorpus(input.request, input.answers);
  const fallback = () => selectQuestions(libraryQuestions(input.classification.category), limit, asked, corpus, askedTexts);

  if (!env.mockMode) {
    try {
      const knowledge = knowledgeForCategory(input.classification.category);
      const raw = await generateJSON<unknown>(
        systemPrompt('questions', knowledge),
        `Client request:\n"""${input.request}"""\n\nAnalysis:\n${analysisForPrompt(input.classification, input.requirements)}\n\nAlready answered:\n${conversationForPrompt([], input.answers)}\n\nAsk up to ${limit} questions about information that is still missing. Do not ask for facts already present in the request or answers. Include how the main activity should work for the person using it. Do not ask about technology or how the app will be built.`
      );
      const parsed = aiQuestionListSchema.parse(raw);
      const questions = parsed.questions.map((question) => ({
        ...question,
        id: makeQuestionId(question.category, question.text)
      }));
      const selected = selectQuestions(questions, limit, asked, corpus, askedTexts);
      if (selected.length > 0) return selected;
    } catch (error) {
      console.error('[briefready] question generation failed, using knowledge fallback:', error instanceof Error ? error.message : error);
      return withProcessingNotice(fallback(), KNOWLEDGE_FALLBACK_NOTICE);
    }
    return withProcessingNotice(fallback(), KNOWLEDGE_FALLBACK_NOTICE);
  }

  return fallback();
}
