'use client';

import {createContext, useCallback, useContext, useMemo, useRef, useState, useSyncExternalStore, type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {Icon, type IconName} from './Icon';

export type ToastKind = 'success' | 'error' | 'warning' | 'info';
export type Notify = (message: string, kind?: ToastKind) => void;

interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
  leaving: boolean;
}

interface ToastApi {
  notify: Notify;
  /** Where toasts render. A modal <dialog> sits in the top layer, so toasts move inside it while open. */
  setHost: (host: HTMLElement | null) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const ICONS: Record<ToastKind, IconName> = {success: 'check-circle', error: 'alert', warning: 'triangle', info: 'info'};
const MAX_TOASTS = 4;

const subscribeNothing = () => () => {};

export function ToastProvider({children}: {children: ReactNode}) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const nextId = useRef(0);
  // True only in the browser, so the portal is never rendered on the server.
  const isClient = useSyncExternalStore(subscribeNothing, () => true, () => false);

  const remove = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems(xs => xs.map(x => (x.id === id ? {...x, leaving: true} : x)));
    setTimeout(() => setItems(xs => xs.filter(x => x.id !== id)), 200);
  }, []);

  const schedule = useCallback(
    (id: number, ms: number) => {
      clearTimeout(timers.current.get(id));
      timers.current.set(id, setTimeout(() => remove(id), ms));
    },
    [remove],
  );

  const notify = useCallback<Notify>(
    (message, kind = 'info') => {
      const id = ++nextId.current;
      setItems(xs => [...xs, {id, message, kind, leaving: false}].slice(-MAX_TOASTS));
      schedule(id, kind === 'error' ? 9000 : 4500);
    },
    [schedule],
  );

  const api = useMemo(() => ({notify, setHost}), [notify]);

  const list = (
    <div className="toasts">
      {items.map(t => (
        <div
          key={t.id}
          className={`toast toast-${t.kind}${t.leaving ? ' leaving' : ''}`}
          role={t.kind === 'error' ? 'alert' : 'status'}
          onMouseEnter={() => clearTimeout(timers.current.get(t.id))}
          onMouseLeave={() => schedule(t.id, 2500)}
        >
          <Icon name={ICONS[t.kind]} className="toast-icon" />
          <p>{t.message}</p>
          <button type="button" className="icon-btn toast-close" aria-label="Dismiss notification" onClick={() => remove(t.id)}>
            <Icon name="x" />
          </button>
        </div>
      ))}
    </div>
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {isClient && createPortal(list, host ?? document.body)}
    </ToastContext.Provider>
  );
}

export function useToasts(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToasts must be used inside <ToastProvider>');
  return ctx;
}
