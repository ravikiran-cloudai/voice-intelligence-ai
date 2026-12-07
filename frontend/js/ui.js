// Small DOM helpers shared by the app: elements, icons, toasts, theme, formatting.

export const $ = id => document.getElementById(id);

const SVG_NS = 'http://www.w3.org/2000/svg';

export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `icon ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

// el('p', {cls, text, attrs}, ...children). Text is always set safely.
export function el(tag, opts = {}, ...children) {
  const node = document.createElement(tag);
  if (opts.cls) node.className = opts.cls;
  if (opts.text != null) node.textContent = opts.text;
  if (opts.attrs) {
    for (const [key, value] of Object.entries(opts.attrs)) node.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const TOAST_ICONS = {success: 'check-circle', error: 'alert', warning: 'triangle', info: 'info'};

export function toast(message, type = 'info') {
  const box = $('toasts');
  const item = el('div', {
    cls: `toast toast-${type}`,
    attrs: {role: type === 'error' ? 'alert' : 'status'}
  }, icon(TOAST_ICONS[type] ?? 'info', 'toast-icon'), el('p', {text: message}));

  const close = el('button', {
    cls: 'icon-btn toast-close',
    attrs: {type: 'button', 'aria-label': 'Dismiss notification'}
  }, icon('x'));

  let timer;
  const remove = () => {
    clearTimeout(timer);
    item.classList.add('leaving');
    setTimeout(() => item.remove(), 200);
  };
  const schedule = ms => { clearTimeout(timer); timer = setTimeout(remove, ms); };

  close.onclick = remove;
  item.append(close);
  item.addEventListener('mouseenter', () => clearTimeout(timer));
  item.addEventListener('mouseleave', () => schedule(2500));
  box.append(item);
  while (box.children.length > 4) box.firstElementChild.remove();
  schedule(type === 'error' ? 9000 : 4500);
}

export function initTheme() {
  const button = $('theme-toggle');
  const root = document.documentElement;
  const apply = theme => {
    root.dataset.theme = theme;
    const next = theme === 'dark' ? 'light' : 'dark';
    button.replaceChildren(icon(theme === 'dark' ? 'sun' : 'moon'));
    button.setAttribute('aria-label', `Switch to ${next} theme`);
    button.title = `Switch to ${next} theme`;
  };
  apply(root.dataset.theme === 'dark' ? 'dark' : 'light');
  button.onclick = () => {
    const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    apply(theme);
    try { localStorage.setItem('vi-theme', theme); } catch {}
  };
}

// 83500 -> "01:23"; hours are added when needed.
export function formatTime(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = total % 60;
  const pad = n => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

export function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'});
}

export const reducedMotion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches;
