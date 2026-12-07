// AI assistant panel: chat log, suggestions, composer and evidence citations.
import {$, el, icon, formatTime} from './ui.js?v=6';

export {formatTime};

export function createChat({rid, run, status, api, player, openSegment}) {
  const log = $('chat-log'), question = $('question'), empty = $('chat-empty');
  const count = $('char-count'), form = $('ask-form');
  const suggestions = () => $('suggestions').querySelectorAll('button');
  let selected = '';

  const scroll = () => { log.scrollTop = log.scrollHeight; };
  const refreshEmpty = () => { empty.hidden = log.childElementCount > 0; };

  function autosize() {
    question.style.height = 'auto';
    question.style.height = `${Math.min(question.scrollHeight, 168)}px`;
    count.textContent = `${question.value.length} / 1000`;
  }

  function clear() {
    log.replaceChildren();
    question.value = '';
    autosize();
    refreshEmpty();
  }

  function select(id) {
    if (id === selected) return;
    selected = id;
    clear();
  }

  function sync(locked) {
    const off = locked || !rid();
    for (const id of ['question', 'top-k', 'ask', 'clear-chat']) $(id).disabled = off;
    for (const b of suggestions()) b.disabled = off;
  }

  const avatar = () => el('span', {cls: 'ai-avatar sm', attrs: {'aria-hidden': 'true'}}, icon('sparkles'));

  function add(node) { log.append(node); refreshEmpty(); scroll(); return node; }

  function userMessage(text) {
    return add(el('div', {cls: 'msg msg-user'},
      el('div', {cls: 'bubble'}, el('span', {cls: 'sr-only', text: 'You: '}), text)));
  }

  function thinking() {
    return add(el('div', {cls: 'msg msg-ai'}, avatar(),
      el('div', {cls: 'bubble typing', attrs: {'aria-label': 'AI assistant is thinking'}},
        el('span'), el('span'), el('span'))));
  }

  function errorMessage(text) {
    return add(el('div', {cls: 'msg msg-ai'}, avatar(),
      el('div', {cls: 'bubble bubble-error'},
        el('div', {cls: 'badge badge-danger'}, icon('alert'), 'Request failed'),
        el('p', {text}))));
  }

  function citations(list, id) {
    const details = el('details', {cls: 'evidence'});
    details.append(el('summary', {},
      icon('text'),
      `${list.length} evidence source${list.length === 1 ? '' : 's'}`,
      icon('chevron', 'chev')));
    for (const c of list) {
      const stamp = el('button', {
        cls: 'ts', attrs: {type: 'button', title: 'Play from this moment'}
      }, icon('play'), `${formatTime(c.start_ms)} – ${formatTime(c.end_ms)}`);
      stamp.onclick = () => { if (rid() === id) player.seekTo(c.start_ms); };

      const view = el('button', {cls: 'link-btn', attrs: {type: 'button'}}, 'View in transcript');
      view.onclick = () => { if (rid() === id) openSegment(c.segment_id); };

      details.append(el('div', {cls: 'cite'},
        el('div', {cls: 'cite-head'}, stamp,
          el('span', {cls: 'muted small', text: `Segment ${c.segment_id} · Speaker ${c.speaker_id ?? 'unknown'}`}),
          view),
        el('p', {text: c.text})));
    }
    return details;
  }

  function copyButton(text) {
    const button = el('button', {
      cls: 'icon-btn copy-btn', attrs: {type: 'button', 'aria-label': 'Copy answer', title: 'Copy answer'}
    }, icon('copy'));
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(text);
        button.replaceChildren(icon('check'));
        setTimeout(() => button.replaceChildren(icon('copy')), 1500);
        status('Answer copied.', 'success');
      } catch {
        status('Copy failed. Select the text to copy it manually.', 'error');
      }
    };
    return button;
  }

  function answerMessage(result, id) {
    const answered = result.status === 'answered';
    const bubble = el('div', {cls: 'bubble'},
      el('div', {cls: 'bubble-head'},
        answered
          ? el('div', {cls: 'badge badge-success'}, icon('check-circle'), 'Answered from transcript')
          : el('div', {cls: 'badge badge-warning'}, icon('triangle'), 'Insufficient evidence'),
        copyButton(result.answer)),
      el('p', {cls: 'answer', text: result.answer}));
    const list = result.citations ?? [];
    if (list.length) bubble.append(citations(list, id));
    return add(el('div', {cls: 'msg msg-ai'}, avatar(),
      el('span', {cls: 'sr-only', text: 'AI assistant: '}), bubble));
  }

  for (const b of suggestions()) {
    b.onclick = () => {
      question.value = b.dataset.question;
      autosize();
      form.requestSubmit();
    };
  }

  question.addEventListener('input', autosize);
  question.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  $('clear-chat').onclick = () => { clear(); question.focus(); };

  form.onsubmit = e => {
    e.preventDefault();
    const id = rid(), q = question.value.trim(), k = Number($('top-k').value);
    if (!id || !q || q.length > 1000) return;
    void run('Retrieving evidence and generating answer…', async () => {
      userMessage(q);
      question.value = '';
      autosize();
      const pending = thinking();
      try {
        const result = await api.ask(id, q, k);
        if (result.recording_id !== id || rid() !== id) throw new Error('Recording response mismatch');
        pending.remove();
        answerMessage(result, id);
        if (result.status === 'answered') status('Answer ready.', 'success');
        else status('No sufficient evidence returned. Check indexing and question.', 'warning');
      } catch (err) {
        pending.remove();
        errorMessage(err.message || 'AI request failed');
        throw err;
      }
    });
  };

  autosize();
  refreshEmpty();
  return {sync, select};
}
