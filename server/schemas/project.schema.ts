import { z } from 'zod';
import { questionSchema } from './question.schema';
import { briefSchema } from './brief.schema';

export const projectCategorySchema = z.enum([
  'website',
  'ecommerce',
  'mobile-app',
  'ai-ml',
  'dashboard',
  'portfolio',
  'business-software',
  'landing-page',
  'food-delivery',
  'education-management',
  'custom'
]);
export type ProjectCategory = z.infer<typeof projectCategorySchema>;

export const requirementStatusSchema = z.enum(['confirmed', 'unclear', 'missing']);
export type RequirementStatus = z.infer<typeof requirementStatusSchema>;

export const requirementSchema = z.object({
  key: z.string(),
  label: z.string(),
  status: requirementStatusSchema,
  value: z.string().nullable().default(null),
  evidence: z.string().nullable().default(null),
  // Models often send null for an empty note. Default only fills in a missing key.
  note: z.string().nullish().transform((value) => value ?? '')
});
export type Requirement = z.infer<typeof requirementSchema>;

function asRequirementList(value: unknown): unknown[] {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if ('status' in record || 'key' in record || 'label' in record) return [record];
    return Object.values(record);
  }
  return [];
}

export const requirementExtractionSchema = z.object({
  objective: requirementSchema,
  targetAudience: requirementSchema,
  features: z.preprocess(asRequirementList, z.array(requirementSchema)),
  deliverables: requirementSchema,
  designExpectations: requirementSchema,
  technicalPreferences: requirementSchema,
  budget: requirementSchema,
  timeline: requirementSchema,
  constraints: requirementSchema
});
export type RequirementExtraction = z.infer<typeof requirementExtractionSchema>;

export const classificationSchema = z.object({
  category: projectCategorySchema,
  confidence: z.number().min(0).max(1).default(0.5),
  rationale: z.string().default(''),
  signals: z.array(z.string()).default([]),
  knowledgeId: z.string().default('custom-project')
});
export type ProjectClassification = z.infer<typeof classificationSchema>;

export const qaTurnSchema = z.object({
  questionId: z.string(),
  question: z.string(),
  answer: z.string()
});
export type QATurn = z.infer<typeof qaTurnSchema>;

export const sessionSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  originalRequest: z.string(),
  classification: classificationSchema.nullable().default(null),
  requirements: requirementExtractionSchema.nullable().default(null),
  askedQuestions: z.array(questionSchema).default([]),
  answers: z.array(qaTurnSchema).default([]),
  brief: briefSchema.nullable().default(null)
});
export type ProjectSession = z.infer<typeof sessionSchema>;
