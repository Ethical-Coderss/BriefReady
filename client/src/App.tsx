import { useState } from 'react';
import { systemThemeNote, useTheme } from './theme';
import type { Accent, Mode } from './types';
import { ProjectProvider, useProject } from './project';
import { Workspace } from './workspace';
import { copyBrief } from '../../server/services/briefDocument';
import { Modal, UiProvider, useUi } from './ui';

function Appearance({
  mode,
  accent,
  onMode,
  onAccent
}: {
  mode: Mode;
  accent: Accent;
  onMode: (mode: Mode) => void;
  onAccent: (accent: Accent) => void;
}) {
  return (
    <>
      <fieldset className="settings-group">
        <legend>Light or dark</legend>
        <div className="choice-grid" role="group" aria-label="Light or dark">
          <button type="button" className="choice" aria-pressed={mode === 'light'} onClick={() => onMode('light')}>Light</button>
          <button type="button" className="choice" aria-pressed={mode === 'dark'} onClick={() => onMode('dark')}>Dark</button>
        </div>
      </fieldset>
      <fieldset className="settings-group">
        <legend>Colour</legend>
        <div className="choice-grid choice-grid-3" role="group" aria-label="Accent colour">
          {(['blue', 'green', 'orange'] as const).map((name) => (
            <button
              key={name}
              type="button"
              className={`choice colour-choice colour-${name}`}
              aria-pressed={accent === name}
              onClick={() => onAccent(name)}
            >
              <span className="swatch" aria-hidden="true" />
              {name[0].toUpperCase()}{name.slice(1)}
            </button>
          ))}
        </div>
      </fieldset>
    </>
  );
}

function Shell() {
  const theme = useTheme();
  const project = useProject();
  const { copyText } = useUi();
  const [compactNav, setCompactNav] = useState(false);
  const reviewed = project.checklist.filter((item) => item.reviewed).length;
  return (
    <div className={compactNav ? 'editorial-app is-compact-nav' : 'editorial-app'}>
      <aside className="editorial-sidebar" aria-label="Workspace navigation">
        <a className="editorial-brand" href="#request-panel" aria-label="BriefReady workspace">
          <span className="brand-mark" aria-hidden="true">Br</span>
          <span className="brand-copy"><strong>BriefReady</strong><small>Client work, clarified</small></span>
        </a>
        <p className="nav-caption">WORKSPACE</p>
        <nav className="editorial-nav" aria-label="Workspace sections">
          <a href="#request-panel"><span aria-hidden="true">01</span> Client request</a>
          <a href="#finding-summary"><span aria-hidden="true">02</span> Requirements</a>
          <a href="#clarifications-panel"><span aria-hidden="true">03</span> Clarifications{project.questions.filter((item) => !item.answered).length > 0 ? <b>{project.questions.filter((item) => !item.answered).length}</b> : null}</a>
          <a href="#checklist-heading"><span aria-hidden="true">04</span> Deliverables</a>
        </nav>
        {project.document ? <div className="sidebar-progress" aria-label={`${reviewed} of ${project.checklist.length} deliverables reviewed`}><span>Scope reviewed</span><strong>{reviewed}<small> / {project.checklist.length}</small></strong><div className="progress-track"><span style={{ width: `${project.checklist.length ? (reviewed / project.checklist.length) * 100 : 0}%` }} /></div></div> : null}
        <div className="sidebar-bottom">
          <button className="sidebar-action" type="button" onClick={theme.openSettings}>Settings</button>
          <button className="sidebar-action" type="button" onClick={() => void project.resetProject()}>Reset workspace</button>
          <small>Private by design · Session only</small>
        </div>
        <button className="nav-collapse" type="button" aria-pressed={compactNav} onClick={() => setCompactNav((value) => !value)}>{compactNav ? 'Expand navigation' : 'Collapse navigation'}</button>
      </aside>
      <main className="editorial-main">
        <header className="editorial-header">
          <div className="header-context"><span className="eyebrow">CLIENT WORKSPACE</span><h1>Project brief</h1></div>
          <div className="header-actions">
            <span className={project.engineStatus.startsWith('Gemini') ? 'engine-status is-live' : 'engine-status'}><span aria-hidden="true" />{project.engineStatus}</span>
            {project.document ? <button className="btn btn-secondary" type="button" onClick={() => void copyText(copyBrief(project.document!), 'brief')}>Copy brief</button> : null}
            {project.lockedRequest ? <button className="btn btn-primary" type="button" onClick={() => void project.startNewReview()}>New review</button> : null}
          </div>
        </header>
        <Workspace />
      </main>
      <Modal open={theme.settingsOpen} onClose={theme.closeSettings} labelledBy="settings-title">
        <form method="dialog" className="confirm-card settings-card" onSubmit={(event) => { event.preventDefault(); theme.closeSettings(); }}>
          <h2 id="settings-title">Settings</h2>
          <Appearance mode={theme.mode} accent={theme.accent} onMode={theme.chooseMode} onAccent={theme.chooseAccent} />
          <p className="hint">{project.engineStatus}</p>
          <p className="hint">{systemThemeNote()}</p>
          <div className="confirm-actions">
            <button className="btn btn-secondary" type="submit">Done</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function App() {
  return (
    <UiProvider>
      <ProjectProvider>
        <Shell />
      </ProjectProvider>
    </UiProvider>
  );
}
