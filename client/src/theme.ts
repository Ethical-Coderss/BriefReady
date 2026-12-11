import { useState } from 'react';
import type { Accent, Mode } from './types';

function readAccent(): Accent {
  const value = document.documentElement.dataset.theme;
  return value === 'green' || value === 'orange' || value === 'blue' ? value : 'blue';
}

function readMode(): Mode {
  const value = document.documentElement.dataset.mode;
  if (value === 'dark' || value === 'light') return value;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function shouldAsk() {
  try {
    return localStorage.getItem('br-setup') !== '1';
  } catch {
    return true;
  }
}

export function systemThemeNote() {
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  return dark
    ? 'Your system is in dark mode, so this screen opened in dark. Pick a colour, then continue. You can change this later in Settings.'
    : 'Your system is in light mode, so this screen opened in light. Pick a colour, then continue. You can change this later in Settings.';
}

export function useTheme() {
  const [accent, setAccent] = useState<Accent>(readAccent);
  const [mode, setMode] = useState<Mode>(readMode);
  const [askOpen, setAskOpen] = useState(shouldAsk);
  const [settingsOpen, setSettingsOpen] = useState(false);

  function chooseAccent(next: Accent) {
    setAccent(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('br-theme', next); } catch { /* ignore blocked storage */ }
  }

  function chooseMode(next: Mode) {
    setMode(next);
    document.documentElement.dataset.mode = next;
    try { localStorage.setItem('br-mode', next); } catch { /* ignore blocked storage */ }
  }

  function finishAsk() {
    chooseAccent(accent);
    chooseMode(mode);
    try { localStorage.setItem('br-setup', '1'); } catch { /* the choice still applies for this visit */ }
    setAskOpen(false);
  }

  return {
    accent,
    mode,
    askOpen,
    settingsOpen,
    chooseAccent,
    chooseMode,
    finishAsk,
    openSettings: () => setSettingsOpen(true),
    closeSettings: () => setSettingsOpen(false)
  };
}
