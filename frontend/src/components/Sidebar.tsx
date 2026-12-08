'use client';

import {useEffect, useRef, useState} from 'react';
import {Icon, type IconName} from './Icon';

export type HealthState = 'pending' | 'ok' | 'error';

interface SidebarProps {
  open: boolean;
  recordingCount: number;
  health: {state: HealthState; text: string};
  onClose: () => void;
  onNewRecording: () => void;
}

const SECTIONS: {id: string; label: string; icon: IconName}[] = [
  {id: 'library', label: 'Recording library', icon: 'folder'},
  {id: 'workspace', label: 'Meeting analysis', icon: 'grid'},
  {id: 'assistant', label: 'AI assistant', icon: 'chat'},
];

export function Sidebar({open, recordingCount, health, onClose, onNewRecording}: SidebarProps) {
  const [active, setActive] = useState('');
  const closeRef = useRef<HTMLButtonElement>(null);

  // Highlight the nav link of the section currently in view.
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id);
      },
      {rootMargin: '-35% 0px -60% 0px'},
    );
    for (const {id} of SECTIONS) {
      const target = document.getElementById(id);
      if (target) observer.observe(target);
    }
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  return (
    <>
      <aside
        className={`sidebar${open ? ' open' : ''}`}
        id="sidebar"
        aria-label="Sidebar"
        onKeyDown={e => {
          if (e.key === 'Escape' && open) onClose();
        }}
      >
        <div className="brand">
          <span className="brand-mark">
            <Icon name="wave" />
          </span>
          <div className="brand-text">
            <strong>Voice Intelligence</strong>
            <small>Meeting intelligence workspace</small>
          </div>
          <button ref={closeRef} className="icon-btn sidebar-close" type="button" aria-label="Close menu" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>

        <nav className="nav" aria-label="Main">
          <span className="nav-label">Workspace</span>
          <button type="button" className="nav-link" onClick={onNewRecording}>
            <Icon name="plus" />
            New recording
          </button>
          {SECTIONS.map(s => (
            <a key={s.id} href={`#${s.id}`} className={`nav-link${active === s.id ? ' active' : ''}`} onClick={onClose}>
              <Icon name={s.icon} />
              {s.label}
              {s.id === 'library' && <span className="nav-count">{recordingCount}</span>}
            </a>
          ))}
          <span className="nav-label">Developer</span>
          <a href="/docs" className="nav-link" target="_blank" rel="noopener">
            <Icon name="book" />
            API docs
            <Icon name="external" className="icon-sm nav-ext" />
          </a>
        </nav>

        <div className="sidebar-footer">
          <div className="health" data-state={health.state}>
            <span className="dot" aria-hidden="true" />
            <span>{health.text}</span>
          </div>
          <p className="fineprint">Local development only · Use authorized test audio · Cloud credentials stay in the backend.</p>
        </div>
      </aside>
      {open && <div className="scrim" onClick={onClose} />}
    </>
  );
}
