export type Accent = 'blue' | 'green' | 'orange';
export type Mode = 'light' | 'dark';
export type ViewName = 'input' | 'analysis' | 'questions' | 'followups' | 'brief' | 'notes';

export type RequirementStatus = 'confirmed' | 'unclear' | 'missing';

export type Evidence = {
  sourceType?: 'request' | 'answer';
  quotation?: string;
  sourceId?: string | null;
  start?: number | null;
  end?: number | null;
};

export type Contradiction = {
  id: string;
  category?: string;
  certainty?: 'definite' | 'potential';
  severity?: string;
  description?: string;
  firstQuotation?: string;
  secondQuotation?: string;
  explanation?: string;
  question?: string;
  resolution?: 'unresolved' | 'resolved';
};

export type Requirement = {
  key?: string;
  label?: string;
  value?: string;
  status?: string;
  evidence?: Evidence | string | null;
  note?: string;
};

export type Requirements = {
  objective?: Requirement;
  targetAudience?: Requirement;
  features?: Requirement[];
  deliverables?: Requirement;
  designExpectations?: Requirement;
  technicalPreferences?: Requirement;
  budget?: Requirement;
  timeline?: Requirement;
  constraints?: Requirement;
  contradictions?: Contradiction[];
};

export type Classification = {
  category?: string;
  confidence?: number;
  rationale?: string;
};

export type Question = {
  id: string;
  category?: string;
  priority?: string;
  text: string;
  reason?: string;
  relatedId?: string | null;
  answered?: boolean;
};

export type Ambiguity = {
  id: string;
  label: string;
  category?: string;
  quotation: string;
  reason: string;
  question?: string;
  evidence?: Evidence | null;
};

export type ChecklistItem = {
  id: string;
  description: string;
  evidence?: Evidence | null;
  state?: 'confirmed' | 'needs-confirmation';
};

export type DraftBrief = {
  title?: string;
  overview?: string;
  objective?: string;
  confirmedScope?: string[];
  confirmedFeatures?: string[];
  deliverables?: string[];
  constraints?: string;
  responsibilities?: string[];
  timeline?: string;
  budget?: string;
  acceptanceCriteria?: string[];
};

export type Brief = {
  overview?: string;
  confirmedRequirements?: string[];
  unclearRequirements?: string[];
  missingRequirements?: string[];
  deliverables?: string[];
  acceptanceCriteria?: string[];
  remainingQuestions?: string[];
  risks?: string[];
  suggestions?: string[];
  conflicts?: string[];
  contradictions?: string[];
  vagueWording?: string[];
};

export type Health = {
  status?: string;
  mode?: string;
  model?: string | null;
};
