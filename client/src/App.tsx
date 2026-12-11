import { systemThemeNote, useTheme } from './theme';
import type { Accent, Mode } from './types';
import { ProjectProvider, useProject } from './project';
import { AnalysisView, BriefView, FollowUpsView, NotesView, QuestionsView, RequestView } from './views';
import { Modal, UiProvider } from './ui';

const NAV: { id: 'input' | 'analysis' | 'questions' | 'followups' | 'brief' | 'notes'; label: string }[] = [
  { id: 'input', label: 'Request' },
  { id: 'analysis', label: 'Analysis' },
  { id: 'questions', label: 'Questions' },
  { id: 'followups', label: 'Follow-ups' },
  { id: 'brief', label: 'Brief' },
  { id: 'notes', label: 'Notes' }
];

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <path fill="var(--color-accent-ink)" d="M9.2 8.2h8.4l5.4 5.3v10.4a1.2 1.2 0 0 1-1.2 1.2H9.2a1.2 1.2 0 0 1-1.2-1.2V9.4a1.2 1.2 0 0 1 1.2-1.2z" />
      <path fill="currentColor" d="M17.4 8.2V13h5.6" />
      <path fill="currentColor" d="M11.6 17.2h8.6v1.45h-8.6zm0 3.15h6.2v1.45h-6.2z" />
    </svg>
  );
}

function NavIcon({ id }: { id: (typeof NAV)[number]['id'] }) {
  const paths: Record<(typeof NAV)[number]['id'], string> = {
    input: 'M6 7h12M6 12h12M6 17h8',
    analysis: 'M5 19V9m5 10V5m5 14v-7m5 7V8',
    questions: 'M7 8h10M7 12h10M7 16h6',
    followups: 'M7 8h8a3 3 0 0 1 0 6H9l-2 3v-3',
    brief: 'M8 5h6l4 4v10a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
    notes: 'M8 6h8M8 10h8M8 14h5'
  };
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[id]} />
    </svg>
  );
}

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
  const session = project.sessionId ? `Session ${project.sessionId.slice(0, 8)}` : '';
  return (
    <div className="app">
      <div className="shell">
      <aside className="sidebar">
        <a className="brand" href="#input" onClick={() => project.showView('input')}>
          <BrandMark />
          <span>
            <h1>BriefReady</h1>
            <p>Requirement discovery</p>
          </span>
        </a>
        <nav className="work-nav" aria-label="Workspace">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-selected={project.view === item.id}
              onClick={() => project.showView(item.id)}
            >
              <NavIcon id={item.id} />
              {item.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          {session ? <span className="session-chip">{session}</span> : null}
          <button className="btn btn-secondary" type="button" onClick={theme.openSettings}>Settings</button>
          <button className="btn btn-ghost" type="button" onClick={() => void project.resetProject()}>Reset project</button>
        </div>
      </aside>
      <div className="workspace">
        {project.error ? <div className="banner" role="alert">{project.error}</div> : null}
        <main className="stage">
          {project.view === 'input' ? <RequestView /> : null}
          {project.view === 'analysis' ? <AnalysisView /> : null}
          {project.view === 'questions' ? <QuestionsView /> : null}
          {project.view === 'followups' ? <FollowUpsView /> : null}
          {project.view === 'brief' ? <BriefView /> : null}
          {project.view === 'notes' ? <NotesView /> : null}
        </main>
      </div>
      </div>
      <Modal open={theme.askOpen} onClose={theme.finishAsk} labelledBy="theme-ask-title">
        <form
          method="dialog"
          className="confirm-card settings-card"
          onSubmit={(event) => {
            event.preventDefault();
            theme.finishAsk();
          }}
        >
          <h2 id="theme-ask-title">Which theme do you want?</h2>
          <p className="hint">{systemThemeNote()}</p>
          <Appearance mode={theme.mode} accent={theme.accent} onMode={theme.chooseMode} onAccent={theme.chooseAccent} />
          <div className="confirm-actions">
            <button className="btn btn-primary" type="submit">Continue</button>
          </div>
        </form>
      </Modal>
      <Modal open={theme.settingsOpen} onClose={theme.closeSettings} labelledBy="settings-title">
        <form method="dialog" className="confirm-card settings-card" onSubmit={(event) => { event.preventDefault(); theme.closeSettings(); }}>
          <h2 id="settings-title">Settings</h2>
          <Appearance mode={theme.mode} accent={theme.accent} onMode={theme.chooseMode} onAccent={theme.chooseAccent} />
          <p className="hint">{project.engineStatus}</p>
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
