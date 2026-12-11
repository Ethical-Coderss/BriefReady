import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { callApi } from './api';
import { VIEWS } from './format';
import type { Brief, Classification, Health, Question, Requirements, ViewName } from './types';
import { useUi } from './ui';

type Busy = { analyse: boolean; followup: boolean; brief: boolean };

type AnalyseResponse = {
  sessionId: string;
  classification: Classification;
  requirements: Requirements;
};

type ApiMeta = { notice?: string };
type QuestionsResponse = { questions?: Question[]; requirements?: Requirements; meta?: ApiMeta };
type AnswerResponse = {
  requirements?: Requirements;
  replaced?: boolean;
  removedQuestionIds?: string[];
};
type BriefResponse = { brief: Brief; meta?: ApiMeta };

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
  briefStale: boolean;
  busy: Busy;
  savingId: string | null;
  engineStatus: string;
  analyse: () => Promise<void>;
  saveAnswer: (question: Question) => Promise<void>;
  generateFollowUps: () => Promise<void>;
  generateBrief: () => Promise<void>;
  resetProject: () => Promise<void>;
  clearText: (label: string, value: string, apply: (next: string) => void, requireConfirm: boolean) => Promise<void>;
};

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
  const [briefStale, setBriefStale] = useState(false);
  const [busy, setBusy] = useState<Busy>({ analyse: false, followup: false, brief: false });
  const [savingId, setSavingId] = useState<string | null>(null);
  const [engineStatus, setEngineStatus] = useState('Checking the server');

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

  async function analyse() {
    const text = request.trim();
    if (text.length < 10) {
      setError('Please describe the project in at least 10 characters before analysing.');
      return;
    }
    setError('');
    setBusy((current) => ({ ...current, analyse: true }));
    showView('analysis');
    try {
      const analysis = await callApi<AnalyseResponse>('analyse', { request: text });
      setSessionId(analysis.sessionId);
      setClassification(analysis.classification);
      setRequirements(analysis.requirements);
      setQuestions([]);
      setFollowUps([]);
      setAnswers({});
      setDrafts({});
      setBrief(null);
      setBriefStale(false);
      const result = await callApi<QuestionsResponse>('questions', { sessionId: analysis.sessionId, limit: 12 });
      setQuestions(result.questions || []);
      showView('questions');
      if (result.meta?.notice) toast(result.meta.notice, 'info');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Request failed');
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
    if (!sessionId) {
      setError('Analyse a project before saving an answer.');
      return;
    }
    setError('');
    setSavingId(question.id);
    try {
      const result = await callApi<AnswerResponse>('answer', { sessionId, questionId: question.id, answer });
      const removed = new Set(result.removedQuestionIds ?? []);
      setAnswers((current) => ({ ...current, [question.id]: answer }));
      if (removed.size > 0) {
        setFollowUps((current) => current.filter((item) => !removed.has(item.id)));
        setQuestions((current) => current.filter((item) => !removed.has(item.id)));
      }
      if (result.requirements) setRequirements(result.requirements);
      if (brief) {
        setBrief(null);
        setBriefStale(true);
      }
      if (result.replaced) toast('Answer updated. Generate follow-ups and the brief again so they use this version.', 'info');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Request failed');
    } finally {
      setSavingId(null);
    }
  }

  async function generateFollowUps() {
    if (!sessionId) {
      setError('Analyse a project and save an answer before generating follow-ups.');
      return;
    }
    setError('');
    setBusy((current) => ({ ...current, followup: true }));
    try {
      const result = await callApi<QuestionsResponse>('follow-up', { sessionId });
      if (result.requirements) setRequirements(result.requirements);
      const known = new Set([...questions, ...followUps].map((question) => question.id));
      const fresh = (result.questions || []).filter((question) => !known.has(question.id));
      const next = [...followUps, ...fresh];
      setFollowUps(next);
      showView('followups');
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
    setError('');
    setBusy((current) => ({ ...current, brief: true }));
    try {
      const result = await callApi<BriefResponse>('brief', { sessionId });
      setBrief(result.brief);
      setBriefStale(false);
      showView('brief');
      if (result.meta?.notice) toast(result.meta.notice, 'info');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Request failed');
    } finally {
      setBusy((current) => ({ ...current, brief: false }));
    }
  }

  async function resetProject() {
    const approved = await confirm({
      title: 'Reset project?',
      message: 'This clears the analysis, questions, answers, notes and brief from this screen. Saved answers still exist on the server until the session expires. Type “reset” to confirm.',
      confirmLabel: 'Reset everything',
      requireText: 'reset',
      danger: true
    });
    if (!approved) return;
    setSessionId(null);
    setClassification(null);
    setRequirements(null);
    setQuestions([]);
    setFollowUps([]);
    setAnswers({});
    setDrafts({});
    setBrief(null);
    setBriefStale(false);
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
    answers, drafts, setDraft, brief, briefStale, busy, savingId, engineStatus, analyse, saveAnswer, generateFollowUps,
    generateBrief, resetProject, clearText
  };

  return <ProjectContext.Provider value={api}>{children}</ProjectContext.Provider>;
}
