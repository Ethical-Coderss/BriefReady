import { useEffect, useId, useRef, useState } from 'react';
import { highlightSource } from '../../server/services/evidence';
import { BriefEditor, copyQuestionList } from './editor';
import { DEMO_REQUESTS } from './format';
import { useProject } from './project';
import type { Evidence, Question, Requirement } from './types';
import { useUi } from './ui';

function privacyNote(status: string): string {
  if (status.startsWith('Gemini')) {
    return 'Your edits stay in this tab until you leave or reset. The request is held in server memory for this session, and live mode also sends it to Google Gemini.';
  }
  if (status.startsWith('Deterministic')) {
    return 'Your edits stay in this tab until you leave or reset. The request is held in server memory for this session. This mock mode does not send it to Gemini.';
  }
  return 'Your edits stay in this tab until you leave or reset. The request is processed by this app’s server for the session.';
}
const PRIORITY = { Critical: 0, Important: 1, Optional: 2 } as const;

function quoteOf(evidence?: Evidence | string | null) {
  if (!evidence) return '';
  return typeof evidence === 'string' ? evidence : evidence.quotation || '';
}

function sourceLabel(evidence?: Evidence | string | null) {
  if (!evidence || typeof evidence === 'string') return '';
  return evidence.sourceType === 'answer' ? 'Client answer' : 'Original request';
}

function byPriority(questions: Question[]) {
  return [...questions].sort((a, b) => (PRIORITY[a.priority as keyof typeof PRIORITY] ?? 3) - (PRIORITY[b.priority as keyof typeof PRIORITY] ?? 3));
}

function StatusIcon({ kind }: { kind: 'confirmed' | 'unclear' | 'missing' | 'conflict' }) {
  const paths = {
    confirmed: 'M5 12.5l4.2 4.2L19 7',
    unclear: 'M12 7v6m0 3.2h.01',
    missing: 'M6 12h12',
    conflict: 'M12 7l6 11H6L12 7z'
  };
  return (
    <svg className="status-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[kind]} />
    </svg>
  );
}

export function Workspace() {
  const project = useProject();
  const { copyText } = useUi();
  const briefHeading = useRef<HTMLHeadingElement>(null);
  const markRef = useRef<HTMLElement>(null);
  const requestRef = useRef<HTMLTextAreaElement>(null);
  const requestId = useId();
  const [selected, setSelected] = useState<Requirement | null>(null);
  const [progress, setProgress] = useState('');
  const wasBusy = useRef(false);

  const focusedSession = useRef<string | null>(null);
  useEffect(() => {
    if (!project.document || !project.sessionId || focusedSession.current === project.sessionId) return;
    focusedSession.current = project.sessionId;
    window.document.getElementById('finding-summary')?.focus();
  }, [project.document, project.sessionId]);

  useEffect(() => {
    const box = requestRef.current;
    if (!box || !selected) return;
    const located = highlightSource(box.value, selected.evidence);
    if (located?.kind === 'request') box.setSelectionRange(located.start, located.end);
    const read = window.document.getElementById('evidence-read');
    if (read instanceof HTMLElement) {
      read.focus();
      read.scrollIntoView({ block: 'nearest' });
    }
  }, [selected]);

  useEffect(() => {
    if (project.busy.analyse) {
      wasBusy.current = true;
      setProgress('Reading the request and writing the draft.');
      return;
    }
    if (!wasBusy.current) return;
    wasBusy.current = false;
    setProgress(project.error ? '' : 'Brief ready.');
  }, [project.busy.analyse, project.error]);

  const generated = Boolean(project.document);
  const span = selected ? highlightSource(project.lockedRequest || project.request, selected.evidence) : null;
  const questions = byPriority(project.questions);
  const expired = /expired|analyse the project again/i.test(project.error);

  function choose(item: Requirement) {
    const next = selected && selected.key === item.key && selected.label === item.label ? null : item;
    setSelected(next);
  }

  return (
    <div className="workspace-content">
      {generated ? <section className="metrics-strip" aria-label="Current review summary">
        <Metric label="Confirmed" value={project.confirmedFindings.length} tone="confirmed" />
        <Metric label="Needs clarity" value={project.unclearFindings.length} tone="unclear" />
        <Metric label="Still missing" value={project.missingFindings.length} tone="missing" />
        <Metric label="Contradictions" value={project.contradictions.filter((item) => item.resolution !== 'resolved').length} tone="contradictions" />
        <Metric label="Open questions" value={questions.filter((question) => !question.answered).length} tone="questions" />
      </section> : null}
      <div className="desk-grid">
        <section className="desk-panel desk-source" id="request-panel" aria-labelledby="request-heading">
          <div className="panel-title">
            <h2 id="request-heading">Client request</h2>
            <p>{project.lockedRequest ? 'This request stays visible while you edit the brief.' : 'Paste one client message, then generate the brief.'}</p>
          </div>
          <label className="visually-hidden" htmlFor={requestId}>Client project request</label>
          <textarea
            ref={requestRef}
            id={requestId}
            className={project.lockedRequest ? 'request-box is-locked' : 'request-box'}
            value={project.lockedRequest ?? project.request}
            maxLength={20000}
            readOnly={Boolean(project.lockedRequest)}
            placeholder="Describe what the client asked for."
            onChange={(event) => project.setRequest(event.target.value)}
          />
          <div className="example-row" aria-label="Sample requests">
            {DEMO_REQUESTS.map((sample) => (
              <button key={sample.id} className="btn btn-secondary btn-sm" type="button" onClick={() => void project.tryExample(sample.request)}>
                {sample.label}
              </button>
            ))}
          </div>
          <div className="request-actions">
            <button
              id="generate-brief"
              className="btn btn-primary"
              type="button"
              disabled={project.busy.analyse || Boolean(project.lockedRequest)}
              onClick={() => void project.analyse()}
            >
              {project.busy.analyse ? 'Writing the draft…' : 'Generate brief'}
            </button>
            {project.lockedRequest ? (
              <button className="btn btn-secondary" type="button" onClick={() => void project.startNewReview()}>New review</button>
            ) : null}
          </div>
          <p className="privacy">{privacyNote(project.engineStatus)}</p>
          {span?.kind === 'request' ? (
            <div id="evidence-read" className="phrase-read" tabIndex={-1}>
              <p className="phrase-why">
                <StatusIcon kind={selected?.status === 'confirmed' ? 'confirmed' : 'unclear'} />
                <span>
                  {sourceLabel(selected?.evidence)}
                  {'. '}
                  {selected?.key?.startsWith('conflict-')
                    ? `${selected.note || 'This phrase conflicts with another statement.'} “${span.match}”.`
                    : selected?.status === 'confirmed'
                      ? `Confirmed because the client wrote “${span.match}”.`
                      : `Unclear because the client wrote “${span.match}”, and that wording does not settle the decision.`}
                </span>
              </p>
              <p className="phrase-text">
                {span.before}
                <mark ref={markRef}>{span.match}</mark>
                {span.after}
              </p>
            </div>
          ) : span?.kind === 'answer' ? (
            <div id="evidence-read" className="phrase-read" tabIndex={-1}>
              <p className="source-note">Client answer. This quotation is not in the original request, so the request is not highlighted.</p>
              <p className="phrase-text"><mark>{span.match}</mark></p>
            </div>
          ) : selected ? (
            <p id="evidence-read" className="phrase-why" tabIndex={-1}>This finding has no verified phrase in the current request, so nothing is highlighted.</p>
          ) : null}
          {project.document ? (
            <SourceColumn project={project} questions={questions} selected={selected} choose={choose} copyText={copyText} />
          ) : null}
        </section>
        <section className="desk-panel desk-output" aria-labelledby="output-heading">
          <h2 id="output-heading" className="visually-hidden">Project brief</h2>
          <div className="live-region" role="status" aria-live="polite">{progress}{project.savingId ? ' Saving the answer and updating the brief.' : ''}</div>
          {project.error ? (
            <div className="banner" role="alert">
              <p>{expired ? 'This session expired. Your request is still here. Generate the brief again.' : project.error}</p>
              <button className="btn btn-secondary" type="button" onClick={() => void project.analyse({ replace: true })} disabled={project.busy.analyse}>Retry</button>
            </div>
          ) : null}
          {project.busy.analyse && !generated ? (
            <div className="empty-output">
              <h2>Writing the draft</h2>
              <p>The request stays on the left while the brief is prepared.</p>
            </div>
          ) : null}
          {!project.busy.analyse && !generated && !project.error ? (
            <div className="empty-output">
              <h2>The brief will appear here</h2>
              <p>Paste a request, try a sample, then generate the brief. You can edit and copy it without answering questions first.</p>
            </div>
          ) : null}
          {project.document ? (
            <BriefEditor
              document={project.document}
              checklist={project.checklist}
              conflicts={project.conflicts}
              headingRef={briefHeading}
              onDocument={project.updateDocument}
              onChecklist={project.updateChecklist}
              onAccept={project.acceptConflict}
              onAcceptAll={project.acceptAllConflicts}
              onKeep={project.keepConflicts}
              copyText={copyText}
            />
          ) : null}
        </section>
      </div>
    </div>
  );
}

function Metric({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className={`metric-card metric-${tone}`}><span>{label}</span><strong>{value}</strong></div>;
}

function SourceColumn({
  project,
  questions,
  selected,
  choose,
  copyText
}: {
  project: ReturnType<typeof useProject>;
  questions: Question[];
  selected: Requirement | null;
  choose: (item: Requirement) => void;
  copyText: (text: string, label: string) => Promise<void>;
}) {
  const counts = [
    ['confirmed', 'Confirmed', project.confirmedFindings.length],
    ['unclear', 'Unclear', project.unclearFindings.length],
    ['missing', 'Missing', project.missingFindings.length]
  ] as const;

  return (
    <div className="review">
      <div id="finding-summary" className="status-row" tabIndex={-1} aria-label="Finding summary">
        {counts.map(([kind, label, count]) => (
          <a key={kind} className="status-link" href={`#findings-${kind}`}>
            <StatusIcon kind={kind} />
            <span>{count} {label.toLowerCase()}</span>
          </a>
        ))}
        {project.contradictions.filter((item) => item.resolution !== 'resolved').length > 0 ? (
          <a className="status-link" href="#contradictions">
            <StatusIcon kind="conflict" />
            <span>{project.contradictions.filter((item) => item.resolution !== 'resolved').length} contradictions</span>
          </a>
        ) : null}
      </div>

      <FindingGroup id="findings-confirmed" title="Confirmed requirements" kind="confirmed" items={project.confirmedFindings} selected={selected} choose={choose} />
      <FindingGroup id="findings-unclear" title="Unclear requirements" kind="unclear" items={project.unclearFindings} selected={selected} choose={choose} />
      <FindingGroup id="findings-missing" title="Missing decisions" kind="missing" items={project.missingFindings} selected={selected} choose={choose} />

      {project.ambiguities.length > 0 ? (
        <section id="ambiguities" className="review-block" aria-labelledby="ambiguities-heading">
          <h3 id="ambiguities-heading">Ambiguous wording</h3>
          {project.ambiguities.map((item) => (
            <article className="ambiguity" key={item.id}>
              <p className="conflict-label"><StatusIcon kind="unclear" /> {item.label}</p>
              <p>{item.reason}</p>
              <p>
                <button
                  type="button"
                  className="quote-btn"
                  aria-label={`Show this phrase in the request: ${item.quotation}`}
                  onClick={() => choose({
                    key: item.category || item.id,
                    label: item.label,
                    status: 'unclear',
                    note: item.reason,
                    evidence: item.evidence || { sourceType: 'request', quotation: item.quotation }
                  })}
                >
                  {item.quotation}
                </button>
              </p>
              {item.question ? <p>{item.question}</p> : null}
            </article>
          ))}
        </section>
      ) : null}

      {project.contradictions.length > 0 ? (
        <section id="contradictions" className="review-block" aria-labelledby="contradictions-heading">
          <h3 id="contradictions-heading">Contradictions</h3>
          {project.contradictions.map((item) => (
            <article className="conflict" key={item.id}>
              <p className="conflict-label"><StatusIcon kind="conflict" /> <span className="status-chip status-conflict">{item.certainty === 'definite' ? 'Definite conflict' : 'Possible tension'}</span> <span className="status-chip status-conflict">{item.severity || 'medium'} severity</span> <span className="status-chip status-missing">{item.resolution || 'unresolved'}</span></p>
              <p>{item.description}</p>
              <p>
                <button
                  type="button"
                  className="quote-btn"
                  aria-label={`Show this phrase in the request: ${item.firstQuotation}`}
                  onClick={() => choose({
                    key: `conflict-${item.id}-1`,
                    label: 'Contradiction',
                    status: 'unclear',
                    note: item.explanation,
                    evidence: item.firstQuotation ? { sourceType: 'request', quotation: item.firstQuotation } : null
                  })}
                >
                  {item.firstQuotation}
                </button>
              </p>
              <p>
                <button
                  type="button"
                  className="quote-btn"
                  aria-label={`Show this phrase in the request: ${item.secondQuotation}`}
                  onClick={() => choose({
                    key: `conflict-${item.id}-2`,
                    label: 'Contradiction',
                    status: 'unclear',
                    note: item.explanation,
                    evidence: item.secondQuotation ? { sourceType: 'request', quotation: item.secondQuotation } : null
                  })}
                >
                  {item.secondQuotation}
                </button>
              </p>
              <p>{item.explanation}</p>
              <p>{item.question}</p>
            </article>
          ))}
        </section>
      ) : null}

      <section className="review-block clarification-panel" id="clarifications-panel" aria-labelledby="questions-heading">
        <div className="editor-head">
          <h3 id="questions-heading">Questions, optional</h3>
          <button
            className="btn btn-secondary btn-sm"
            type="button"
            disabled={questions.length === 0}
            onClick={() => void copyText(copyQuestionList(questions), 'all questions')}
          >
            Copy all questions
          </button>
        </div>
        {questions.length === 0 ? <p>No open questions. The brief is ready to edit and copy.</p> : (
          <ol className="question-list">
            {questions.map((question) => (
              <li key={question.id}>
                <div className="question-top">
                  <span className={`priority priority-${(question.priority || 'optional').toLowerCase()}`}>{question.priority || 'Optional'}</span>
                  <span className="muted">{question.answered ? 'Answered' : 'Not answered yet'}</span>
                  <button className="btn btn-ghost btn-xs" type="button" aria-label={`Copy question: ${question.text}`} onClick={() => void copyText(question.text, 'question')}>Copy</button>
                </div>
                <p>{question.text}</p>
                {question.reason ? <p className="question-reason">{question.reason}</p> : null}
                <label className="answer-label" htmlFor={`answer-${question.id}`}>Client answer, optional</label>
                <textarea
                  id={`answer-${question.id}`}
                  rows={2}
                  value={project.drafts[question.id] ?? project.answers[question.id] ?? ''}
                  onChange={(event) => project.setDraft(question.id, event.target.value)}
                />
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  aria-label={`Save answer: ${question.text}`}
                  disabled={project.savingId !== null}
                  onClick={() => void project.saveAnswer(question)}
                >
                  {project.savingId === question.id ? 'Saving…' : 'Save answer'}
                </button>
              </li>
            ))}
          </ol>
        )}
        <details className="follow-details">
          <summary>Follow-up questions</summary>
          <p>Follow-ups use a saved answer. They do not replace the brief.</p>
          <button className="btn btn-secondary btn-sm" type="button" disabled={project.busy.followup || Object.keys(project.answers).length === 0} onClick={() => void project.generateFollowUps()}>
            {project.busy.followup ? 'Looking for follow-ups…' : 'Generate follow-ups'}
          </button>
          {project.followUps.length > 0 ? (
            <ul>
              {project.followUps.map((item) => (
                <li key={item.id}>
                  <span className={`priority priority-${(item.priority || 'optional').toLowerCase()}`}>{item.priority}</span>
                  <p>{item.text}</p>
                  <button className="btn btn-ghost btn-xs" type="button" aria-label={`Copy follow-up: ${item.text}`} onClick={() => void copyText(item.text, 'follow-up')}>Copy</button>
                </li>
              ))}
            </ul>
          ) : null}
        </details>
      </section>
    </div>
  );
}

function FindingGroup({
  id,
  title,
  kind,
  items,
  selected,
  choose
}: {
  id: string;
  title: string;
  kind: 'confirmed' | 'unclear' | 'missing';
  items: Requirement[];
  selected: Requirement | null;
  choose: (item: Requirement) => void;
}) {
  return (
    <details className="review-block" id={id} open>
      <summary>
        <StatusIcon kind={kind} />
        {title}
        <span className="count">{items.length}</span>
      </summary>
      {items.length === 0 ? <p>None.</p> : (
        <ul className="finding-list">
          {items.map((item, index) => {
            const quote = quoteOf(item.evidence);
            const active = selected?.key === item.key && selected?.label === item.label;
            return (
              <li key={`${item.key || item.label}-${index}`}>
                <button
                  type="button"
                  className={active ? 'finding is-selected' : 'finding'}
                  aria-pressed={active}
                  onClick={() => choose(item)}
                >
                  <span className={`status-chip status-${kind}`}>{kind}</span>
                  <span className="finding-copy">
                    <strong>{item.label || 'Finding'}</strong>
                    <span>{item.value || item.note || 'Not stated'}</span>
                    {quote ? <span className="finding-quote">{sourceLabel(item.evidence)}: “{quote}”</span> : <span>No quotation</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </details>
  );
}
