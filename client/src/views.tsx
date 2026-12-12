import {
  buildClientMessage,
  buildFullBrief,
  buildProjectSummary,
  DEFAULT_CLOSING,
  DEFAULT_GREETING,
  groupQuestions,
  PLACEHOLDER,
  prettyCategory,
  evidenceQuote,
  evidenceSource,
  priorityClass,
  requirementRows,
  requirementText,
  SAMPLES,
  sectionText,
  statusOf
} from './format';
import { useProject } from './project';
import type { Brief, Question } from './types';
import { ClearIcon, CopyButton, CopyIconButton } from './ui';

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty-state">
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

function ClearButton({ label, value, apply, confirm }: { label: string; value: string; apply: (next: string) => void; confirm: boolean }) {
  const { clearText } = useProject();
  return (
    <button
      type="button"
      className="icon-btn clear-icon"
      aria-label={`Clear ${label}`}
      onClick={() => void clearText(label, value, apply, confirm)}
    >
      <ClearIcon />
    </button>
  );
}

export function RequestView() {
  const { request, setRequest, analyse, busy } = useProject();
  return (
    <section data-view="input">
      <div className="panel-head">
        <div>
          <h2>Project description</h2>
          <p className="hint">Paste the client’s message. One click creates a draft brief. Answering questions is optional.</p>
        </div>
      </div>
      <div className="split">
        <div>
          <label className="visually-hidden" htmlFor="request-input">Client project request</label>
          <textarea
            id="request-input"
            maxLength={20000}
            placeholder={PLACEHOLDER}
            value={request}
            onChange={(event) => setRequest(event.target.value)}
          />
          <div className="input-meta">
            <span>{request.length} characters</span>
            <span>Minimum 10 characters</span>
          </div>
        </div>
        <div>
          <p className="field-label">Sample projects</p>
          <div className="samples">
            {SAMPLES.map((sample) => (
              <button key={sample.label} className="chip" type="button" onClick={() => setRequest(sample.request)}>
                {sample.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="panel-foot">
        <button id="analyse-btn" className="btn btn-primary" type="button" disabled={busy.analyse} onClick={() => void analyse()}>
          {busy.analyse ? 'Analysing…' : 'Analyse project'}
        </button>
      </div>
    </section>
  );
}

export function AnalysisView() {
  const { classification, requirements, questions, followUps, busy } = useProject();
  const hasAnalysis = Boolean(classification && requirements);
  return (
    <section data-view="analysis">
      <div className="panel-head">
        <div>
          <h2>Analysis</h2>
          <p className="hint">Confirmed items quote the client. Unclear and missing stay labelled.</p>
        </div>
        {hasAnalysis && requirements ? (
          <CopyButton
            text={buildProjectSummary(classification, requirements, [...questions, ...followUps])}
            label="project summary"
            className="btn-secondary btn-sm"
          />
        ) : null}
      </div>
      {busy.analyse ? (
        <div className="skeleton-stack">
          <div className="skeleton skeleton-lg" />
          <div className="skeleton" />
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
      ) : null}
      {!busy.analyse && !hasAnalysis ? (
        <Empty title="No analysis yet" text="Describe a project on the Request tab, then run the analysis." />
      ) : null}
      {!busy.analyse && hasAnalysis && requirements && classification ? <AnalysisBody /> : null}
    </section>
  );
}

function AnalysisBody() {
  const { classification, requirements } = useProject();
  if (!classification || !requirements) return null;
  const confidence = Math.round((classification.confidence ?? 0) * 100);
  const objective = requirements.objective || {};
  const rows = requirementRows(requirements);
  return (
    <div>
      <div className="category-block">
        <h3>{prettyCategory(classification.category) || 'Not analysed yet'}</h3>
        <div className="confidence">
          <span>{confidence}%</span>
          <div className="confidence-track"><div id="confidence-fill" style={{ width: `${confidence}%` }} /></div>
          <span className="field-label">Confidence</span>
        </div>
      </div>
      <p className="muted">{classification.rationale || ''}</p>
      <ContradictionList items={requirements.contradictions} />
      <div className="objective-block">
        <span className="field-label">Project objective</span>
        <p>{objective.value || 'Not stated by the client.'}</p>
        {evidenceQuote(objective.evidence) ? <p className="evidence">Evidence: "{evidenceQuote(objective.evidence)}" from the {evidenceSource(objective.evidence)}</p> : null}
      </div>
      <div className="requirements-head">
        <span className="field-label">Extracted requirements</span>
        <div className="status-legend">
          <span className="status-chip status-confirmed">Confirmed</span>
          <span className="status-chip status-unclear">Unclear</span>
          <span className="status-chip status-missing">Missing</span>
        </div>
      </div>
      <div className="mini-toolbar">
        {(['confirmed', 'unclear', 'missing'] as const).map((status) => {
          const items = rows.filter(([, requirement]) => requirement.status === status).map(([label, requirement]) => requirementText(label, requirement));
          return <CopyButton key={status} text={sectionText(`${status} requirements`, items)} label={`Copy ${status}`} className="btn-ghost btn-xs" />;
        })}
      </div>
      <div className="requirements-list">
        {rows.map(([label, requirement], index) => {
          const status = statusOf(requirement);
          return (
            <div className="req-row" key={`${label}-${index}`}>
              <div>
                <div className="req-label">{label}</div>
                {requirement.value ? <div className="req-detail">{requirement.value}</div> : null}
                {evidenceQuote(requirement.evidence) ? <div className="req-note">Evidence: "{evidenceQuote(requirement.evidence)}" from the {evidenceSource(requirement.evidence)}</div> : null}
                {!requirement.value && requirement.note ? <div className="req-note">{requirement.note}</div> : null}
              </div>
              <div className="req-actions">
                <CopyIconButton text={requirementText(label, requirement)} label={`${label} requirement`} />
                <span className={`status-chip status-${status}`}>{status}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function QuestionsView() {
  const { questions, questionSearch, setQuestionSearch, clearText } = useProject();
  const term = questionSearch.trim().toLowerCase();
  const shown = term
    ? questions.filter((question) => question.text.toLowerCase().includes(term) || (question.category || '').toLowerCase().includes(term))
    : questions;
  return (
    <section data-view="questions">
      <div className="panel-head">
        <div>
          <h2>Questions to ask the client</h2>
          <p className="hint">Written for the client, ordered by how much they change the work.</p>
        </div>
        <span className="counter">{shown.length} of {questions.length} question{questions.length === 1 ? '' : 's'}</span>
      </div>
      <div className="filter-bar">
        <input
          type="search"
          placeholder="Filter questions"
          aria-label="Filter questions"
          value={questionSearch}
          onChange={(event) => setQuestionSearch(event.target.value)}
        />
        <button
          type="button"
          className="icon-btn clear-icon"
          aria-label="Clear question filter"
          onClick={() => void clearText('question filter', questionSearch, setQuestionSearch, false)}
        >
          <ClearIcon />
        </button>
      </div>
      {questions.length === 0 ? (
        <Empty title="Questions will appear here" text="After analysis, the questions for this project show up in this list." />
      ) : shown.length === 0 ? (
        <Empty title="No questions match this filter" text="Try a different word, or clear the filter to see the full list." />
      ) : (
        <QuestionGroups questions={shown} />
      )}
    </section>
  );
}

export function FollowUpsView() {
  const { followUps, generateFollowUps, busy, sessionId } = useProject();
  return (
    <section data-view="followups">
      <div className="panel-head">
        <div>
          <h2>Follow-up questions</h2>
          <p className="hint">Built from answers already saved. Earlier questions are not asked again.</p>
        </div>
        <button className="btn btn-secondary btn-sm" type="button" disabled={!sessionId || busy.followup} onClick={() => void generateFollowUps()}>
          {busy.followup ? 'Generating…' : 'Generate follow-ups'}
        </button>
      </div>
      {followUps.length === 0 ? (
        <Empty title="Based on the client’s answers" text="Save a few answers, then generate the next questions from those answers." />
      ) : (
        <QuestionGroups questions={followUps} />
      )}
    </section>
  );
}

function QuestionGroups({ questions }: { questions: Question[] }) {
  return (
    <div className="question-groups">
      {groupQuestions(questions).map(([category, items]) => (
        <div className="question-group" key={category}>
          <div className="question-group-head">
            <span>{category}</span>
            <span>
              {items.length} question{items.length === 1 ? '' : 's'}{' '}
              <CopyButton text={sectionText(category, items.map((question) => question.text))} label="Copy section" className="btn-ghost btn-xs" />
            </span>
          </div>
          <div className="question-list">
            {items.map((question) => <QuestionItem key={question.id} question={question} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

function QuestionItem({ question }: { question: Question }) {
  const { answers, drafts, setDraft, saveAnswer, savingId } = useProject();
  const saved = answers[question.id];
  const value = drafts[question.id] ?? saved ?? '';
  return (
    <article className="question-item">
      <div className="q-head">
        <span className="q-cat">{question.category}</span>
        <span className={`priority priority-${priorityClass(question.priority)}`}>{question.priority}</span>
        <CopyIconButton text={question.text} label="question" />
      </div>
      <p className="q-text">{question.text}</p>
      <p className="q-reason">Why it matters: {question.reason}</p>
      <div className="answer-row">
        <input
          className="answer-input"
          type="text"
          maxLength={5000}
          aria-label={`Answer for ${question.text}`}
          placeholder="Type the client's answer…"
          value={value}
          onChange={(event) => setDraft(question.id, event.target.value)}
        />
        <ClearButton label="answer" value={value} apply={(next) => setDraft(question.id, next)} confirm={false} />
        <button className="btn btn-secondary btn-sm" type="button" disabled={savingId === question.id} onClick={() => void saveAnswer(question)}>
          {savingId === question.id ? 'Saving…' : saved ? 'Update answer' : 'Save answer'}
        </button>
      </div>
      {saved && value.trim() !== saved ? <span className="saved-badge">Unsaved edit</span> : saved ? <span className="saved-badge">Saved</span> : null}
    </article>
  );
}

export function BriefView() {
  const { brief, draft, checklist, briefStale, generateBrief, busy, sessionId } = useProject();
  return (
    <section data-view="brief">
      <div className="panel-head">
        <div>
          <h2>Final project brief</h2>
          <p className="hint">Facts stay separate from suggestions.</p>
        </div>
        <div className="card-head-actions">
          {brief ? <CopyButton text={buildFullBrief(brief)} label="full brief" className="btn-secondary btn-sm" /> : null}
          <button className="btn btn-primary btn-sm" type="button" disabled={!sessionId || busy.brief} onClick={() => void generateBrief()}>
            {busy.brief ? 'Generating…' : 'Generate final brief'}
          </button>
        </div>
      </div>
      {brief ? <BriefBody brief={brief} draft={draft} checklist={checklist} /> : (
        <Empty
          title={briefStale ? 'Brief needs a refresh' : 'Ready when you are'}
          text={briefStale
            ? 'An answer changed, so the previous brief was cleared. Generate it again to use the latest answers.'
            : 'Generate a brief with confirmed facts, open questions, risks and suggestions.'}
        />
      )}
    </section>
  );
}

function Fact({ label, value }: { label: string; value?: string }) {
  return (
    <div className="brief-panel">
      <h4>{label}</h4>
      <p>{value || 'To be confirmed'}</p>
    </div>
  );
}

function Checklist({ items }: { items: Array<{ id: string; description: string; confirmation?: string; state?: string; evidenceQuote?: string; evidence?: { quotation?: string } | string | null }> }) {
  if (items.length === 0) return null;
  return (
    <div className="brief-section">
      <h4>Deliverables checklist</h4>
      <ul>
        {items.map((item) => {
          const confirmed = item.confirmation === 'confirmed' || item.state === 'confirmed';
          const quote = item.evidenceQuote || (item.evidence && typeof item.evidence !== 'string' ? item.evidence.quotation : '');
          return (
            <li className="copyable-item" key={item.id}>
              <span>
                <span className={`status-chip status-${confirmed ? 'confirmed' : 'unclear'}`}>
                  {confirmed ? 'Confirmed' : 'Needs confirmation'}
                </span>
                {' '}{item.description}
                {quote ? ` Evidence: "${quote}"` : ''}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ContradictionList({ items }: { items?: import('./types').Contradiction[] }) {
  const open = (items ?? []).filter((item) => item.resolution !== 'resolved');
  if (open.length === 0) return null;
  return (
    <div className="contradiction-list">
      <span className="field-label">Contradictions</span>
      {open.map((item) => (
        <article className="contradiction" key={item.id}>
          <div className="q-head">
            <span className="q-cat">{item.category}</span>
            <span className={`priority priority-${item.certainty === 'definite' ? 'critical' : 'important'}`}>{item.certainty === 'definite' ? 'Definite conflict' : 'Possible tension'}</span>
          </div>
          <p className="q-text">{item.description}</p>
          <p className="evidence">"{item.firstQuotation}"</p>
          <p className="evidence">"{item.secondQuotation}"</p>
          <p className="q-reason">{item.explanation}</p>
          <p className="q-text">{item.question}</p>
        </article>
      ))}
    </div>
  );
}

function BriefList({ title, items, empty, itemLabel, className }: { title: string; items?: string[]; empty: string; itemLabel: string; className: string }) {
  return (
    <div className={className}>
      <div className="item-head">
        <h4>{title}</h4>
        <CopyButton text={sectionText(title, items)} label="Copy section" className="btn-ghost btn-xs" />
      </div>
      <ul>
        {items && items.length > 0 ? items.map((item) => (
          <li className="copyable-item" key={item}>
            <span>{item}</span>
            <CopyIconButton text={item} label={itemLabel} />
          </li>
        )) : <li className="list-empty">{empty}</li>}
      </ul>
    </div>
  );
}

function BriefBody({ brief, draft, checklist }: { brief: Brief; draft: import('./types').DraftBrief | null; checklist: Array<{ id: string; description: string; confirmation?: string; state?: string; evidenceQuote?: string; evidence?: { quotation?: string } | string | null }> }) {
  const overview = draft?.overview || brief.overview || 'No overview available.';
  return (
    <div>
      <div className="brief-grid">
        <Fact label="Objective" value={draft?.objective} />
        <Fact label="Budget" value={draft?.budget} />
        <Fact label="Timeline" value={draft?.timeline} />
        <Fact label="Constraints" value={draft?.constraints} />
      </div>
      <BriefList title="Confirmed scope" items={draft?.confirmedScope} empty="To be confirmed." itemLabel="scope item" className="brief-section" />
      <BriefList title="Confirmed features" items={draft?.confirmedFeatures} empty="To be confirmed." itemLabel="feature" className="brief-section" />
      <BriefList title="Responsibilities" items={draft?.responsibilities} empty="To be confirmed." itemLabel="responsibility" className="brief-section" />
      <Checklist items={checklist} />
      <div className="brief-overview">
        <div className="item-head">
          <span className="field-label">Project overview</span>
          <CopyIconButton text={overview} label="project overview" />
        </div>
        <p>{overview}</p>
      </div>
      <BriefList title="Contradictions" items={brief.contradictions} empty="No contradictions." itemLabel="contradiction" className="brief-section" />
      <div className="brief-grid">
        <BriefList title="Confirmed requirements" items={brief.confirmedRequirements} empty="No confirmed facts yet." itemLabel="confirmed requirement" className="brief-panel hl-confirmed" />
        <BriefList title="Unclear requirements" items={brief.unclearRequirements} empty="Nothing unclear." itemLabel="unclear requirement" className="brief-panel hl-unclear" />
        <BriefList title="Missing requirements" items={brief.missingRequirements} empty="Nothing missing." itemLabel="missing requirement" className="brief-panel hl-missing" />
      </div>
      <div className="brief-columns">
        <BriefList title="Deliverables" items={brief.deliverables} empty="Not yet agreed." itemLabel="deliverable" className="brief-section" />
        <BriefList title="Acceptance criteria" items={draft?.acceptanceCriteria || brief.acceptanceCriteria} empty="To be confirmed." itemLabel="acceptance criterion" className="brief-section" />
        <BriefList title="Remaining questions" items={brief.remainingQuestions} empty="No open questions." itemLabel="remaining question" className="brief-section" />
        <BriefList title="Potential risks" items={brief.risks} empty="No risks identified." itemLabel="risk" className="brief-section" />
        <BriefList title="AI suggestions, not client facts" items={brief.suggestions} empty="No suggestions." itemLabel="suggestion" className="brief-section" />
      </div>
    </div>
  );
}

export function NotesView() {
  const { notes, setNotes, greeting, setGreeting, closing, setClosing, questions, followUps } = useProject();
  const message = buildClientMessage(greeting, closing, [...questions, ...followUps]);
  return (
    <section data-view="notes">
      <div className="panel-head">
        <div>
          <h2>Client conversation</h2>
          <p className="hint">Notes stay in this browser. The preview is the message you can send.</p>
        </div>
      </div>
      <div className="workspace-grid">
        <div className="workspace-field">
          <div className="field-with-action">
            <span className="field-label">Personal notes</span>
            <ClearButton label="personal notes" value={notes} apply={setNotes} confirm />
          </div>
          <textarea rows={3} placeholder="Only visible to you." value={notes} onChange={(event) => setNotes(event.target.value)} />
          <div className="composer-row">
            <div>
              <div className="field-with-action">
                <span className="field-label">Message greeting</span>
                <ClearButton label="greeting" value={greeting} apply={setGreeting} confirm={false} />
              </div>
              <input className="composer-input" type="text" maxLength={300} placeholder={DEFAULT_GREETING} value={greeting} onChange={(event) => setGreeting(event.target.value)} />
            </div>
            <div>
              <div className="field-with-action">
                <span className="field-label">Message closing</span>
                <ClearButton label="closing" value={closing} apply={setClosing} confirm={false} />
              </div>
              <input className="composer-input" type="text" maxLength={300} placeholder={DEFAULT_CLOSING} value={closing} onChange={(event) => setClosing(event.target.value)} />
            </div>
          </div>
        </div>
        <div className="workspace-preview">
          <div className="preview-head">
            <span className="field-label">Message preview</span>
            <CopyButton text={message} label="full message" className="btn-primary btn-sm" />
          </div>
          <pre className="message-preview">{message}</pre>
          <p className="preview-note">The copy includes the greeting, the questions and the closing. Scores, reasons and notes stay here.</p>
        </div>
      </div>
    </section>
  );
}
