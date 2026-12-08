'use client';

import {useSyncExternalStore} from 'react';
import {formatTime} from '@/lib/format';
import {Icon} from './Icon';

type Theme = 'light' | 'dark';

// The theme lives on <html data-theme>, set before first paint by the script in layout.tsx.
function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  return () => observer.disconnect();
}
const readTheme = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

function useTheme(): [Theme, () => void] {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, (): Theme => 'light');
  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('vi-theme', next);
    } catch {
      // Storage can be unavailable (private mode); the theme still switches.
    }
  };
  return [theme, toggle];
}

interface TopbarProps {
  subtitle: string;
  activity: string | null;
  recordingSeconds: number | null;
  navOpen: boolean;
  onOpenNav: () => void;
  onNewRecording: () => void;
}

export function Topbar({subtitle, activity, recordingSeconds, navOpen, onOpenNav, onNewRecording}: TopbarProps) {
  const [theme, toggleTheme] = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';

  return (
    <header className="topbar">
      <button
        className="icon-btn menu-btn"
        type="button"
        aria-label="Open menu"
        aria-controls="sidebar"
        aria-expanded={navOpen}
        onClick={onOpenNav}
      >
        <Icon name="menu" />
      </button>
      <div className="topbar-title">
        <h1>Meeting workspace</h1>
        <p>{subtitle}</p>
      </div>
      <div className="topbar-actions">
        {activity && (
          <div className="activity">
            <span className="spinner" aria-hidden="true" />
            <span>{activity}</span>
          </div>
        )}
        {recordingSeconds !== null && (
          <button type="button" className="rec-pill" onClick={onNewRecording}>
            <span className="rec-dot" aria-hidden="true" />
            Recording <span>{formatTime(recordingSeconds * 1000)}</span>
          </button>
        )}
        <button type="button" className="btn btn-primary btn-sm new-rec-btn" onClick={onNewRecording}>
          <Icon name="plus" />
          <span>New recording</span>
        </button>
        <button
          className="icon-btn"
          id="theme-toggle"
          type="button"
          aria-label={`Switch to ${next} theme`}
          title={`Switch to ${next} theme`}
          onClick={toggleTheme}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
      </div>
      {activity && (
        <div className="progress">
          <span />
        </div>
      )}
    </header>
  );
}
