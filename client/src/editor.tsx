import type { RefObject } from 'react';
import {
  addChecklistItem,
  addListItem,
  copyBrief,
  copyChecklist,
  copyQuestionList,
  copySection,
  dismissChecklist,
  editChecklistItem,
  editScalar,
  provenanceLabel,
  removeChecklistItem,
  replaceList,
  setChecklistReviewed,
  type BriefDocument,
  type ChecklistEntry,
  type ListSection,
  type MergeConflict,
  type ScalarSection
} from '../../server/services/briefDocument';

type EditorProps = {
  document: BriefDocument;
  checklist: ChecklistEntry[];
  conflicts: MergeConflict[];
  onDocument: (next: BriefDocument) => void;
  onChecklist: (next: ChecklistEntry[]) => void;
  onAccept: (id: string) => void;
  onAcceptAll: () => void;
  onKeep: () => void;
  copyText: (text: string, label: string) => Promise<void>;
  headingRef: RefObject<HTMLHeadingElement | null>;
};

function Provenance({ item }: { item: { provenance: BriefDocument['title']['provenance']; sourceKey?: string | null } }) {
  return <span className={`provenance provenance-${item.provenance}`}>{provenanceLabel(item)}</span>;
}

function ScalarField({
  id,
  section,
  item,
  rows,
  onChange,
  onCopy
}: {
  id: string;
  section: ScalarSection;
  item: BriefDocument['title'];
  rows?: number;
  onChange: (section: ScalarSection, text: string) => void;
  onCopy: (section: ScalarSection) => void;
}) {
  const label = section === 'title' ? 'Project title' : section[0].toUpperCase() + section.slice(1);
  return (
    <div className="editor-field">
      <div className="editor-head">
        <label htmlFor={id}>{label}</label>
        <Provenance item={item} />
        <button className="btn btn-ghost btn-xs" type="button" aria-label={`Copy ${label}`} onClick={() => onCopy(section)}>Copy</button>
      </div>
      {rows ? (
        <textarea id={id} rows={rows} value={item.text} onChange={(event) => onChange(section, event.target.value)} />
      ) : (
        <input id={id} value={item.text} onChange={(event) => onChange(section, event.target.value)} />
      )}
    </div>
  );
}

function ItemList({
  section,
  legend,
  items,
  onChange,
  onCopy
}: {
  section: ListSection;
  legend: string;
  items: BriefDocument['features'];
  onChange: (next: BriefDocument['features']) => void;
  onCopy: () => void;
}) {
  return (
    <fieldset className="item-editor">
      <div className="editor-head">
        <legend>{legend}</legend>
        <button className="btn btn-ghost btn-xs" type="button" aria-label={`Copy ${legend}`} onClick={onCopy}>Copy</button>
      </div>
      {items.length === 0 ? <p className="hint">To be confirmed</p> : (
        <ul className="item-rows">
          {items.map((item, index) => (
            <li key={item.id}>
              <label className="visually-hidden" htmlFor={`${item.id}-text`}>{legend} {index + 1}</label>
              <textarea id={`${item.id}-text`} rows={2} value={item.text} onChange={(event) => onChange(items.map((row) => row.id === item.id ? { ...row, text: event.target.value, provenance: event.target.value === row.baselineText ? row.baselineProvenance : 'user', edited: event.target.value !== row.baselineText } : row))} />
              <Provenance item={item} />
              <button className="btn btn-ghost btn-xs" type="button" aria-label={`Remove ${legend} ${index + 1}`} onClick={() => onChange(items.filter((row) => row.id !== item.id))}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <button className="btn btn-secondary btn-sm" type="button" aria-label={`Add ${legend} item`} onClick={() => onChange([...items, blankItem(section, items)])}>Add item</button>
    </fieldset>
  );
}

function blankItem(section: ListSection, items: BriefDocument['features']) {
  const holder = {
    title: items[0],
    overview: items[0],
    objective: items[0],
    scope: items,
    features: items,
    deliverables: items,
    responsibilities: items,
    constraints: items[0],
    budget: items[0],
    timeline: items[0],
    acceptanceCriteria: items,
    suggestions: [] as string[]
  } as BriefDocument;
  const added = addListItem(holder, section)[section];
  return added[added.length - 1];
}

export function BriefEditor({
  document,
  checklist,
  conflicts,
  onDocument,
  onChecklist,
  onAccept,
  onAcceptAll,
  onKeep,
  copyText,
  headingRef
}: EditorProps) {
  function changeScalar(section: ScalarSection, text: string) {
    onDocument(editScalar(document, section, text));
  }

  function changeList(section: ListSection, items: BriefDocument['features']) {
    onDocument(replaceList(document, section, items));
  }

  function removeDeliverable(id: string) {
    onChecklist(removeChecklistItem(checklist, id));
    onDocument(dismissChecklist(document, id));
  }

  return (
    <form className="brief-editor" onSubmit={(event) => event.preventDefault()}>
      <div className="editor-head">
        <h2 id="brief-heading" tabIndex={-1} ref={headingRef}>Project brief</h2>
        <button className="btn btn-primary btn-sm" type="button" onClick={() => void copyText(copyBrief(document), 'brief')}>Copy brief</button>
      </div>
      <p className="working-title">
        {document.title.provenance === 'user' && document.title.text !== 'To be confirmed'
          ? `Working title: ${document.title.text}. This is your label, not a name the client confirmed.`
          : 'Working title: Untitled project. The brief still records the title as to be confirmed.'}
      </p>
      <p className="hint">Each label says where the line came from. Editing a line marks it as your change, not as something the client wrote. Unresolved lines stay “To be confirmed”.</p>
      {conflicts.length > 0 ? (
        <div id="merge-note" className="banner" role="region" tabIndex={-1} aria-label="Edits that differ from the latest answer">
          <p>An answer updated fields you had edited. Your text was kept.</p>
          <ul className="conflict-choices">
            {conflicts.map((conflict) => (
              <li key={conflict.id}>
                <p><strong>{conflict.label}</strong></p>
                <p>Your text: {conflict.kept || 'To be confirmed'}</p>
                <p>From the latest review: {conflict.incoming || 'Removed'}</p>
                <button className="btn btn-secondary btn-sm" type="button" onClick={() => onAccept(conflict.id)}>Use the latest review</button>
              </li>
            ))}
          </ul>
          <div className="request-actions">
            <button className="btn btn-secondary btn-sm" type="button" onClick={onKeep}>Keep my edits</button>
            <button className="btn btn-primary btn-sm" type="button" onClick={onAcceptAll}>Use all latest text</button>
          </div>
        </div>
      ) : null}
      <ScalarField id="brief-title" section="title" item={document.title} onChange={changeScalar} onCopy={(section) => void copyText(copySection(document, section), section)} />
      <ScalarField id="brief-overview" section="overview" item={document.overview} rows={3} onChange={changeScalar} onCopy={(section) => void copyText(copySection(document, section), section)} />
      <ScalarField id="brief-objective" section="objective" item={document.objective} rows={2} onChange={changeScalar} onCopy={(section) => void copyText(copySection(document, section), section)} />
      <ItemList section="scope" legend="Scope" items={document.scope} onChange={(items) => changeList('scope', items)} onCopy={() => void copyText(copySection(document, 'scope'), 'scope')} />
      <ItemList section="features" legend="Features" items={document.features} onChange={(items) => changeList('features', items)} onCopy={() => void copyText(copySection(document, 'features'), 'features')} />
      <ItemList section="deliverables" legend="Deliverables" items={document.deliverables} onChange={(items) => changeList('deliverables', items)} onCopy={() => void copyText(copySection(document, 'deliverables'), 'deliverables')} />
      <div className="field-pair">
        <ScalarField id="brief-budget" section="budget" item={document.budget} onChange={changeScalar} onCopy={(section) => void copyText(copySection(document, section), section)} />
        <ScalarField id="brief-timeline" section="timeline" item={document.timeline} onChange={changeScalar} onCopy={(section) => void copyText(copySection(document, section), section)} />
      </div>
      <ScalarField id="brief-constraints" section="constraints" item={document.constraints} rows={2} onChange={changeScalar} onCopy={(section) => void copyText(copySection(document, section), section)} />
      <ItemList section="responsibilities" legend="Responsibilities" items={document.responsibilities} onChange={(items) => changeList('responsibilities', items)} onCopy={() => void copyText(copySection(document, 'responsibilities'), 'responsibilities')} />
      <ItemList section="acceptanceCriteria" legend="Acceptance criteria" items={document.acceptanceCriteria} onChange={(items) => changeList('acceptanceCriteria', items)} onCopy={() => void copyText(copySection(document, 'acceptanceCriteria'), 'acceptance criteria')} />
      {document.suggestions.length > 0 ? (
        <section className="review-block" aria-labelledby="suggestions-heading">
          <h3 id="suggestions-heading">Suggestions</h3>
          <p className="hint">Suggestions are not client decisions. Add one only if you want it in the brief.</p>
          <ul className="finding-list">
            {document.suggestions.map((suggestion) => (
              <li key={suggestion} className="suggestion-row">
                <span className="provenance provenance-suggestion">Suggestion</span>
                <span>{suggestion}</span>
                <button className="btn btn-secondary btn-xs" type="button" aria-label={`Add to features: ${suggestion}`} onClick={() => onDocument(addListItem(document, 'features', suggestion.replace(/^AI suggestion —\s*/i, '')))}>Add to features</button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="review-block" aria-labelledby="checklist-heading">
        <div className="editor-head">
          <h3 id="checklist-heading">Deliverables checklist</h3>
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => void copyText(copyChecklist(checklist), 'checklist')}>Copy checklist</button>
        </div>
        <p className="hint">Three separate marks: whether the client confirmed the deliverable, whether you have reviewed that scope, and whether the work is finished. A check is only the review. It does not mean the work is complete, and it does not confirm what the client said.</p>
        {checklist.length === 0 ? <p>To be confirmed</p> : (
          <ul className="check-list">
            {checklist.map((item) => (
              <li key={item.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={item.reviewed}
                    onChange={(event) => onChecklist(setChecklistReviewed(checklist, item.id, event.target.checked))}
                  />
                  <span className="visually-hidden">Scope reviewed: {item.description || 'deliverable'}</span>
                  <span>{item.reviewed ? 'Scope reviewed' : 'Not reviewed yet'}</span>
                </label>
                <label className="visually-hidden" htmlFor={`${item.id}-text`}>Deliverable description</label>
                <textarea
                  id={`${item.id}-text`}
                  rows={2}
                  value={item.description}
                  onChange={(event) => onChecklist(editChecklistItem(checklist, item.id, event.target.value))}
                />
                <span className={`status-chip status-${item.confirmation === 'confirmed' ? 'confirmed' : 'unclear'}`}>
                  {item.confirmation === 'confirmed' ? 'Client confirmed' : 'Not confirmed by the client'}
                </span>
                <span className="status-chip status-missing">Work not marked complete</span>
                <Provenance item={item} />
                <button className="btn btn-ghost btn-xs" type="button" aria-label={`Remove ${item.description || 'this deliverable'} from the checklist`} onClick={() => removeDeliverable(item.id)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        <button className="btn btn-secondary btn-sm" type="button" onClick={() => onChecklist(addChecklistItem(checklist))}>Add deliverable</button>
      </section>
    </form>
  );
}

export { copyQuestionList };
