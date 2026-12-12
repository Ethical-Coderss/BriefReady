export const TO_BE_CONFIRMED = 'To be confirmed';

export type Provenance = 'client-request' | 'client-answer' | 'user' | 'suggestion' | 'unresolved';

export type BriefItem = {
  id: string;
  text: string;
  provenance: Provenance;
  edited: boolean;
  sourceKey: string | null;
  baselineText: string;
  baselineProvenance: Provenance;
};

export type ScalarSection = 'title' | 'overview' | 'objective' | 'constraints' | 'budget' | 'timeline';
export type ListSection = 'scope' | 'features' | 'deliverables' | 'responsibilities' | 'acceptanceCriteria';

export type BriefDocument = {
  title: BriefItem;
  overview: BriefItem;
  objective: BriefItem;
  scope: BriefItem[];
  features: BriefItem[];
  deliverables: BriefItem[];
  responsibilities: BriefItem[];
  constraints: BriefItem;
  budget: BriefItem;
  timeline: BriefItem;
  acceptanceCriteria: BriefItem[];
  suggestions: string[];
  /** List rows the user removed. A later review must not put those rows back. */
  dismissedBriefKeys: string[];
  /** Checklist rows the user removed. */
  dismissedChecklistIds: string[];
};

export type ChecklistEntry = {
  id: string;
  description: string;
  provenance: Provenance;
  confirmation: 'confirmed' | 'needs-confirmation';
  reviewed: boolean;
  evidenceQuote: string;
  edited: boolean;
  userAdded: boolean;
  baselineDescription: string;
  baselineConfirmation: 'confirmed' | 'needs-confirmation';
  baselineProvenance: Provenance;
};

export type Fact = {
  key?: string;
  label?: string;
  value?: string | null;
  status?: string;
  sourceType?: 'request' | 'answer' | null;
  quotation?: string | null;
};

export type DraftInput = {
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

export type ChecklistInput = {
  id: string;
  description: string;
  state?: 'confirmed' | 'needs-confirmation';
  quotation?: string | null;
  sourceType?: 'request' | 'answer' | null;
};

export type MergeConflict = {
  id: string;
  section: string;
  label: string;
  kept: string;
  incoming: string;
  kind: 'brief' | 'checklist';
};

const SCALAR_KEYS: ScalarSection[] = ['title', 'overview', 'objective', 'constraints', 'budget', 'timeline'];
const LIST_KEYS: ListSection[] = ['scope', 'features', 'deliverables', 'responsibilities', 'acceptanceCriteria'];

const SECTION_LABEL: Record<ScalarSection | ListSection, string> = {
  title: 'Project title',
  overview: 'Overview',
  objective: 'Objective',
  scope: 'Scope',
  features: 'Features',
  deliverables: 'Deliverables',
  responsibilities: 'Responsibilities',
  constraints: 'Constraints',
  budget: 'Budget',
  timeline: 'Timeline',
  acceptanceCriteria: 'Acceptance criteria'
};

export function provenanceLabel(item: { provenance: Provenance; sourceKey?: string | null }): string {
  if (item.provenance === 'suggestion' && item.sourceKey === 'overview') return 'Generated summary';
  if (item.provenance === 'client-request') return 'Client request';
  if (item.provenance === 'client-answer') return 'Client answer';
  if (item.provenance === 'user') return 'Your edit';
  if (item.provenance === 'suggestion') return 'Suggestion';
  return 'To be confirmed';
}

export function shouldApplyResponse(
  startedSession: string | null,
  currentSession: string | null,
  startedEpoch: number,
  currentEpoch: number
): boolean {
  return startedEpoch === currentEpoch && startedSession === currentSession;
}

function clean(value?: string | null): string {
  const text = (value || '').trim();
  return text || TO_BE_CONFIRMED;
}

function makeItem(id: string, text: string, provenance: Provenance, sourceKey: string | null): BriefItem {
  const shown = clean(text);
  return {
    id,
    text: shown,
    provenance: shown === TO_BE_CONFIRMED ? 'unresolved' : provenance,
    edited: false,
    sourceKey,
    baselineText: shown,
    baselineProvenance: shown === TO_BE_CONFIRMED ? 'unresolved' : provenance
  };
}

function factProvenance(fact: Fact | undefined): Provenance {
  if (!fact || fact.status === 'missing' || fact.status === 'unclear') return 'unresolved';
  if (fact.sourceType === 'answer') return 'client-answer';
  if (fact.status === 'confirmed') return 'client-request';
  return 'unresolved';
}

function byKey(facts: Fact[], key: string): Fact | undefined {
  return facts.find((fact) => fact.key === key);
}

function listOrPending(values: string[] | undefined, section: ListSection, provenanceFor: (text: string, index: number) => { provenance: Provenance; sourceKey: string | null }): BriefItem[] {
  const rows = (values || []).map((value) => value.trim()).filter(Boolean);
  const source = rows.length > 0 ? rows : [TO_BE_CONFIRMED];
  return source.map((text, index) => {
    const meta = text === TO_BE_CONFIRMED ? { provenance: 'unresolved' as const, sourceKey: null } : provenanceFor(text, index);
    return makeItem(`${section}:${meta.sourceKey || index}`, text, meta.provenance, meta.sourceKey);
  });
}

export function documentFromReview(input: { draft: DraftInput; facts?: Fact[]; suggestions?: string[] }): BriefDocument {
  const facts = input.facts || [];
  const draft = input.draft;
  const objectiveFact = byKey(facts, 'objective');
  const budgetFact = byKey(facts, 'budget');
  const timelineFact = byKey(facts, 'timeline');
  const constraintFact = byKey(facts, 'constraints');
  const deliverableFact = byKey(facts, 'deliverables');

  return {
    title: makeItem('title', draft.title || TO_BE_CONFIRMED, 'unresolved', 'title'),
    overview: makeItem('overview', draft.overview || TO_BE_CONFIRMED, 'suggestion', 'overview'),
    objective: makeItem('objective', draft.objective || TO_BE_CONFIRMED, factProvenance(objectiveFact), 'objective'),
    constraints: makeItem('constraints', draft.constraints || TO_BE_CONFIRMED, factProvenance(constraintFact), 'constraints'),
    budget: makeItem('budget', draft.budget || TO_BE_CONFIRMED, factProvenance(budgetFact), 'budget'),
    timeline: makeItem('timeline', draft.timeline || TO_BE_CONFIRMED, factProvenance(timelineFact), 'timeline'),
    scope: listOrPending(draft.confirmedScope, 'scope', (text) => {
      const fact = facts.find((item) => item.label && text === `${item.label}: ${item.value || ''}`.trim());
      return { provenance: factProvenance(fact), sourceKey: fact?.key || null };
    }),
    features: listOrPending(draft.confirmedFeatures, 'features', (text) => {
      const fact = facts.find((item) => item.key?.startsWith('feature_') && (item.value || '').trim() === text);
      return { provenance: fact ? factProvenance(fact) : 'client-request', sourceKey: fact?.key || null };
    }),
    deliverables: listOrPending(draft.deliverables, 'deliverables', (text) => ({
      provenance: (deliverableFact?.value || '').trim() === text ? factProvenance(deliverableFact) : 'unresolved',
      sourceKey: deliverableFact?.key || 'deliverables'
    })),
    responsibilities: listOrPending(draft.responsibilities, 'responsibilities', (text) => {
      const fact = facts.find((item) => item.key?.startsWith('responsibility_') && (item.value || '').trim() === text);
      return { provenance: factProvenance(fact), sourceKey: fact?.key || null };
    }),
    acceptanceCriteria: listOrPending(draft.acceptanceCriteria, 'acceptanceCriteria', (text) => ({
      provenance: text === TO_BE_CONFIRMED ? 'unresolved' : 'client-request',
      sourceKey: text === TO_BE_CONFIRMED ? null : `acceptance:${text}`
    })),
    suggestions: [...(input.suggestions || [])],
    dismissedBriefKeys: [],
    dismissedChecklistIds: []
  };
}

export function checklistFromInput(items: ChecklistInput[]): ChecklistEntry[] {
  return items.map((item) => {
    const confirmed = item.state === 'confirmed';
    const provenance: Provenance = !confirmed
      ? 'unresolved'
      : item.sourceType === 'answer'
        ? 'client-answer'
        : 'client-request';
    return {
      id: item.id,
      description: item.description,
      provenance,
      confirmation: confirmed ? 'confirmed' : 'needs-confirmation',
      reviewed: false,
      evidenceQuote: item.quotation || '',
      edited: false,
      userAdded: false,
      baselineDescription: item.description,
      baselineConfirmation: confirmed ? 'confirmed' : 'needs-confirmation',
      baselineProvenance: provenance
    };
  });
}

function retarget(item: BriefItem, text: string): BriefItem {
  if (text === item.baselineText) {
    return { ...item, text, provenance: item.baselineProvenance, edited: false };
  }
  return { ...item, text, provenance: 'user', edited: true };
}

export function editScalar(doc: BriefDocument, section: ScalarSection, text: string): BriefDocument {
  return { ...doc, [section]: retarget(doc[section], text) };
}

export function editListItem(doc: BriefDocument, section: ListSection, id: string, text: string): BriefDocument {
  return {
    ...doc,
    [section]: doc[section].map((item) => item.id === id ? retarget(item, text) : item)
  };
}

function nextUserId(section: string, ids: string[]): string {
  let n = ids.length + 1;
  let id = `user-${section}-${n}`;
  while (ids.includes(id)) {
    n += 1;
    id = `user-${section}-${n}`;
  }
  return id;
}

export function addListItem(doc: BriefDocument, section: ListSection, text = ''): BriefDocument {
  const id = nextUserId(section, doc[section].map((item) => item.id));
  const item = makeItem(id, text, 'user', null);
  item.baselineProvenance = 'user';
  item.provenance = 'user';
  item.baselineText = text;
  item.text = text;
  item.edited = text.trim().length > 0;
  return { ...doc, [section]: [...doc[section], item] };
}

function dismissalKey(section: string, item: { sourceKey: string | null; text: string }): string {
  return item.sourceKey ? `${section}:key:${item.sourceKey}` : `${section}:text:${item.text}`;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export function replaceList(doc: BriefDocument, section: ListSection, items: BriefItem[]): BriefDocument {
  const kept = new Set(items.map((item) => item.id));
  const removed = doc[section].filter((item) => !kept.has(item.id)).map((item) => dismissalKey(section, item));
  return {
    ...doc,
    [section]: items,
    dismissedBriefKeys: unique([...(doc.dismissedBriefKeys ?? []), ...removed])
  };
}

export function removeListItem(doc: BriefDocument, section: ListSection, id: string): BriefDocument {
  return replaceList(doc, section, doc[section].filter((item) => item.id !== id));
}

export function dismissChecklist(doc: BriefDocument, id: string): BriefDocument {
  return { ...doc, dismissedChecklistIds: unique([...(doc.dismissedChecklistIds ?? []), id]) };
}

export function addChecklistItem(items: ChecklistEntry[], description = ''): ChecklistEntry[] {
  const id = nextUserId('check', items.map((item) => item.id));
  return [...items, {
    id,
    description,
    provenance: 'user',
    confirmation: 'needs-confirmation',
    reviewed: false,
    evidenceQuote: '',
    edited: description.trim().length > 0,
    userAdded: true,
    baselineDescription: description,
    baselineConfirmation: 'needs-confirmation',
    baselineProvenance: 'user'
  }];
}

export function editChecklistItem(items: ChecklistEntry[], id: string, description: string): ChecklistEntry[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    if (description === item.baselineDescription) {
      return {
        ...item,
        description,
        edited: false,
        provenance: item.baselineProvenance,
        confirmation: item.baselineConfirmation
      };
    }
    return {
      ...item,
      description,
      edited: true,
      provenance: 'user',
      confirmation: 'needs-confirmation'
    };
  });
}

export function removeChecklistItem(items: ChecklistEntry[], id: string): ChecklistEntry[] {
  return items.filter((item) => item.id !== id);
}

export function setChecklistReviewed(items: ChecklistEntry[], id: string, reviewed: boolean): ChecklistEntry[] {
  return items.map((item) => item.id === id ? { ...item, reviewed } : item);
}

function shown(text: string): string {
  return text.trim() || TO_BE_CONFIRMED;
}

function line(item: BriefItem): string {
  const text = shown(item.text);
  if (text === TO_BE_CONFIRMED) return TO_BE_CONFIRMED;
  return `${text} (${provenanceLabel(item)})`;
}

function sectionBody(items: BriefItem[]): string {
  if (items.length === 0) return TO_BE_CONFIRMED;
  return items.map((item) => `- ${line(item)}`).join('\n');
}

export function copySection(doc: BriefDocument, section: ScalarSection | ListSection): string {
  const heading = SECTION_LABEL[section];
  if (SCALAR_KEYS.includes(section as ScalarSection)) {
    return `## ${heading}\n${line(doc[section as ScalarSection])}`;
  }
  return `## ${heading}\n${sectionBody(doc[section as ListSection])}`;
}

export function copyBrief(doc: BriefDocument): string {
  const parts = [
    `# ${line(doc.title)}`,
    '',
    ...SCALAR_KEYS.filter((key) => key !== 'title').map((key) => copySection(doc, key)),
    ...LIST_KEYS.map((key) => copySection(doc, key))
  ];
  if (doc.suggestions.length > 0) {
    parts.push('## Suggestions', 'These are not client decisions.', ...doc.suggestions.map((item) => `- ${item}`));
  }
  return parts.join('\n\n');
}

export function copyChecklist(items: ChecklistEntry[]): string {
  const lines = items.length === 0
    ? [TO_BE_CONFIRMED]
    : items.map((item) => {
      const mark = item.reviewed ? 'x' : ' ';
      const confirmation = item.confirmation === 'confirmed' ? 'confirmed by the client' : 'needs confirmation';
      const review = item.reviewed ? 'scope reviewed' : 'not reviewed';
      return `- [${mark}] ${shown(item.description)} — ${confirmation} — ${review} (${provenanceLabel(item)})`;
    });
  return [
    '# Deliverables checklist',
    '',
    'A checked item means the scope was reviewed. It does not mean the work is complete, and it does not confirm what the client said.',
    '',
    ...lines
  ].join('\n');
}

export function copyQuestionList(questions: Array<{ text: string; priority?: string; answered?: boolean }>): string {
  const rank: Record<string, number> = { Critical: 0, Important: 1, Optional: 2 };
  const open = questions
    .filter((question) => !question.answered)
    .sort((a, b) => (rank[a.priority || 'Optional'] ?? 3) - (rank[b.priority || 'Optional'] ?? 3));
  if (open.length === 0) return 'No open questions.';
  return open.map((question, index) => `${index + 1}. [${question.priority || 'Optional'}] ${question.text}`).join('\n');
}

function allItems(doc: BriefDocument): BriefItem[] {
  return [
    ...SCALAR_KEYS.map((key) => doc[key]),
    ...LIST_KEYS.flatMap((key) => doc[key])
  ];
}

export function hasUnsavedWork(
  doc: BriefDocument | null,
  checklist: ChecklistEntry[],
  drafts: Record<string, string>,
  answers: Record<string, string>
): boolean {
  if (doc && allItems(doc).some((item) => item.edited || item.baselineProvenance === 'user')) return true;
  if (checklist.some((item) => item.reviewed || item.edited || item.userAdded)) return true;
  return Object.entries(drafts).some(([id, value]) => value.trim() && value.trim() !== (answers[id] || '').trim());
}

function isUserOwned(item: BriefItem): boolean {
  return item.baselineProvenance === 'user' || item.sourceKey === null && item.id.startsWith('user-');
}

function takeIncoming(current: BriefItem, incoming: BriefItem, section: string, label: string, conflicts: MergeConflict[]): BriefItem {
  if (!current.edited) return { ...incoming, id: current.id };
  if (current.text !== incoming.text) {
    conflicts.push({
      id: `brief:${current.id}`,
      section,
      label,
      kept: shown(current.text),
      incoming: shown(incoming.text),
      kind: 'brief'
    });
  }
  return current;
}

function mergeList(section: ListSection, current: BriefItem[], incoming: BriefItem[], conflicts: MergeConflict[], dismissed: Set<string>): BriefItem[] {
  const incomingByKey = new Map(incoming.filter((item) => item.sourceKey).map((item) => [item.sourceKey as string, item]));
  const used = new Set<string>();
  const next: BriefItem[] = [];
  for (const item of current) {
    if (isUserOwned(item)) {
      next.push(item);
      continue;
    }
    const match = item.sourceKey ? incomingByKey.get(item.sourceKey) : undefined;
    if (!match) {
      if (item.edited) {
        conflicts.push({
          id: `brief:${item.id}`,
          section,
          label: SECTION_LABEL[section],
          kept: shown(item.text),
          incoming: '',
          kind: 'brief'
        });
        next.push(item);
      }
      continue;
    }
    used.add(item.sourceKey as string);
    next.push(takeIncoming(item, match, section, SECTION_LABEL[section], conflicts));
  }
  for (const item of incoming) {
    if (dismissed.has(dismissalKey(section, item))) continue;
    if (item.sourceKey && used.has(item.sourceKey)) continue;
    if (item.text === TO_BE_CONFIRMED && next.some((row) => row.text !== TO_BE_CONFIRMED || row.edited)) continue;
    if (item.sourceKey && current.some((row) => row.sourceKey === item.sourceKey)) continue;
    next.push(item);
  }
  return next;
}

export function mergeDocument(current: BriefDocument, incoming: BriefDocument): { document: BriefDocument; conflicts: MergeConflict[] } {
  const conflicts: MergeConflict[] = [];
  const dismissed = new Set(current.dismissedBriefKeys ?? []);
  const document: BriefDocument = {
    ...current,
    suggestions: [...incoming.suggestions],
    title: current.title,
    dismissedBriefKeys: [...dismissed],
    dismissedChecklistIds: [...(current.dismissedChecklistIds ?? [])]
  };
  for (const section of SCALAR_KEYS) {
    if (section === 'title') continue;
    document[section] = takeIncoming(current[section], incoming[section], section, SECTION_LABEL[section], conflicts);
  }
  for (const section of LIST_KEYS) {
    document[section] = mergeList(section, current[section], incoming[section], conflicts, dismissed);
  }
  return { document, conflicts };
}

export function mergeChecklist(current: ChecklistEntry[], incoming: ChecklistEntry[], dismissedIds: string[] = []): { items: ChecklistEntry[]; conflicts: MergeConflict[] } {
  const conflicts: MergeConflict[] = [];
  const dismissed = new Set(dismissedIds);
  const incomingById = new Map(incoming.map((item) => [item.id, item]));
  const next: ChecklistEntry[] = [];
  for (const item of current) {
    if (item.userAdded) {
      next.push(item);
      continue;
    }
    const match = incomingById.get(item.id);
    if (!match) {
      if (item.edited || item.reviewed) {
        conflicts.push({
          id: `check:${item.id}`,
          section: 'checklist',
          label: item.description,
          kept: shown(item.description),
          incoming: '',
          kind: 'checklist'
        });
        next.push(item);
      }
      continue;
    }
    if (item.edited && item.description !== match.description) {
      conflicts.push({
        id: `check:${item.id}`,
        section: 'checklist',
        label: 'Deliverable',
        kept: shown(item.description),
        incoming: shown(match.description),
        kind: 'checklist'
      });
      next.push(item);
      continue;
    }
    next.push({
      ...match,
      reviewed: item.reviewed,
      description: item.edited ? item.description : match.description,
      edited: item.edited,
      provenance: item.edited ? item.provenance : match.provenance,
      confirmation: item.edited ? item.confirmation : match.confirmation
    });
  }
  for (const item of incoming) {
    if (dismissed.has(item.id)) continue;
    if (current.some((row) => row.id === item.id)) continue;
    next.push({ ...item, reviewed: false });
  }
  return { items: next, conflicts };
}

export function acceptConflicts(
  doc: BriefDocument,
  incoming: BriefDocument,
  checklist: ChecklistEntry[],
  incomingChecklist: ChecklistEntry[],
  conflicts: MergeConflict[],
  ids: string[]
): { document: BriefDocument; checklist: ChecklistEntry[]; conflicts: MergeConflict[] } {
  const chosen = new Set(ids);
  let document = doc;
  let items = checklist;
  for (const conflict of conflicts) {
    if (!chosen.has(conflict.id)) continue;
    if (conflict.kind === 'brief') {
      const itemId = conflict.id.slice('brief:'.length);
      for (const section of SCALAR_KEYS) {
        if (document[section].id === itemId) document = { ...document, [section]: { ...incoming[section] } };
      }
      for (const section of LIST_KEYS) {
        const replacement = incoming[section].find((item) => item.id === itemId || item.sourceKey === document[section].find((row) => row.id === itemId)?.sourceKey);
        if (!replacement && conflict.incoming === '') {
          document = { ...document, [section]: document[section].filter((item) => item.id !== itemId) };
        } else if (replacement) {
          document = {
            ...document,
            [section]: document[section].map((item) => item.id === itemId ? { ...replacement, id: item.id } : item)
          };
        }
      }
    } else {
      const itemId = conflict.id.slice('check:'.length);
      const replacement = incomingChecklist.find((item) => item.id === itemId);
      if (!replacement && conflict.incoming === '') items = items.filter((item) => item.id !== itemId);
      else if (replacement) {
        items = items.map((item) => item.id === itemId ? { ...replacement, reviewed: item.reviewed } : item);
      }
    }
  }
  return { document, checklist: items, conflicts: conflicts.filter((conflict) => !chosen.has(conflict.id)) };
}
