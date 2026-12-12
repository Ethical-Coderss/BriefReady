import { Router } from 'express';
import { z } from 'zod';
import { generateBrief } from '../services/briefGenerator';
import { assembleDraft, reviewProject } from '../services/reviewOrchestrator';
import { reviewResponseSchema } from '../schemas/review.schema';
import { allRequirements, extractRequirements } from '../services/requirementExtractor';
import { generateFollowUps } from '../services/followUpGenerator';
import { generateQuestions } from '../services/questionGenerator';
import { classifyProject } from '../services/projectClassifier';
import type { ProjectSession, QATurn } from '../schemas/project.schema';
import type { Question } from '../schemas/question.schema';
import { env } from '../config/env';
import { asyncHandler, ValidationError } from '../utils/errorHandler';
import { readProcessingNotice } from '../utils/processingNotice';
import {
  awaitSessionWriteGate,
  createSession,
  currentRevision,
  deleteSession,
  getSession,
  saveSession,
  withSessionLock
} from '../utils/sessionStore';

export const projectRoutes = Router();

function parseBody<T>(schema: z.ZodType<T>, value: unknown): T {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
      .join('; ');
    throw new ValidationError(`Invalid request — ${details}`);
  }
  return result.data;
}

function remember(session: ProjectSession, questions: Question[]): Question[] {
  const known = new Set(session.askedQuestions.map((question) => question.id));
  const fresh = questions.filter((question) => !known.has(question.id));
  session.askedQuestions.push(...fresh);
  return fresh;
}

const sessionIdSchema = z.string().trim().min(1).max(80);
const questionIdSchema = z.string().trim().min(1).max(200);

function responseMeta(value?: object): { mode: 'mock' | 'live'; source: 'deterministic' | 'model' | 'library-fallback'; notice?: string } {
  const notice = value ? readProcessingNotice(value) : undefined;
  const source = notice ? 'library-fallback' : env.mockMode ? 'deterministic' : 'model';
  return {
    mode: env.mockMode ? 'mock' : 'live',
    source,
    ...(notice ? { notice } : {})
  };
}

async function mutateSession<T>(
  sessionId: string,
  work: (session: ProjectSession) => Promise<T>
): Promise<{ saved: ProjectSession; value: T }> {
  return withSessionLock(sessionId, async () => {
    const session = getSession(sessionId);
    const revision = currentRevision(sessionId);
    const value = await work(session);
    await awaitSessionWriteGate(sessionId);
    return { saved: saveSession(session, revision), value };
  });
}

async function recordAnswer(
  session: ProjectSession,
  questionId: string,
  answer: string
): Promise<{ turn: QATurn; replaced: boolean; removedQuestionIds: string[] }> {
  const question = session.askedQuestions.find((item) => item.id === questionId);
  if (!question) {
    throw new ValidationError(`Question "${questionId}" was not asked in this session. Call /questions first.`);
  }
  const turn: QATurn = { questionId, question: question.text, answer };
  const existing = session.answers.findIndex((item) => item.questionId === questionId);
  const replaced = existing >= 0;
  if (replaced) session.answers[existing] = turn;
  else session.answers.push(turn);

  const removedQuestionIds: string[] = [];
  if (replaced) {
    session.askedQuestions = session.askedQuestions.filter((item) => {
      if (item.id === questionId) return true;
      if (item.category !== 'Follow-up') return true;
      if (session.answers.some((saved) => saved.questionId === item.id)) return true;
      removedQuestionIds.push(item.id);
      return false;
    });
  }

  if (session.classification) {
    session.requirements = await extractRequirements(session.originalRequest, session.classification, session.answers);
  }
  session.brief = null;
  return { turn, replaced, removedQuestionIds };
}

function answerSettled(session: ProjectSession, questionId: string): boolean {
  const question = session.askedQuestions.find((item) => item.id === questionId);
  if (!question?.relatedId || !session.requirements) return true;
  const conflict = session.requirements.contradictions?.find((item) => item.id === question.relatedId);
  if (conflict) return conflict.resolution === 'resolved';
  const requirement = allRequirements(session.requirements).find((item) => item.key === question.relatedId);
  if (requirement) return requirement.status === 'confirmed';
  return true;
}

function reviewPack(session: ProjectSession) {
  if (!session.classification || !session.requirements) return null;
  const assembled = assembleDraft(session.originalRequest, session.classification, session.requirements);
  return {
    originalRequest: session.originalRequest,
    draft: assembled.draft,
    checklist: assembled.checklist,
    suggestions: assembled.suggestions,
    confirmed: assembled.confirmed,
    unclear: assembled.unclear,
    missing: assembled.missing,
    contradictions: assembled.contradictions,
    ambiguities: assembled.ambiguities
  };
}

const analyseSchema = z.object({
  request: z.string().trim().min(10, 'please describe the project in at least 10 characters').max(20_000),
  sessionId: sessionIdSchema.optional()
});

projectRoutes.post(
  '/analyse',
  asyncHandler(async (req, res) => {
    const { request, sessionId } = parseBody(analyseSchema, req.body);
    const classification = await classifyProject(request);
    const requirements = await extractRequirements(request, classification);

    const session = sessionId
      ? (await mutateSession(sessionId, async (existing) => {
          existing.originalRequest = request;
          existing.classification = classification;
          existing.requirements = requirements;
          existing.askedQuestions = [];
          existing.answers = [];
          existing.brief = null;
        })).saved
      : createSession(request, classification, requirements);

    res.json({
      sessionId: session.id,
      classification,
      requirements,
      meta: responseMeta()
    });
  })
);

const questionsSchema = z.object({
  sessionId: sessionIdSchema,
  limit: z.number().int().min(1).max(30).optional()
});

projectRoutes.post(
  '/questions',
  asyncHandler(async (req, res) => {
    const { sessionId, limit } = parseBody(questionsSchema, req.body);
    const { value: questions } = await mutateSession(sessionId, async (session) => {
      if (!session.classification || !session.requirements) {
        throw new ValidationError('Session has no analysis. Call /analyse first.');
      }
      const generated = await generateQuestions({
        request: session.originalRequest,
        classification: session.classification,
        requirements: session.requirements,
        answers: session.answers,
        askedIds: session.askedQuestions.map((question) => question.id),
        askedTexts: session.askedQuestions.map((question) => question.text),
        limit
      });
      remember(session, generated);
      return generated;
    });
    res.json({ sessionId, questions, meta: responseMeta(questions) });
  })
);

const answerSchema = z.object({
  sessionId: sessionIdSchema,
  questionId: questionIdSchema,
  answer: z.string().trim().min(1, 'answer cannot be empty').max(5_000)
});

projectRoutes.post(
  '/answer',
  asyncHandler(async (req, res) => {
    const { sessionId, questionId, answer } = parseBody(answerSchema, req.body);
    const { saved, value: recorded } = await mutateSession(sessionId, async (session) => {
      const result = await recordAnswer(session, questionId, answer);
      const settledAnswers = session.answers.filter((item) => answerSettled(session, item.questionId));
      const questions = session.classification && session.requirements
        ? await generateQuestions({
          request: session.originalRequest,
          classification: session.classification,
          requirements: session.requirements,
          answers: session.answers,
          askedIds: settledAnswers.map((item) => item.questionId),
          askedTexts: settledAnswers.map((item) => item.question),
          limit: 8
        })
        : [];
      remember(session, questions);
      return { ...result, questions };
    });
    const pack = reviewPack(saved);
    res.json({
      sessionId,
      answer: recorded.turn,
      replaced: recorded.replaced,
      removedQuestionIds: recorded.removedQuestionIds,
      questions: recorded.questions,
      requirements: saved.requirements,
      answeredQuestionIds: [...new Set(saved.answers.map((item) => item.questionId))],
      ...(pack ?? {}),
      meta: responseMeta()
    });
  })
);

const followUpSchema = z
  .object({
    sessionId: sessionIdSchema,
    questionId: questionIdSchema.optional(),
    answer: z.string().trim().min(1).max(5_000).optional()
  })
  .refine((data) => (data.questionId && data.answer) || (!data.questionId && !data.answer), {
    message: 'questionId and answer must be provided together'
  });

projectRoutes.post(
  '/follow-up',
  asyncHandler(async (req, res) => {
    const { sessionId, questionId, answer } = parseBody(followUpSchema, req.body);
    const { saved, value: questions } = await mutateSession(sessionId, async (session) => {
      if (questionId && answer) await recordAnswer(session, questionId, answer);
      const generated = await generateFollowUps(session);
      remember(session, generated);
      return generated;
    });
    res.json({ sessionId, questions, requirements: saved.requirements, meta: responseMeta(questions) });
  })
);

const briefSchema = z.object({ sessionId: sessionIdSchema });

projectRoutes.post(
  '/brief',
  asyncHandler(async (req, res) => {
    const { sessionId } = parseBody(briefSchema, req.body);
    const { saved, value: brief } = await mutateSession(sessionId, async (session) => {
      const generated = await generateBrief(session);
      session.brief = generated;
      return generated;
    });
    const draftPack = reviewPack(saved);
    res.json({
      sessionId,
      brief,
      ...(draftPack ? { draft: draftPack.draft, checklist: draftPack.checklist, suggestions: draftPack.suggestions } : {}),
      meta: responseMeta(brief)
    });
  })
);

const reviewSchema = z.object({
  request: z.string().trim().min(10, 'please describe the project in at least 10 characters').max(20_000),
  sessionId: sessionIdSchema.optional()
});

projectRoutes.post(
  '/review',
  asyncHandler(async (req, res) => {
    const { request, sessionId } = parseBody(reviewSchema, req.body);
    const review = await reviewProject(request);
    const session = sessionId
      ? (await mutateSession(sessionId, async (existing) => {
          existing.originalRequest = request;
          existing.classification = review.classification;
          existing.requirements = review.requirements;
          existing.askedQuestions = review.questions;
          existing.answers = [];
          existing.brief = null;
        })).saved
      : createSession(request, review.classification, review.requirements);

    if (!sessionId) {
      await mutateSession(session.id, async (existing) => {
        existing.askedQuestions = review.questions;
      });
    }

    const body = reviewResponseSchema.parse({
      ...review,
      sessionId: session.id
    });
    res.json(body);
  })
);

const resetSchema = z.object({ sessionId: sessionIdSchema });

projectRoutes.post(
  '/reset',
  asyncHandler(async (req, res) => {
    const { sessionId } = parseBody(resetSchema, req.body);
    const existed = await withSessionLock(sessionId, async () => deleteSession(sessionId));
    res.json({ cleared: true, existed, meta: responseMeta() });
  })
);
