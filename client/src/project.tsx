import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { callApi } from './api';
import { VIEWS } from './format';
import type { Ambiguity, Brief, ChecklistItem, Classification, Contradiction, DraftBrief, Health, Question, Requirement, Requirements, ViewName } from './types';
import { useUi } from './ui';
import {
  acceptConflicts,
  checklistFromInput,
  documentFromReview,
  hasUnsavedWork,
  mergeChecklist,
  mergeDocument,
  shouldApplyResponse,
  type BriefDocument,
  type ChecklistEntry,
  type Fact,
  type MergeConflict
} from '../../server/services/briefDocument';

type Busy = { analyse: boolean; followup: boolean; brief: boolean };

type AnalyseResponse = {
  sessionId: string;
  classification: Classification;
  requirements: Requirements;
};

type ReviewResponse = AnalyseResponse & {
  draft?: DraftBrief;
  checklist?: ChecklistItem[];
  questions?: Question[];
  suggestions?: string[];
  confirmed?: Requirement[];
  unclear?: Requirement[];
  missing?: Requirement[];
  contradictions?: Contradiction[];
  ambiguities?: Ambiguity[];
  meta?: { notice?: string };
};

type ApiMeta = { notice?: string };
type QuestionsResponse = { questions?: Question[]; requirements?: Requirements; meta?: ApiMeta };
type AnswerResponse = {
  requirements?: Requirements;
  questions?: Question[];
  replaced?: boolean;
  removedQuestionIds?: string[];
  draft?: DraftBrief;
  checklist?: ChecklistItem[];
  suggestions?: string[];
  confirmed?: Requirement[];
  unclear?: Requirement[];
  missing?: Requirement[];
  contradictions?: Contradiction[];
  ambiguities?: Ambiguity[];
  originalRequest?: string;
};

type IncomingReview = { document: BriefDocument; checklist: ChecklistEntry[] };
type BriefResponse = { brief: Brief; draft?: DraftBrief; checklist?: ChecklistItem[]; suggestions?: string[]; meta?: ApiMeta };

type ProjectApi = {
  view: ViewName;
  showView: (view: ViewName) => void;
  request: string;
  setRequest: (value: string) => void;
  notes: string;
  setNotes: (value: string) => void;
  greeting: string;
  setGreeting: (value: string) => void;
  closing: string;
  setClosing: (value: string) => void;
  questionSearch: string;
  setQuestionSearch: (value: string) => void;
  error: string;
  sessionId: string | null;
  classification: Classification | null;
  requirements: Requirements | null;
  questions: Question[];
  followUps: Question[];
  answers: Record<string, string>;
  drafts: Record<string, string>;
  setDraft: (id: string, value: string) => void;
  brief: Brief | null;
  draft: DraftBrief | null;
  document: BriefDocument | null;
  checklist: ChecklistEntry[];
  conflicts: MergeConflict[];
  lockedRequest: string | null;
  confirmedFindings: Requirement[];
  unclearFindings: Requirement[];
  missingFindings: Requirement[];
  contradictions: Contradiction[];
  ambiguities: Ambiguity[];
  briefStale: boolean;
  busy: Busy;
  savingId: string | null;
  engineStatus: string;
  analyse: (options?: { replace?: boolean }) => Promise<void>;
  saveAnswer: (question: Question) => Promise<void>;
  generateFollowUps: () => Promise<void>;
  generateBrief: () => Promise<void>;
  resetProject: () => Promise<void>;
  startNewReview: () => Promise<boolean>;
  tryExample: (example: string) => Promise<void>;
  updateDocument: (next: BriefDocument) => void;
  updateChecklist: (next: ChecklistEntry[]) => void;
  acceptConflict: (id: string) => void;
  acceptAllConflicts: () => void;
  keepConflicts: () => void;
  clearText: (label: string, value: string, apply: (next: string) => void, requireConfirm: boolean) => Promise<void>;
};

function lineOf(item: Requirement): string {
  return `${item.label || 'Finding'}: ${item.value || item.note || 'To be confirmed'}`;
}

function factsFrom(items: Requirement[] | undefined): Fact[] {
  return (items || []).map((item) => ({
    key: item.key,
    label: item.label,
    value: item.value,
    status: item.status,
    sourceType: item.evidence && typeof item.evidence === 'object' ? item.evidence.sourceType ?? null : null,
    quotation: !item.evidence ? null : typeof item.evidence === 'string' ? item.evidence : item.evidence.quotation ?? null
  }));
}

function checklistInputs(items: ChecklistItem[] | undefined) {
  return (items || []).map((item) => ({
    id: item.id,
    description: item.description,
    state: item.state,
    quotation: item.evidence && typeof item.evidence === 'object' ? item.evidence.quotation ?? null : null,
    sourceType: item.evidence && typeof item.evidence === 'object' ? item.evidence.sourceType ?? null : null
  }));
}

function briefFromReview(review: ReviewResponse): Brief {
  const draft = review.draft;
  return {
    overview: draft?.overview,
    confirmedRequirements: [
      ...(draft?.objective && draft.objective !== 'To be confirmed' ? [`Objective: ${draft.objective}`] : []),
      ...(draft?.confirmedScope || []).filter((item) => item !== 'To be confirmed'),
      ...(draft?.confirmedFeatures || []).filter((item) => item !== 'To be confirmed')
    ],
    unclearRequirements: (review.unclear || []).map(lineOf),
    missingRequirements: (review.missing || []).map(lineOf),
    deliverables: draft?.deliverables,
    acceptanceCriteria: draft?.acceptanceCriteria,
    remainingQuestions: (review.questions || []).map((question) => question.text),
    suggestions: review.suggestions,
    contradictions: (review.contradictions || []).map((item) => item.description || '').filter(Boolean)
  };
}

const ProjectContext = createContext<ProjectApi | null>(null);

export function useProject() {
  const value = useContext(ProjectContext);
  if (!value) throw new Error('Project is unavailable');
  return value;
}

function viewFromHash(): ViewName {
  const name = location.hash.replace('#', '');
  return (VIEWS as readonly string[]).includes(name) ? name as ViewName : 'input';
}

export function ProjectProvider({ children }: { children: ReactNode }) {
  const { confirm, toast } = useUi();
  const [view, setView] = useState<ViewName>(viewFromHash);
  const [request, setRequest] = useState('');
  const [notes, setNotes] = useState('');
  const [greeting, setGreeting] = useState('');
  const [closing, setClosing] = useState('');
  const [questionSearch, setQuestionSearch] = useState('');
  const [error, setError] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [classification, setClassification] = useState<Classification | null>(null);
  const [requirements, setRequirements] = useState<Requirements | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [followUps, setFollowUps] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [brief, setBrief] = useState<Brief | null>(null);
  const [draft, setDraftBrief] = useState<DraftBrief | null>(null);
  const [document, setDocument] = useState<BriefDocument | null>(null);
  const [checklist, setChecklist] = useState<ChecklistEntry[]>([]);
  const [conflicts, setConflicts] = useState<MergeConflict[]>([]);
  const [incoming, setIncoming] = useState<IncomingReview | null>(null);
  const [lockedRequest, setLockedRequest] = useState<string | null>(null);
  const [confirmedFindings, setConfirmedFindings] = useState<Requirement[]>([]);
  const [unclearFindings, setUnclearFindings] = useState<Requirement[]>([]);
  const [missingFindings, setMissingFindings] = useState<Requirement[]>([]);
  const [contradictions, setContradictions] = useState<Contradiction[]>([]);
  const [ambiguities, setAmbiguities] = useState<Ambiguity[]>([]);
  const [briefStale, setBriefStale] = useState(false);
  const [busy, setBusy] = useState<Busy>({ analyse: false, followup: false, brief: false });
  const [savingId, setSavingId] = useState<string | null>(null);
  const [engineStatus, setEngineStatus] = useState('Checking the server');
  const epochRef = useRef(0);
  const sessionRef = useRef<string | null>(null);
  const documentRef = useRef<BriefDocument | null>(null);
  const checklistRef = useRef<ChecklistEntry[]>([]);
  const draftsRef = useRef(drafts);
  const answersRef = useRef(answers);
  const busyRef = useRef(busy);
  const savingRef = useRef<string | null>(null);
  sessionRef.current = sessionId;
  draftsRef.current = drafts;
  answersRef.current = answers;
  busyRef.current = busy;
  savingRef.current = savingId;

  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedWork(documentRef.current, checklistRef.current, draftsRef.current, answersRef.current)) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, []);

  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/health')
      .then((response) => response.json() as Promise<Health>)
      .then((health) => {
        if (cancelled) return;
        setEngineStatus(health.mode === 'mock'
          ? 'Deterministic mock engine, no API key required'
          : `Gemini ${health.model}, server-side key`);
      })
      .catch(() => {
        if (!cancelled) setEngineStatus('Backend unavailable');
      });
    return () => { cancelled = true; };
  }, []);

  function showView(next: ViewName) {
    setView(next);
    if (location.hash !== `#${next}`) history.replaceState(null, '', `#${next}`);
  }

  function setDraft(id: string, value: string) {
    setDrafts((current) => ({ ...current, [id]: value }));
  }

  function updateDocument(next: BriefDocument) {
    documentRef.current = next;
    setDocument(next);
  }

  function updateChecklist(next: ChecklistEntry[]) {
    checklistRef.current = next;
    setChecklist(next);
  }

  function rememberSession(id: string | null) {
    sessionRef.current = id;
    setSessionId(id);
  }

  function clearGenerated() {
    rememberSession(null);
    setClassification(null);
    setRequirements(null);
    setQuestions([]);
    setFollowUps([]);
    setAnswers({});
    setDrafts({});
    setBrief(null);
    setDraftBrief(null);
    documentRef.current = null;
    checklistRef.current = [];
    setDocument(null);
    setChecklist([]);
    setConflicts([]);
    setIncoming(null);
    setConfirmedFindings([]);
    setUnclearFindings([]);
    setMissingFindings([]);
    setContradictions([]);
    setAmbiguities([]);
    setBriefStale(false);
    setLockedRequest(null);
    setError('');
  }

  function absorb(pack: AnswerResponse, mode: 'replace' | 'merge') {
    if (pack.requirements) setRequirements(pack.requirements);
    if (pack.confirmed) setConfirmedFindings(pack.confirmed);
    if (pack.unclear) setUnclearFindings(pack.unclear);
    if (pack.missing) setMissingFindings(pack.missing);
    if (pack.contradictions) setContradictions(pack.contradictions);
    if (pack.ambiguities) setAmbiguities(pack.ambiguities);
    if (!pack.draft) return [];
    const facts = factsFrom([...(pack.confirmed || []), ...(pack.unclear || []), ...(pack.missing || [])]);
    const incomingDoc = documentFromReview({ draft: pack.draft, facts, suggestions: pack.suggestions });
    const incomingList = checklistFromInput(checklistInputs(pack.checklist));
    if (mode === 'replace' || !documentRef.current) {
      updateDocument(incomingDoc);
      updateChecklist(incomingList);
      setConflicts([]);
      setIncoming(null);
      return [];
    }
    const briefMerge = mergeDocument(documentRef.current, incomingDoc);
    const checkMerge = mergeChecklist(checklistRef.current, incomingList, documentRef.current.dismissedChecklistIds ?? []);
    updateDocument(briefMerge.document);
    updateChecklist(checkMerge.items);
    const nextConflicts = [...briefMerge.conflicts, ...checkMerge.conflicts];
    setConflicts(nextConflicts);
    setIncoming({ document: incomingDoc, checklist: incomingList });
    return nextConflicts;
  }

  function applyChoice(ids: string[]) {
    if (!incoming || !documentRef.current) return;
    const result = acceptConflicts(documentRef.current, incoming.document, checklistRef.current, incoming.checklist, conflicts, ids);
    updateDocument(result.document);
    updateChecklist(result.checklist);
    setConflicts(result.conflicts);
  }

  async function analyse(options?: { replace?: boolean }) {
    if (busyRef.current.analyse) return;
    const text = (lockedRequest ?? request).trim();
    if (text.length < 10) {
      setError('Please describe the project in at least 10 characters before generating a brief.');
      return;
    }
    if (lockedRequest && !options?.replace) return;
    if (lockedRequest && options?.replace && hasUnsavedWork(documentRef.current, checklistRef.current, draftsRef.current, answersRef.current)) {
      const approved = await confirm({
        title: 'Generate a new brief?',
        message: 'This replaces the current brief with a new review of the request. Edits on this screen will be cleared.',
        confirmLabel: 'Generate new brief'
      });
      if (!approved) return;
    }
    if (busyRef.current.analyse) return;
    const epoch = ++epochRef.current;
    setError('');
    setBusy((current) => ({ ...current, analyse: true }));
    try {
      const review = await callApi<ReviewResponse>('review', { request: text });
      if (!shouldApplyResponse(null, null, epoch, epochRef.current)) return;
      rememberSession(review.sessionId);
      setLockedRequest(text);
      setRequest(text);
      setClassification(review.classification);
      setRequirements(review.requirements);
      setQuestions(review.questions || []);
      setFollowUps([]);
      setAnswers({});
      setDrafts({});
      setDraftBrief(review.draft || null);
      setConfirmedFindings(review.confirmed || []);
      setUnclearFindings(review.unclear || []);
      setMissingFindings(review.missing || []);
      setContradictions(review.contradictions || []);
      setAmbiguities(review.ambiguities || []);
      setBrief(briefFromReview(review));
      setBriefStale(false);
      absorb(review, 'replace');
      if (review.meta?.notice) toast(review.meta.notice, 'info');
    } catch (caught) {
      if (epoch === epochRef.current) setError(caught instanceof Error ? caught.message : 'Request failed');
    } finally {
      setBusy((current) => ({ ...current, analyse: false }));
    }
  }

  async function saveAnswer(question: Question) {
    const answer = (drafts[question.id] ?? answers[question.id] ?? '').trim();
    if (!answer) {
      setError('Enter an answer before saving it.');
      return;
    }
    if (!sessionRef.current) {
      setError('Generate a brief before saving an answer.');
      return;
    }
    if (savingRef.current) return;
    const epoch = epochRef.current;
    const sessionAtStart = sessionRef.current;
    setError('');
    savingRef.current = question.id;
    setSavingId(question.id);
    try {
      const result = await callApi<AnswerResponse>('answer', { sessionId: sessionAtStart, questionId: question.id, answer });
      if (!shouldApplyResponse(sessionAtStart, sessionRef.current, epoch, epochRef.current)) return;
      const removed = new Set(result.removedQuestionIds ?? []);
      setAnswers((current) => ({ ...current, [question.id]: answer }));
      if (result.questions) setQuestions(result.questions);
      else {
        setQuestions((current) => current
          .map((item) => item.id === question.id ? { ...item, answered: true } : item)
          .filter((item) => !removed.has(item.id)));
      }
      if (removed.size > 0) {
        setFollowUps((current) => current.filter((item) => !removed.has(item.id)));
      }
      const nextConflicts = absorb(result, 'merge');
      setBriefStale(false);
      queueMicrotask(() => {
        const page = window.document;
        if (page.activeElement && page.activeElement !== page.body) return;
        const node = page.getElementById(nextConflicts.length > 0 ? 'merge-note' : 'brief-heading');
        if (node instanceof HTMLElement) node.focus();
      });
      let followCount = 0;
      try {
        const follow = await callApi<QuestionsResponse>('follow-up', { sessionId: sessionAtStart });
        if (!shouldApplyResponse(sessionAtStart, sessionRef.current, epoch, epochRef.current)) return;
        const known = new Set([...questions, ...followUps].map((item) => item.id));
        const fresh = (follow.questions || []).filter((item) => !known.has(item.id) && !removed.has(item.id));
        followCount = fresh.length;
        if (fresh.length > 0) setFollowUps((current) => [...current, ...fresh]);
      } catch {
        toast(nextConflicts.length > 0
          ? 'Answer saved. Your other edits were kept. Follow-ups could not be loaded.'
          : 'Answer saved. Follow-ups could not be loaded.', 'info');
        return;
      }
      const kept = nextConflicts.length > 0 ? ' Your other edits were kept.' : '';
      const extra = followCount > 0 ? ` ${followCount} follow-up ${followCount === 1 ? 'question was' : 'questions were'} added.` : '';
      toast(`Answer saved.${kept}${extra}`, 'success');
    } catch (caught) {
      if (shouldApplyResponse(sessionAtStart, sessionRef.current, epoch, epochRef.current)) {
        setError(caught instanceof Error ? caught.message : 'Request failed');
      }
    } finally {
      savingRef.current = null;
      setSavingId(null);
    }
  }

  async function generateFollowUps() {
    if (!sessionRef.current) {
      setError('Generate a brief and save an answer before generating follow-ups.');
      return;
    }
    if (busyRef.current.followup) return;
    const epoch = epochRef.current;
    const sessionAtStart = sessionRef.current;
    setError('');
    setBusy((current) => ({ ...current, followup: true }));
    try {
      const result = await callApi<QuestionsResponse>('follow-up', { sessionId: sessionAtStart });
      if (!shouldApplyResponse(sessionAtStart, sessionRef.current, epoch, epochRef.current)) return;
      if (result.requirements) setRequirements(result.requirements);
      const known = new Set([...questions, ...followUps].map((question) => question.id));
      const fresh = (result.questions || []).filter((question) => !known.has(question.id));
      const next = [...followUps, ...fresh];
      setFollowUps(next);
      if (result.meta?.notice) toast(result.meta.notice, 'info');
      if (next.length === 0) toast('No new follow-ups were generated for this conversation.', 'info');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Request failed');
    } finally {
      setBusy((current) => ({ ...current, followup: false }));
    }
  }

  async function generateBrief() {
    if (!sessionId) {
      setError('Analyse a project before generating a brief.');
      return;
    }
    const epoch = epochRef.current;
    const sessionAtStart = sessionId;
    setError('');
    setBusy((current) => ({ ...current, brief: true }));
    try {
      const result = await callApi<BriefResponse>('brief', { sessionId: sessionAtStart });
      if (!shouldApplyResponse(sessionAtStart, sessionRef.current, epoch, epochRef.current)) return;
      setBrief(result.brief);
      if (result.draft) setDraftBrief(result.draft);
      absorb(result, 'merge');
      setBriefStale(false);
      showView('brief');
      if (result.meta?.notice) toast(result.meta.notice, 'info');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Request failed');
    } finally {
      setBusy((current) => ({ ...current, brief: false }));
    }
  }

  async function startNewReview() {
    if (hasUnsavedWork(documentRef.current, checklistRef.current, draftsRef.current, answersRef.current)) {
      const approved = await confirm({
        title: 'Start a new review?',
        message: 'This clears the brief, checklist marks and unsaved answers. The request text stays so you can change it. The analysed wording is not edited in place.',
        confirmLabel: 'Start new review'
      });
      if (!approved) return false;
    }
    const epoch = epochRef.current;
    epochRef.current += 1;
    const text = lockedRequest ?? request;
    const id = sessionRef.current;
    if (id) {
      try { await callApi('reset', { sessionId: id }); } catch { /* An expired session is already gone. */ }
    }
    if (epochRef.current !== epoch + 1) return false;
    clearGenerated();
    setRequest(text);
    return true;
  }

  async function tryExample(example: string) {
    if (lockedRequest) {
      const started = await startNewReview();
      if (!started) return;
    }
    setRequest(example);
  }

  function acceptConflict(id: string) {
    applyChoice([id]);
    toast('That field now uses the latest review. Your other edits were kept.', 'info');
  }

  function acceptAllConflicts() {
    applyChoice(conflicts.map((conflict) => conflict.id));
    toast('Those fields now use the latest review.', 'info');
  }

  function keepConflicts() {
    setConflicts([]);
    toast('Your edits were kept.', 'info');
  }

  async function resetProject() {
    const approved = await confirm({
      title: 'Reset project?',
      message: 'This clears the request, findings, questions, answers and brief, and deletes the server session. Type “reset” to confirm.',
      confirmLabel: 'Reset everything',
      requireText: 'reset',
      danger: true
    });
    if (!approved) return;
    epochRef.current += 1;
    const id = sessionRef.current;
    if (id) {
      try {
        await callApi('reset', { sessionId: id });
      } catch {
        // The screen is still cleared. An expired session is already gone.
      }
    }
    clearGenerated();
    setRequest('');
    setNotes('');
    setGreeting('');
    setClosing('');
    setQuestionSearch('');
    setError('');
    showView('input');
    toast('Project reset', 'info');
  }

  async function clearText(label: string, value: string, apply: (next: string) => void, requireConfirm: boolean) {
    if (!value.trim()) {
      toast(`Nothing to clear in ${label}`, 'info');
      return;
    }
    if (requireConfirm) {
      const approved = await confirm({
        title: `Clear ${label}?`,
        message: `Only the ${label} text box will be cleared. Your analysis, saved answers and conversation history stay intact. You can undo this right after clearing.`,
        confirmLabel: 'Clear input'
      });
      if (!approved) return;
    }
    apply('');
    const name = `${label[0].toUpperCase()}${label.slice(1)}`;
    toast(`${name} cleared`, 'success', { label: 'Undo', run: () => apply(value) });
  }

  const api: ProjectApi = {
    view, showView, request, setRequest, notes, setNotes, greeting, setGreeting, closing, setClosing,
    questionSearch, setQuestionSearch, error, sessionId, classification, requirements, questions, followUps,
    answers, drafts, setDraft, brief, draft, document, checklist, conflicts, lockedRequest, confirmedFindings, unclearFindings, missingFindings, contradictions, ambiguities, briefStale, busy, savingId, engineStatus, analyse, saveAnswer, generateFollowUps,
    generateBrief, resetProject, startNewReview, tryExample, updateDocument, updateChecklist, acceptConflict, acceptAllConflicts, keepConflicts, clearText
  };

  return <ProjectContext.Provider value={api}>{children}</ProjectContext.Provider>;
}
