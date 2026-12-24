// Vim-style page navigation: h/j/k/l move a "cursor" between clickable things by
// screen position (left/down/up/right); Enter opens the selected link or button.
// The blinking cursor's line ([data-vim-origin]) is a stop too: moves start there,
// and moving back onto it (or Esc) deselects the link and the cursor blinks there again.
// Inactive while typing in a field or while the terminal pop-up is open.

const SELECTOR = 'a[href], button:not([disabled])';
const CURSOR = 'vim-cursor';
type Dir = 'h' | 'j' | 'k' | 'l';

const visible = (el: HTMLElement) =>
  el.getClientRects().length > 0 &&
  !el.closest('dialog, [hidden], [aria-hidden="true"]') &&
  getComputedStyle(el).visibility !== 'hidden';

const targets = () => [...document.querySelectorAll<HTMLElement>(SELECTOR)].filter(visible);

// Horizontal gap between two rects (0 when they overlap horizontally).
const xGap = (a: DOMRect, b: DOMRect) => Math.max(0, b.left - a.right, a.left - b.right);
const yOverlap = (a: DOMRect, b: DOMRect) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);

function nearest(r: DOMRect, dir: Dir, all: HTMLElement[], skip?: Element | null): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  let bestOff: HTMLElement | null = null; // h/l fallback when nothing is on the same row
  let bestOffScore = Infinity;
  for (const el of all) {
    if (el === skip) continue;
    const c = el.getBoundingClientRect();
    if (dir === 'j' || dir === 'k') {
      const dy = dir === 'j' ? c.top - r.top : r.top - c.top;
      if (dy <= 4 || yOverlap(r, c) > Math.min(r.height, c.height) / 2) continue; // must be on another row
      const score = dy + 2 * xGap(r, c);
      if (score < bestScore) [bestScore, best] = [score, el];
    } else {
      const dx = dir === 'l' ? c.left - r.right : r.left - c.right;
      if (dx < -2) continue;
      if (yOverlap(r, c) > 0) {
        if (dx < bestScore) [bestScore, best] = [dx, el];
      } else {
        const score = dx + 2 * Math.abs(c.top + c.height / 2 - (r.top + r.height / 2));
        if (score < bestOffScore) [bestOffScore, bestOff] = [score, el];
      }
    }
  }
  return best ?? bestOff;
}

const origin = () => {
  const o = document.querySelector<HTMLElement>('[data-vim-origin]');
  return o && o.getClientRects().length ? o : null;
};
// The page's blinking cursor "travels" to the selected link, so hide it meanwhile.
const setAway = (away: boolean) =>
  document.querySelector('[data-vim-cursor]')?.classList.toggle('vim-away', away);

// Back on the status line: drop the link selection; the cursor blinks there again.
function toOrigin() {
  (document.activeElement as HTMLElement | null)?.blur();
  document.querySelector(`.${CURSOR}`)?.classList.remove(CURSOR);
  setAway(false);
}

function select(el: HTMLElement) {
  document.querySelector(`.${CURSOR}`)?.classList.remove(CURSOR);
  el.classList.add(CURSOR);
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  el.addEventListener('blur', () => el.classList.remove(CURSOR), { once: true });
  setAway(true);
}

// When focus leaves the selected link for anything that isn't another vim move,
// the cursor returns to where it started.
addEventListener('focusout', () => {
  requestAnimationFrame(() => {
    if (!document.querySelector(`.${CURSOR}`)) setAway(false);
  });
});

addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && document.querySelector(`.${CURSOR}`) && !document.querySelector('dialog[open]')) {
    toOrigin();
    return;
  }
  const key = ev.key as Dir;
  if (!['h', 'j', 'k', 'l'].includes(key)) return;
  if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
  const t = ev.target as HTMLElement;
  if (t.closest('input, textarea, select, [contenteditable]')) return;
  if (document.querySelector('dialog[open]')) return;

  const all = targets();
  if (!all.length) return;
  ev.preventDefault();

  const current = document.activeElement as HTMLElement | null;
  const o = origin();
  if (current && all.includes(current)) {
    // The status line competes with the links as a destination.
    const next = nearest(current.getBoundingClientRect(), key, o ? [...all, o] : all, current);
    if (next && next === o) toOrigin();
    else if (next) select(next);
    return;
  }
  // First press: move from the blinking cursor's line if the page has one on screen
  // (h/l measure from the cursor itself, j/k from the whole line)…
  const cur = document.querySelector('[data-vim-cursor]');
  const or = (key === 'h' || key === 'l') && cur ? cur.getBoundingClientRect() : o?.getBoundingClientRect();
  if (or && or.bottom > 0 && or.top < innerHeight) {
    const next = nearest(or, key, all);
    if (next) select(next);
    return;
  }
  // …otherwise start at the first clickable thing that's on screen.
  const onScreen = all.find((el) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight;
  });
  select(onScreen ?? all[0]);
});
