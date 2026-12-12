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

export function systemThemeNote() {
  const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  return dark
    ? 'Your system is using dark mode. This choice is saved on this device.'
    : 'Your system is using light mode. This choice is saved on this device.';
}

export function useTheme() {
  const [accent, setAccent] = useState<Accent>(readAccent);
  const [mode, setMode] = useState<Mode>(readMode);
  const [askOpen, setAskOpen] = useState(false);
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
