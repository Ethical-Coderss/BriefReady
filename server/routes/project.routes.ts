import { Router } from 'express';
import { z } from 'zod';
import { generateBrief } from '../services/briefGenerator';
import { extractRequirements } from '../services/requirementExtractor';
import { generateFollowUps } from '../services/followUpGenerator';
import { generateQuestions } from '../services/questionGenerator';
import { classifyProject } from '../services/projectClassifier';
import type { ProjectSession, QATurn } from '../schemas/project.schema';
import type { Question } from '../schemas/question.schema';
import { asyncHandler, ValidationError } from '../utils/errorHandler';
import { readProcessingNotice } from '../utils/processingNotice';
import { createSession, getSession, saveSession } from '../utils/sessionStore';

export const projectRoutes = Router();

function parseBody<T>(schema: z.ZodType<T>, value: unknown): T {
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

function metaFor(value: object): { notice: string } | undefined {
  const notice = readProcessingNotice(value);
  return notice ? { notice } : undefined;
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
      ? saveSession({
          ...getSession(sessionId),
          originalRequest: request,
          classification,
          requirements,
          askedQuestions: [],
          answers: [],
          brief: null
        })
      : createSession(request, classification, requirements);

    res.json({ sessionId: session.id, classification, requirements });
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
    const session = getSession(sessionId);
    if (!session.classification || !session.requirements) {
      throw new ValidationError('Session has no analysis. Call /analyse first.');
    }
    const questions = await generateQuestions({
      request: session.originalRequest,
      classification: session.classification,
      requirements: session.requirements,
      answers: session.answers,
      askedIds: session.askedQuestions.map((question) => question.id),
      askedTexts: session.askedQuestions.map((question) => question.text),
      limit
    });
    remember(session, questions);
    saveSession(session);
    const meta = metaFor(questions);
    res.json({ sessionId, questions, ...(meta ? { meta } : {}) });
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
    const session = getSession(sessionId);
    const recorded = await recordAnswer(session, questionId, answer);
    saveSession(session);
    res.json({
      sessionId,
      answer: recorded.turn,
      replaced: recorded.replaced,
      removedQuestionIds: recorded.removedQuestionIds,
      requirements: session.requirements,
      answeredQuestionIds: [...new Set(session.answers.map((item) => item.questionId))]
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
    const session = getSession(sessionId);
    if (questionId && answer) await recordAnswer(session, questionId, answer);

    const questions = await generateFollowUps(session);
    remember(session, questions);
    saveSession(session);
    const meta = metaFor(questions);
    res.json({ sessionId, questions, requirements: session.requirements, ...(meta ? { meta } : {}) });
  })
);

const briefSchema = z.object({ sessionId: sessionIdSchema });

projectRoutes.post(
  '/brief',
  asyncHandler(async (req, res) => {
    const { sessionId } = parseBody(briefSchema, req.body);
    const session = getSession(sessionId);
    const brief = await generateBrief(session);
    session.brief = brief;
    saveSession(session);
    const meta = metaFor(brief);
    res.json({ sessionId, brief, ...(meta ? { meta } : {}) });
  })
);
