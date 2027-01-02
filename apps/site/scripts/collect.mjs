// Collects what the site shows from the files that own it, so that nothing is written twice:
//
//   docs/manual/*.md   the manual                    → /docs/manual/…
//   docs/what-it-does.md  what it does, in full      → /docs/what
//   README.md          trying it                     → /docs/try
//   docs/ROADMAP.md    the versions and their state  → the home page
//   content/           the pages only the site has
//
// It stops with a message when a file no longer has the shape it reads. A page that is quietly missing would be worse.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(site, '../..');
const out = join(site, '.collected');
const github = 'https://github.com/objectstack-ai/hotpsa/blob/main/';
const fail = (message) => {
  console.error(`collect: ${message}`);
  process.exit(1);
};
const read = (path) => readFileSync(join(repo, path), 'utf8');
const write = (path, text) => {
  mkdirSync(dirname(join(out, path)), { recursive: true });
  writeFileSync(join(out, path), text);
};
rmSync(out, { recursive: true, force: true });

/** Links as they work in the repository → links as they work on the site. */
const relink = (text, from) => {
  if (/!\[|<img/.test(text)) fail(`${from} has a picture, and the site does not copy pictures of the repository yet`);
  return text.replace(/\]\((?!https?:|mailto:|#|\/)([^)\s#]+)(#[^)\s]*)?\)/g, (_, path, hash = '') => {
    const file = new URL(path, `file:///${from}`).pathname.slice(1);
    if (!existsSync(join(repo, file))) fail(`${from}: ${path} leads nowhere`);
    if (file === 'docs/what-it-does.md') return `](/docs/what${hash})`;
    if (file === 'README.md' && hash === '#try-it') return '](/docs/try)';
    const page = /^docs\/manual\/([^/]+)\.md$/.exec(file)?.[1];
    return page ? `](/docs/manual/${page}${hash})` : `](${github}${file}${hash})`;
  });
};

// ── The manual ──────────────────────────────────────────────────────────────
// Plain Markdown that the app can show too: the title is its first line, and the sentence below it says what the page is for.
const copy = (from, to) => {
  const [, title, description, body] = /^# (.+)\n\n(.+)\n\n([\s\S]+)$/.exec(read(from)) ?? fail(`${from} does not begin with a title and one line of description`);
  write(to, `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description)}\n---\n\n${relink(body, from)}`);
};
const manual = ['administrator', 'project-accountant', 'project-director', 'project-manager', 'project-team-member', 'numbers'];
for (const file of readdirSync(join(repo, 'docs/manual'))) if (!manual.includes(file.replace(/\.md$/, ''))) fail(`docs/manual/${file} is not in the menu: add it to scripts/collect.mjs`);
for (const page of manual) copy(`docs/manual/${page}.md`, `docs/(manual)/manual/${page}.md`);
copy('docs/what-it-does.md', 'docs/(start)/what.md');

// ── Trying it, from the README ──────────────────────────────────────────────
const tryIt = `${read('README.md')}\n## `.split('\n## Try it\n')[1]?.split('\n## ')[0].trim() ?? fail('README.md has no section "Try it"');
write('docs/(start)/try.md', `---\ntitle: Try the Demo Company\ndescription: Start HotPSA on your own computer, with a small consulting firm in it.\n---\n\n${relink(tryIt, 'README.md')}\n`);

// ── The pages of the site itself ────────────────────────────────────────────
for (const file of readdirSync(join(site, 'content'), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => relative(join(site, 'content'), join(entry.parentPath, entry.name)))) {
  if (!file.endsWith('.md')) fail(`content/${file} is not a page: only .md files are read`);
  const area = file.startsWith('make/') ? 'make' : file.startsWith('run/') || file === 'install.md' ? 'run' : 'start';
  write(`docs/(${area})/${file}`, readFileSync(join(site, 'content', file), 'utf8'));
}

// The areas of the documentation. Each is a tab. The name in brackets is not in the address.
const areas = {
  start: ['Start', 'What it does, and the demo company', ['index', 'what', 'try']],
  manual: ['Manual', 'One page for each position', manual.map((name) => `manual/${name}`)],
  run: ['Install and Run', 'For the administrator of the server', ['install', 'run/backup', 'run/update']],
  make: ['Make It Yours', 'Fields of your own, and AI', ['make/first-change', 'make/assistant']],
};
for (const [area, [title, description, pages]] of Object.entries(areas)) {
  const there = readdirSync(join(out, `docs/(${area})`), { recursive: true }).filter((name) => name.endsWith('.md')).map((name) => name.replace(/\.md$/, ''));
  const wrong = [...there.filter((name) => !pages.includes(name)), ...pages.filter((name) => !there.includes(name))];
  if (wrong.length > 0) fail(`the menu "${title}" and its pages differ: ${wrong.join(', ')}`);
  write(`docs/(${area})/meta.json`, JSON.stringify({ title, description, root: true, pages }));
}
write('docs/meta.json', JSON.stringify({ pages: Object.keys(areas).map((area) => `(${area})`) }));

// ── The roadmap on the home page ────────────────────────────────────────────
// | 0.1 Projects and time. **Built**, not released | keep customers … | done when … |
const plain = (text) => text.replaceAll('**', '').trim();
const table = /^\| Version \|.*\n\|[-| ]+\|\n((?:\|.*\n)+)/m.exec(read('docs/ROADMAP.md'))?.[1] ?? fail('docs/ROADMAP.md has no table that begins with "| Version |"');
const rows = table.trim().split('\n');
const roadmap = [...table.matchAll(/^\| \**(\d+\.\d+)(?:, (updates)| ([^.|*]+))([^|]*)\| ([^|]+)\|[^|]*\|$/gm)].map(([, version, updates, name, state, what]) => ({
  version,
  name: updates ?? name.trim(),
  state: plain(state.replace(/^\.?\**\.?/, '')).replace(/\.$/, ''),
  what: plain(what).replace(/^./, (letter) => letter.toUpperCase()) + '.',
}));
if (roadmap.length !== rows.length) fail(`docs/ROADMAP.md: the table of versions has ${rows.length} rows, and ${roadmap.length} could be read`);
// The documentation is that of this working tree. Each page says so, with the day of its last commit.
const day = execFileSync('git', ['log', '-1', '--format=%cs'], { cwd: repo, encoding: 'utf8' }).trim();
write('home.json', JSON.stringify({ roadmap, day }, null, 2));
console.log(`collect: ${manual.length} pages of the manual, ${roadmap.length} versions`);
