export type Accent = 'blue' | 'green' | 'orange';
export type Mode = 'light' | 'dark';
export type ViewName = 'input' | 'analysis' | 'questions' | 'followups' | 'brief' | 'notes';

export type RequirementStatus = 'confirmed' | 'unclear' | 'missing';

export type Requirement = {
  label?: string;
  value?: string;
  status?: string;
  evidence?: string;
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
};

export type Health = {
  status?: string;
  mode?: string;
  model?: string | null;
};
