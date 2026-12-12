import { generateJSON } from '../ai/gemini';
import { env } from '../config/env';
import { knowledgeForCategory, type FollowUpRule } from '../knowledge';
import { conversationForPrompt, systemPrompt } from '../prompts/systemPrompt';
import type { ProjectSession, QATurn } from '../schemas/project.schema';
import { aiQuestionListSchema, type Priority, type Question } from '../schemas/question.schema';
import { latestAnswers } from '../utils/answers';
import { alreadyProvided, knownCorpus, significantTokens, tooSimilar } from '../utils/coverage';
import { isClientLanguage } from '../utils/clientLanguage';
import { makeQuestionId } from '../utils/questionIds';
import { KNOWLEDGE_FALLBACK_NOTICE, withProcessingNotice } from '../utils/processingNotice';
import { clip } from '../utils/text';

const PRIORITY_ORDER: Record<Priority, number> = { Critical: 0, Important: 1, Optional: 2 };

function containsAny(text: string, keywords: string[]): boolean {
  return keywords.some((keyword) => {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
  });
}

function buildQuestion(rule: FollowUpRule): Question {
  return {
    id: makeQuestionId('Follow-up', rule.question),
    category: 'Follow-up',
    text: rule.question,
    priority: rule.priority,
    reason: rule.reason,
    relatedId: null,
    answered: false
  };
}

/** Do not ask "which providers?" after the client already named two of them. */
function alreadyCovered(rule: FollowUpRule, answers: ProjectSession['answers']): boolean {
  const answerText = answers.map((turn) => turn.answer.toLowerCase()).join(' ');
  const tokens: string[] = rule.question.toLowerCase().match(/[a-z]+/g) ?? [];
  const providers = ['google', 'email', 'phone', 'apple', 'facebook'].filter(
    (word) => tokens.includes(word) && answerText.includes(word)
  );
  return providers.length >= 2;
}

function relatesToAnswers(text: string, answers: QATurn[]): boolean {
  const tokens = significantTokens(text);
  return answers.some((turn) => {
    const other = significantTokens(`${turn.question} ${turn.answer}`);
    let shared = 0;
    for (const token of tokens) if (other.has(token)) shared += 1;
    return shared >= 2;
  });
}

function keepFresh(questions: Question[], session: ProjectSession): Question[] {
  const asked = new Set(session.askedQuestions.map((question) => question.id));
  const askedTexts = session.askedQuestions.map((question) => question.text);
  const corpus = knownCorpus(session.originalRequest, session.answers);
  const selected: Question[] = [];
  const texts = [...askedTexts];
  for (const question of [...questions].sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])) {
    if (!question.text.trim() || asked.has(question.id) || selected.some((item) => item.id === question.id)) continue;
    if (!isClientLanguage(question.text)) continue;
    if (alreadyProvided(question.text, corpus)) continue;
    if (texts.some((text) => tooSimilar(text, question.text))) continue;
    texts.push(question.text);
    selected.push(question);
  }
  return selected.slice(0, 4);
}

function tiedToLatestAnswer(session: ProjectSession): Question[] {
  const latest = session.answers[session.answers.length - 1];
  if (!latest) return [];
  const text = `You answered "${clip(latest.answer, 70)}" for "${clip(latest.question, 90)}". What extra detail would make that specific enough to plan?`;
  const question: Question = {
    id: makeQuestionId('Follow-up', text),
    category: 'Follow-up',
    text,
    priority: 'Important',
    reason: 'The last answer needs a more specific detail before it can shape the brief.',
    relatedId: latest.questionId,
    answered: false
  };
  const asked = new Set(session.askedQuestions.map((item) => item.id));
  if (asked.has(question.id) || !isClientLanguage(question.text)) return [];
  return [question];
}

/** Rules turn a concrete earlier answer into the next logical question. */
function mockFollowUps(session: ProjectSession): Question[] {
  const knowledge = knowledgeForCategory(session.classification?.category ?? 'custom');
  const results: Question[] = [];
  for (const conflict of session.requirements?.contradictions ?? []) {
    if (conflict.resolution === 'resolved') continue;
    results.push({
      id: makeQuestionId('Contradiction', conflict.question),
      category: 'Follow-up',
      text: conflict.question,
      priority: conflict.certainty === 'definite' ? 'Critical' : 'Important',
      reason: conflict.explanation,
      relatedId: conflict.id,
      answered: false
    });
  }

  for (const rule of knowledge.followUpRules) {
    const triggered = session.answers.some(
      (turn) =>
        (rule.afterQuestionKeywords.length === 0 || containsAny(turn.question, rule.afterQuestionKeywords)) &&
        containsAny(turn.answer, rule.answerKeywords)
    );
    if (triggered && !alreadyCovered(rule, session.answers)) {
      const question = buildQuestion(rule);
      if (!results.some((item) => item.id === question.id)) results.push(question);
    }
  }

  const fresh = keepFresh(results, session);
  if (fresh.length > 0) return fresh;

  const library = knowledge.questionCategories.flatMap((group) =>
    group.questions.map((question) => ({
      id: makeQuestionId('Follow-up', question.text),
      category: 'Follow-up',
      text: question.text,
      priority: question.priority,
      reason: question.reason,
      relatedId: null,
      answered: false
    }))
  );
  const related = keepFresh(library, session).filter((question) => relatesToAnswers(question.text, session.answers));
  if (related.length > 0) return related.slice(0, 4);
  return tiedToLatestAnswer(session);
}

export async function generateFollowUps(session: ProjectSession): Promise<Question[]> {
  const current: ProjectSession = { ...session, answers: latestAnswers(session.answers) };
  if (!env.mockMode) {
    try {
      const knowledge = knowledgeForCategory(current.classification?.category ?? 'custom');
      const raw = await generateJSON<unknown>(
        systemPrompt('followup', knowledge),
        `Original client request:\n"""${current.originalRequest}"""\n\nConversation so far:\n${conversationForPrompt(current.askedQuestions, current.answers)}\n\nGenerate 1-4 follow-up questions. Each must build on a specific answer already given. Do not repeat an asked question or ask for something the client already stated.`
      );
      const parsed = aiQuestionListSchema.parse(raw);
      const questions = parsed.questions.map((question) => ({
        ...question,
        id: makeQuestionId(question.category, question.text),
        category: question.category || 'Follow-up',
        relatedId: question.relatedId ?? null,
        answered: question.answered ?? false
      }));
      const related = keepFresh(questions, current).filter((question) => relatesToAnswers(question.text, current.answers));
      if (related.length > 0) return related;
    } catch (error) {
      console.error('[briefready] follow-up generation failed, using knowledge fallback:', error instanceof Error ? error.message : error);
      return withProcessingNotice(mockFollowUps(current), KNOWLEDGE_FALLBACK_NOTICE);
    }
    return withProcessingNotice(mockFollowUps(current), KNOWLEDGE_FALLBACK_NOTICE);
  }

  return mockFollowUps(current);
}
