import type { Brief, Classification, Question, Requirement, Requirements } from './types';

export const DEFAULT_GREETING = 'Hi! Thanks for sharing your project idea.';
export const DEFAULT_CLOSING = 'Thank you! Looking forward to your response.';

export const PLACEHOLDER =
  'We need an online store for a clothing shop in Surat, with sizes and colours, a cart, UPI payments and customer accounts. Budget is around ₹6,00,000 and we want to launch in 8 weeks.';

export const DEMO_REQUESTS = [
  { id: 'vague', label: 'Vague request', request: 'Build a modern website quickly.' },
  {
    id: 'detailed',
    label: 'Detailed request',
    request: 'Build an ecommerce website for a small fashion brand. Customers need a product catalogue with size variants, a shopping cart, online payments through Stripe and user accounts so they can track orders. We want a modern mobile-friendly design. The budget is around $8000 and we need to launch in 8 weeks. Handover includes source code.'
  },
  {
    id: 'conflict',
    label: 'Contradiction',
    request: 'We need the application to work entirely offline, but every action must require a live internet connection.'
  }
] as const;

export const SAMPLES = [
  {
    label: 'E-commerce website',
    request: 'Build an ecommerce website for a small fashion brand with a product catalogue, size variants, a shopping cart, online payments through Stripe and customer accounts. Budget $8000, launch in 8 weeks.'
  },
  {
    label: 'Food delivery app',
    request: 'We want a food delivery app for our city with restaurant menus, a cart, UPI payments and live rider tracking. Restaurants manage their own menus through an admin panel. Launch in 3 months.'
  },
  {
    label: 'School management',
    request: 'Create a school management system for a private school with 800 students. Teachers need to mark daily attendance, manage exams and results, and parents should receive SMS reminders for fees and notices. Role-based access for admin, teachers and parents.'
  },
  {
    label: 'AI chatbot',
    request: 'Build an AI chatbot that answers questions from our PDF documents using retrieval-augmented generation. It should cite sources, refuse to answer when information is missing, and include an admin evaluation dashboard.'
  },
  {
    label: 'Portfolio website',
    request: 'I need a personal portfolio website to showcase my design work and case studies, with a project gallery, about me section, testimonials and a contact form. I can provide all content myself.'
  },
  {
    label: 'Analytics dashboard',
    request: 'We need an analytics dashboard showing sales KPIs with charts and date-range filters. Data comes from our PostgreSQL database and should refresh hourly. Only managers should see revenue metrics.'
  },
  {
    label: 'Custom project',
    request: 'We run a small astronomy club and need a tool that converts telescope observation logs into printable star charts, with an upload form, brightness rules and PDF exports. It must run offline on a laptop.'
  }
];

export const VIEWS = ['input', 'analysis', 'questions', 'followups', 'brief', 'notes'] as const;

export function prettyCategory(category?: string) {
  return String(category ?? '').replace(/-/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

export function numbered(items?: string[]) {
  if (!items || items.length === 0) return 'None.';
  return items.map((item, index) => `${index + 1}. ${item}`).join('\n');
}

export function sectionText(heading: string, items?: string[]) {
  return `${heading.toUpperCase()}\n${numbered(items)}`;
}

export function evidenceQuote(evidence?: Requirement['evidence'] | string | null): string {
  if (!evidence) return '';
  return typeof evidence === 'string' ? evidence : evidence.quotation ?? '';
}

export function evidenceSource(evidence?: Requirement['evidence'] | string | null): string {
  if (!evidence || typeof evidence === 'string') return evidence ? 'original request' : '';
  return evidence.sourceType === 'answer' ? 'client answer' : 'original request';
}

export function requirementText(label: string, requirement?: Requirement) {
  const value = requirement?.value || 'Not stated yet';
  const quote = evidenceQuote(requirement?.evidence);
  return quote ? `${label}: ${value} (evidence: "${quote}")` : `${label}: ${value}`;
}

export function requirementRows(requirements: Requirements) {
  return [
    ['Target audience', requirements.targetAudience],
    ...(requirements.features || []).map((feature) => [feature.label || 'Feature', feature] as const),
    ['Deliverables', requirements.deliverables],
    ['Design expectations', requirements.designExpectations],
    ['Technical preferences', requirements.technicalPreferences],
    ['Budget', requirements.budget],
    ['Timeline', requirements.timeline],
    ['Constraints', requirements.constraints]
  ].filter((entry): entry is [string, Requirement] => Boolean(entry[1]));
}

export function statusOf(requirement: Requirement): 'confirmed' | 'unclear' | 'missing' {
  return requirement.status === 'confirmed' || requirement.status === 'unclear' || requirement.status === 'missing'
    ? requirement.status
    : 'missing';
}

export function priorityClass(priority?: string) {
  if (priority === 'Critical') return 'critical';
  if (priority === 'Important') return 'important';
  return 'optional';
}

const PRIORITY_RANK: Record<string, number> = { Critical: 0, Important: 1, Optional: 2 };

export function questionsByPriority(questions: Question[]) {
  return [...questions].sort((left, right) => (PRIORITY_RANK[left.priority || 'Optional'] ?? 3) - (PRIORITY_RANK[right.priority || 'Optional'] ?? 3));
}

export function groupQuestions(questions: Question[]) {
  const groups = new Map<string, Question[]>();
  for (const question of questionsByPriority(questions)) {
    const key = question.category || 'General';
    const list = groups.get(key);
    if (list) list.push(question);
    else groups.set(key, [question]);
  }
  return [...groups.entries()];
}

export function buildClientMessage(greeting: string, closing: string, questions: Question[]) {
  const hello = greeting.trim() || DEFAULT_GREETING;
  const bye = closing.trim() || DEFAULT_CLOSING;
  const sections = groupQuestions(questions).map(([category, items]) =>
    sectionText(category, items.map((question) => question.text))
  );
  return [hello, '', 'I\'d like to clarify a few details:', '', ...sections, '', bye].join('\n');
}

export function buildFullBrief(brief: Brief) {
  const lines = ['PROJECT BRIEF', '', 'OVERVIEW', brief.overview || 'Not available.'];
  const sections: [string, string[] | undefined][] = [
    ['Confirmed requirements', brief.confirmedRequirements],
    ['Unclear requirements', brief.unclearRequirements],
    ['Missing requirements', brief.missingRequirements],
    ['Deliverables', brief.deliverables],
    ['Acceptance criteria (proposed)', brief.acceptanceCriteria],
    ['Remaining questions', brief.remainingQuestions],
    ['Potential risks', brief.risks],
    ['AI suggestions, not client facts', brief.suggestions]
  ];
  for (const [heading, items] of sections) lines.push('', sectionText(heading, items));
  return lines.join('\n');
}

export function buildProjectSummary(classification: Classification | null, requirements: Requirements, questions: Question[]) {
  const lines = [
    'PROJECT SUMMARY',
    `Project type: ${prettyCategory(classification?.category)}`,
    `Objective: ${requirements.objective?.value || 'Not stated'}`,
    ''
  ];
  const rows = [requirements.objective, ...requirementRows(requirements).map(([, requirement]) => requirement)];
  for (const status of ['confirmed', 'unclear', 'missing'] as const) {
    const items = rows
      .filter((requirement): requirement is Requirement => Boolean(requirement && requirement.status === status))
      .map((requirement) => requirement.value || requirement.label || '');
    lines.push(sectionText(`${status} requirements`, items), '');
  }
  lines.push(sectionText('Questions', questions.map((question) => question.text)));
  return lines.join('\n');
}
