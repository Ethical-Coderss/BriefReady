import { z } from 'zod';
import { evidenceSchema, classificationSchema, contradictionSchema, requirementExtractionSchema, requirementSchema, requirementStatusSchema } from './project.schema';
import { questionSchema } from './question.schema';

export const TO_BE_CONFIRMED = 'To be confirmed';

export const ambiguitySchema = z.object({
  id: z.string(),
  label: z.string(),
  category: z.string().default(''),
  quotation: z.string(),
  reason: z.string(),
  question: z.string().default(''),
  evidence: evidenceSchema.nullable().default(null)
});
export type AmbiguityFinding = z.infer<typeof ambiguitySchema>;

export const checklistItemSchema = z.object({
  id: z.string(),
  description: z.string(),
  evidence: evidenceSchema.nullable(),
  state: z.enum(['confirmed', 'needs-confirmation'])
});
export type ChecklistItem = z.infer<typeof checklistItemSchema>;

export const draftBriefSchema = z.object({
  title: z.string(),
  overview: z.string(),
  objective: z.string(),
  confirmedScope: z.array(z.string()),
  confirmedFeatures: z.array(z.string()),
  deliverables: z.array(z.string()),
  constraints: z.string(),
  responsibilities: z.array(z.string()),
  timeline: z.string(),
  budget: z.string(),
  acceptanceCriteria: z.array(z.string())
});
export type DraftBrief = z.infer<typeof draftBriefSchema>;

export const validatedEvidenceSchema = z.object({
  findingId: z.string(),
  label: z.string(),
  status: requirementStatusSchema,
  evidence: evidenceSchema
});

export const reviewStepSchema = z.object({
  name: z.enum(['classify', 'extract', 'questions', 'draft']),
  source: z.enum(['deterministic', 'model', 'library-fallback'])
});

export const reviewMetaSchema = z.object({
  mode: z.enum(['mock', 'live']),
  source: z.enum(['deterministic', 'model', 'library-fallback']),
  notice: z.string().optional(),
  modelCalls: z.number().int().nonnegative(),
  steps: z.array(reviewStepSchema),
  parallel: z.array(z.string())
});

export const reviewResponseSchema = z.object({
  sessionId: z.string(),
  originalRequest: z.string(),
  classification: classificationSchema,
  confirmed: z.array(requirementSchema),
  unclear: z.array(requirementSchema),
  missing: z.array(requirementSchema),
  requirements: requirementExtractionSchema,
  evidence: z.array(validatedEvidenceSchema),
  ambiguities: z.array(ambiguitySchema),
  contradictions: z.array(contradictionSchema),
  draft: draftBriefSchema,
  checklist: z.array(checklistItemSchema),
  questions: z.array(questionSchema),
  suggestions: z.array(z.string()),
  meta: reviewMetaSchema
});
export type ReviewResponse = z.infer<typeof reviewResponseSchema>;
