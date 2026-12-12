import { systemThemeNote, useTheme } from './theme';
import type { Accent, Mode } from './types';
import { ProjectProvider, useProject } from './project';
import { Workspace } from './workspace';
import { Modal, UiProvider } from './ui';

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
  return (
    <div className="desk">
      <header className="desk-bar">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">Br</span>
          <div>
            <h1>BriefReady</h1>
            <p>Turn one client request into a brief that quotes what they actually said.</p>
          </div>
        </div>
        <div className="desk-actions">
          <button className="btn btn-secondary" type="button" onClick={theme.openSettings}>Settings</button>
          <button className="btn btn-ghost" type="button" onClick={() => void project.resetProject()}>Reset</button>
        </div>
      </header>
      <Workspace />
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
