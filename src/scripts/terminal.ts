// Fake zsh session shown in the desktop terminal pop-up. Loaded on first open.
type Post = { name: string; title: string; date: string; href: string };
type Data = {
  prompt: { user: string; host: string };
  socials: { name: string; url: string }[];
  resumeUrl: string;
  posts: Post[];
  profile: { name: string; photo: string; details: [string, string][] };
};

export function boot(root: HTMLElement) {
  const screen = root.querySelector<HTMLElement>('[data-terminal]')!;
  const out = screen.querySelector<HTMLElement>('.out')!;
  const form = screen.querySelector<HTMLFormElement>('.line')!;
  const input = screen.querySelector<HTMLInputElement>('.in')!;
  const ps1Slot = screen.querySelector<HTMLElement>('.ps1')!;
  const titleEl = root.querySelector<HTMLElement>('.title')!;
  const data: Data = JSON.parse(screen.dataset.terminal!);

  const DIRS = ['about', 'blog', 'resume', 'socials'] as const;
  type Dir = (typeof DIRS)[number];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let cwd: '~' | Dir = '~';
  let busy = false;
  const history: string[] = [];
  let histIdx = 0;

  // ---------- rendering helpers ----------
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  const path = () => (cwd === '~' ? '~' : `~/${cwd}`);

  function ps1(): HTMLElement {
    const span = el('span', 'ps1-inner');
    span.append(
      el('span', 'c-user', `${data.prompt.user}@${data.prompt.host}`),
      ' ',
      el('span', 'c-path', path()),
      ' % ',
    );
    return span;
  }

  function refreshPrompt() {
    ps1Slot.replaceChildren(ps1());
    titleEl.textContent = `${data.prompt.user}@${data.prompt.host}: ${path()}`;
  }

  function print(...nodes: (Node | string)[]) {
    const row = el('div', 'row');
    row.append(...nodes);
    out.append(row);
    scrollDown();
    return row;
  }

  const scrollDown = () => (screen.scrollTop = screen.scrollHeight);

  function echoCommand(cmd: string) {
    print(ps1(), el('span', 'c-cmd', cmd)).classList.add('cmd-row');
  }

  // An ls entry. Folders run `ls <dir>` in place; files open a page.
  function entry(label: string, kind: 'dir' | 'file' | 'link', action: () => void, href?: string) {
    const a = el('a', `entry e-${kind}`, label) as HTMLAnchorElement;
    a.href = href ?? '#';
    a.addEventListener('click', (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return; // let browser open new tab
      ev.preventDefault();
      if (!busy) action();
    });
    return a;
  }

  function grid(items: HTMLElement[]) {
    const g = el('div', 'grid');
    g.append(...items);
    return g;
  }

  // ---------- filesystem ----------
  const openUrl = (url: string, newTab = false) => {
    if (newTab) window.open(url, '_blank', 'noopener');
    else location.href = url;
  };

  function dirEntry(d: Dir) {
    if (d === 'about') return entry('about/', 'dir', () => openUrl('/about/'), '/about/');
    if (d === 'resume')
      return entry('resume/', 'dir', () => openUrl(data.resumeUrl, true), data.resumeUrl);
    return entry(`${d}/`, 'dir', () => run(`ls ${d}`), d === 'blog' ? '/blog/' : '#');
  }

  function listing(dir: '~' | Dir): HTMLElement | string {
    switch (dir) {
      case '~':
        return grid(DIRS.map(dirEntry));
      case 'blog': {
        const list = el('div', 'list');
        for (const p of data.posts) {
          const row = el('div', 'lrow');
          row.append(
            el('span', 'c-dim', p.date),
            entry(p.name, 'file', () => openUrl(p.href), p.href),
            el('span', 'c-dim post-title', `# ${p.title}`),
          );
          list.append(row);
        }
        return list;
      }
      case 'resume':
        return grid([
          entry('resume.pdf', 'file', () => openUrl(data.resumeUrl, true), data.resumeUrl),
        ]);
      case 'socials': {
        const list = el('div', 'list');
        for (const s of data.socials) {
          const row = el('div', 'srow');
          const display = s.url.replace(/^mailto:|^https?:\/\/(www\.)?/, '');
          const go = () => openUrl(s.url, !s.url.startsWith('mailto:'));
          const arrow = el('span', 'c-dim arrow', '->');
          row.append(entry(s.name, 'link', go, s.url), arrow, entry(display, 'url', go, s.url));
          list.append(row);
        }
        return list;
      }
      case 'about':
        return grid([entry('README.md', 'file', () => openUrl('/about/'), '/about/')]);
    }
  }

  // Flat filesystem: ~ holds the four folders. Bare folder names resolve from anywhere.
  function resolve(arg: string | undefined, fallback: '~' | Dir = cwd): '~' | Dir | null {
    if (arg === undefined) return fallback;
    if (['~', '~/', '/', '..', '../'].includes(arg)) return '~';
    if (arg === '.' || arg === './') return cwd;
    const a = arg.replace(/^(~\/|\.\.\/|\.\/)/, '').replace(/\/+$/, '');
    return (DIRS as readonly string[]).includes(a) ? (a as Dir) : null;
  }

  function filesIn(dir: '~' | Dir): string[] {
    switch (dir) {
      case '~': return DIRS.map((d) => `${d}/`);
      case 'blog': return data.posts.map((p) => p.name);
      case 'resume': return ['resume.pdf'];
      case 'socials': return data.socials.map((s) => s.name);
      case 'about': return ['README.md'];
    }
  }

  // Resolve a file argument like "blog/foo.md" or "resume.pdf" to a URL.
  function fileUrl(arg: string): { url: string; newTab: boolean } | null {
    const parts = arg.replace(/^~\//, '').split('/');
    const name = parts.pop()!;
    const dir = parts.length ? resolve(parts.join('/')) : cwd;
    if (dir === 'blog') {
      const p = data.posts.find((x) => x.name === name || x.name === `${name}.md`);
      if (p) return { url: p.href, newTab: false };
    }
    if (dir === 'resume' && name === 'resume.pdf') return { url: data.resumeUrl, newTab: true };
    if (dir === 'socials') {
      const s = data.socials.find((x) => x.name === name);
      if (s) return { url: s.url, newTab: !s.url.startsWith('mailto:') };
    }
    if (dir === 'about' && name === 'README.md') return { url: '/about/', newTab: false };
    if (dir === '~' && name === 'about') return { url: '/about/', newTab: false };
    return null;
  }

  // neofetch-style card: photo on the left, details on the right.
  function neofetch(): HTMLElement {
    const p = data.profile;
    const card = el('div', 'nf');
    const img = el('img', 'nf-photo') as HTMLImageElement;
    img.src = p.photo;
    img.alt = p.name;
    img.width = 640;
    img.height = 960;
    img.addEventListener('load', () => scrollDown()); // keep the prompt in view once the photo lays out

    const info = el('div', 'nf-info');
    const head = `${data.prompt.user}@${data.prompt.host}`;
    info.append(el('div', 'c-user', head), el('div', 'c-dim', '-'.repeat(head.length)));

    const rows: [string, string][] = [['Name', p.name], ...p.details];
    for (const [k, v] of rows) {
      const r = el('div', 'nf-row');
      r.append(el('span', 'nf-key', k), el('span', 'c-dim', ': '), el('span', '', v));
      info.append(r);
    }

    const swatches = (cls: string) => {
      const row = el('div', `nf-swatches ${cls}`);
      for (let i = 0; i < 8; i++) row.append(el('i'));
      return row;
    };
    info.append(swatches('normal'), swatches('bright'));
    card.append(img, info);
    return card;
  }

  // ---------- commands ----------
  const commands: Record<string, (args: string[]) => void> = {
    help() {
      const rows: [string, string][] = [
        ['ls [dir]', 'list a folder'],
        ['cd <dir>', 'change folder'],
        ['open <file>', 'open a post, the resume or a link'],
        ['pwd', 'print current folder'],
        ['whoami', 'about me, neofetch-style'],
        ['clear', 'clear the screen'],
      ];
      const list = el('div', 'list');
      for (const [c, d] of rows) {
        const r = el('div', 'lrow');
        r.append(el('span', 'c-green help-cmd', c), el('span', 'c-dim', d));
        list.append(r);
      }
      print(list);
      print(el('span', 'c-dim', 'tip: click any folder or file, or use Tab to complete.'));
    },
    ls(args) {
      const target = args.find((a) => !a.startsWith('-'));
      const dir = resolve(target);
      if (dir === null) return void print(el('span', 'c-red', `ls: ${target}: No such file or directory`));
      if (dir === 'about') return openUrl('/about/');
      print(listing(dir));
    },
    cd([arg]) {
      const dir = resolve(arg, '~');
      if (dir === null) return void print(el('span', 'c-red', `cd: no such file or directory: ${arg}`));
      if (dir === 'about') return openUrl('/about/');
      cwd = dir;
      refreshPrompt();
    },
    pwd() {
      print(cwd === '~' ? `/home/${data.prompt.user}` : `/home/${data.prompt.user}/${cwd}`);
    },
    whoami() {
      print(neofetch());
    },
    clear() {
      out.replaceChildren();
    },
    open([arg]) {
      if (!arg) return void print(el('span', 'c-red', 'usage: open <file>'));
      const dir = resolve(arg);
      if (dir === 'about') return openUrl('/about/');
      if (dir !== null) return commands.ls([arg]);
      const f = fileUrl(arg);
      if (!f) return void print(el('span', 'c-red', `open: ${arg}: No such file or directory`));
      openUrl(f.url, f.newTab);
    },
  };
  commands.cat = commands.open;
  commands.ll = commands.ls;
  commands.neofetch = commands.whoami;

  function exec(line: string) {
    const [cmd, ...args] = line.trim().split(/\s+/);
    if (!cmd) return;
    const fn = commands[cmd];
    if (fn) fn(args);
    else print(el('span', 'c-red', `zsh: command not found: ${cmd}`));
  }

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // Type a command into the prompt, then run it.
  async function run(line: string, { typed = true } = {}) {
    busy = true;
    if (typed && !reduceMotion) {
      input.value = '';
      for (const ch of line) {
        input.value += ch;
        await sleep(45 + Math.random() * 40);
      }
      await sleep(120);
    }
    input.value = '';
    echoCommand(line);
    exec(line);
    history.push(line);
    histIdx = history.length;
    busy = false;
    scrollDown();
    if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  }

  // ---------- input ----------
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (busy) return;
    const line = input.value;
    input.value = '';
    echoCommand(line);
    if (line.trim()) {
      history.push(line);
      histIdx = history.length;
    }
    exec(line);
    scrollDown();
  });

  input.addEventListener('keydown', (ev) => {
    if (busy) {
      ev.preventDefault();
      return;
    }
    if (ev.key === 'ArrowUp' && histIdx > 0) {
      ev.preventDefault();
      input.value = history[--histIdx];
    } else if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      histIdx = Math.min(history.length, histIdx + 1);
      input.value = history[histIdx] ?? '';
    } else if (ev.key === 'Tab') {
      ev.preventDefault();
      complete();
    } else if (ev.key === 'l' && ev.ctrlKey) {
      ev.preventDefault();
      out.replaceChildren();
    }
  });

  function complete() {
    const m = input.value.match(/^(.*?)(\S*)$/)!;
    const [, head, word] = m;
    if (!head.trim()) {
      const hits = Object.keys(commands).filter((c) => c.startsWith(word));
      if (hits.length === 1) input.value = `${hits[0]} `;
      return;
    }
    const slash = word.lastIndexOf('/');
    const dirPart = slash >= 0 ? word.slice(0, slash) : '';
    const base = slash >= 0 ? word.slice(slash + 1) : word;
    const dir = dirPart ? resolve(dirPart) : cwd;
    if (dir === null) return;
    const hits = filesIn(dir).filter((f) => f.startsWith(base));
    if (hits.length === 1) {
      input.value = head + (dirPart ? `${dirPart}/` : '') + hits[0];
    } else if (hits.length > 1) {
      echoCommand(input.value);
      print(grid(hits.map((h) => el('span', h.endsWith('/') ? 'e-dir' : 'e-file', h))));
    }
  }

  // Clicking empty terminal space focuses the prompt (but don't steal text selection).
  screen.addEventListener('click', (ev) => {
    if ((ev.target as HTMLElement).closest('a')) return;
    if (getSelection()?.toString()) return;
    input.focus({ preventScroll: true });
  });

  // ---------- boot ----------
  refreshPrompt();
  (async () => {
    print(el('span', 'c-dim', `Last login: ${new Date().toDateString()} on ttys000`));
    print(el('span', 'c-dim', "Type 'help' for commands, or click a folder. Esc hides."));
    await sleep(reduceMotion ? 0 : 350);
    await run('whoami');
    await sleep(reduceMotion ? 0 : 500);
    await run('ls');
  })();

  return { focus: () => input.focus({ preventScroll: true }) };
}
