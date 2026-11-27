// Rewrites the dynamic sections of README.md from live GitHub data.
// Node 20+, zero dependencies. Needs GITHUB_TOKEN (provided by Actions).
import fs from 'node:fs';

const USER = process.env.GH_USER || 'abidsejan';
const TOKEN = process.env.GITHUB_TOKEN;
const PROFILE_REPO = USER; // the special <user>/<user> repo (bot commits are hidden from activity)
const gif = (code) => `https://fonts.gstatic.com/s/e/notoemoji/latest/${code}/512.gif`;

const headers = {
  'User-Agent': 'readme-updater',
  Accept: 'application/vnd.github+json',
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

const gh = async (path) => {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json();
};

const gql = async (query, variables) => {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`graphql -> ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(json.errors[0].message);
  return json.data;
};

// Returns `fallback` (default undefined) instead of throwing, so one failed API never wipes a section.
const safe = async (fn, fallback) => {
  try { return await fn(); } catch (e) { console.warn('skipped:', e.message); return fallback; }
};

const inject = (src, tag, body) =>
  src.replace(
    new RegExp(`(<!--${tag}_START-->)[\\s\\S]*?(<!--${tag}_END-->)`),
    (_, a, b) => `${a}\n${body}${body ? '\n' : ''}${b}`,
  );

const esc = (s = '') => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const fmtDate = (d) =>
  new Date(d).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric' });

// language -> simple-icons slug for shields.io badges
const LOGOS = {
  JavaScript: 'javascript', TypeScript: 'typescript', Java: 'openjdk', 'C++': 'cplusplus', 'C#': 'csharp',
  C: 'c', Python: 'python', HTML: 'html5', CSS: 'css3', SCSS: 'sass', PHP: 'php', Kotlin: 'kotlin',
  Dart: 'dart', Go: 'go', Rust: 'rust', Shell: 'gnubash', Dockerfile: 'docker', Vue: 'vuedotjs',
  Swift: 'swift', Ruby: 'ruby', Lua: 'lua', 'Jupyter Notebook': 'jupyter',
};

async function allOwnRepos() {
  const out = [];
  for (let page = 1; page <= 5; page++) {
    const batch = await gh(`/users/${USER}/repos?per_page=100&sort=pushed&type=owner&page=${page}`);
    out.push(...batch);
    if (batch.length < 100) break;
  }
  return out.filter((r) => !r.fork);
}

// ---------- sections ----------

function bioSection(user) {
  const bits = [];
  if (user.bio) bits.push(`<i>${esc(user.bio)}</i>`);
  return bits.length ? `<br/>\n${bits.join('<br/>')}\n<br/><br/>` : '<br/>';
}

function projectsSection(repos) {
  const rows = repos
    .filter((r) => r.name !== PROFILE_REPO && !r.archived)
    .slice(0, 6)
    .map((r) => {
      const links = `[${r.name}](${r.html_url})${r.homepage ? ` · [live ↗](${r.homepage})` : ''}`;
      const desc = trunc(esc(r.description) || (r.homepage ? 'Deployed — see the live build.' : '—'), 110);
      return `| ${links} | ${desc} | ${r.language || '—'} | ${r.stargazers_count} | ${fmtDate(r.pushed_at)} |`;
    });
  return `| Project | What it is | Stack | Stars | Last push |\n| --- | --- | --- | :---: | --- |\n${rows.join('\n')}`;
}

async function openSourceSection() {
  const q = encodeURIComponent(`author:${USER} type:pr is:merged -user:${USER}`);
  const data = await gh(`/search/issues?q=${q}&sort=updated&order=desc&per_page=100`);
  const items = data.items || [];
  if (!items.length) return ''; // no merged PRs elsewhere -> the whole section disappears

  const groups = new Map();
  for (const it of items) {
    const full = it.repository_url.replace('https://api.github.com/repos/', '');
    const g = groups.get(full) || { full, count: 0, latest: it };
    g.count += 1;
    groups.set(full, g);
  }
  const top = [...groups.values()].slice(0, 8);
  await Promise.all(
    top.map(async (g) => {
      const info = await safe(() => gh(`/repos/${g.full}`), null);
      g.stars = info?.stargazers_count ?? 0;
      g.lang = info?.language || '—';
    }),
  );

  const rows = top.map((g) => {
    const t = trunc(esc(g.latest.title), 70);
    return `| [${g.full}](https://github.com/${g.full}) | ${g.lang} | ⭐ ${g.stars} | **${g.count}** | [${t}](${g.latest.html_url}) · ${fmtDate(g.latest.closed_at)} |`;
  });

  return `## <img src="${gif('1f91d')}" width="30" align="center" /> Open Source Contributions

<sub>Merged pull requests in projects I don't own — **${items.length}** merged across **${groups.size}** ${groups.size === 1 ? 'project' : 'projects'}. This section appears automatically.</sub>

| Project | Stack | Stars | Merged PRs | Latest |
| --- | --- | :---: | :---: | --- |
${rows.join('\n')}

<br/>`;
}

async function statsSection(user, repos) {
  const stars = repos.reduce((n, r) => n + r.stargazers_count, 0);
  const forks = repos.reduce((n, r) => n + r.forks_count, 0);

  const gqlData = await safe(
    () => gql(
      `query($login:String!){ user(login:$login){ contributionsCollection{
         totalCommitContributions
         contributionCalendar{ totalContributions } } } }`,
      { login: USER },
    ),
    null,
  );
  const cc = gqlData?.user?.contributionsCollection;
  const commits = cc ? cc.totalCommitContributions : '—';
  const contribs = cc ? cc.contributionCalendar.totalContributions : '—';

  return `| Public repos | Stars earned | Forks | Followers | Commits (12 mo) | Contributions (12 mo) | On GitHub since |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **${user.public_repos}** | **${stars}** | **${forks}** | **${user.followers}** | **${commits}** | **${contribs}** | **${new Date(user.created_at).getFullYear()}** |`;
}

async function languageSections(repos) {
  const totals = {};
  await Promise.all(
    repos
      .filter((r) => r.name !== PROFILE_REPO)
      .slice(0, 30)
      .map(async (r) => {
        const langs = await safe(() => gh(`/repos/${USER}/${r.name}/languages`), {});
        for (const [k, v] of Object.entries(langs)) totals[k] = (totals[k] || 0) + v;
      }),
  );
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  if (!sum) return null;

  const sorted = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 6);
  const pad = Math.max(...top.map(([k]) => k.length));
  const bars = top.map(([k, v]) => {
    const pct = (v / sum) * 100;
    const filled = Math.max(pct > 0 ? 1 : 0, Math.round(pct / 5));
    return `${k.padEnd(pad)}  ${'█'.repeat(filled)}${'░'.repeat(20 - filled)}  ${pct.toFixed(1).padStart(5)}%`;
  });

  const badges = sorted.slice(0, 8).map(([k]) => {
    const logo = LOGOS[k] ? `&logo=${LOGOS[k]}` : '';
    return `<img src="https://img.shields.io/badge/${encodeURIComponent(k).replace(/-/g, '--')}-0d1117?style=for-the-badge${logo}&logoColor=00F7FF" />`;
  });

  return { bars: '```text\n' + bars.join('\n') + '\n```', badges: badges.join('\n') };
}

async function activitySection() {
  const events = await gh(`/users/${USER}/events/public?per_page=50`);
  const lines = [];
  for (const e of events) {
    if (e.repo.name === `${USER}/${PROFILE_REPO}`) continue; // skip the bot's own commits
    const repo = e.repo.name;
    const p = e.payload || {};
    let text = null;
    if (e.type === 'PushEvent') {
      const n = p.size ?? p.commits?.length ?? 1;
      text = `pushed ${n} commit${n === 1 ? '' : 's'} → ${repo}`;
    } else if (e.type === 'PullRequestEvent') {
      const verb = p.pull_request?.merged ? 'merged' : p.action;
      text = `${verb} PR #${p.number} → ${repo}`;
    } else if (e.type === 'CreateEvent') {
      text = p.ref_type === 'repository' ? `created repo ${repo}` : `created ${p.ref_type} ${p.ref ?? ''} → ${repo}`.replace('  ', ' ');
    } else if (e.type === 'IssuesEvent') {
      text = `${p.action} issue #${p.issue?.number} → ${repo}`;
    } else if (e.type === 'ForkEvent') {
      text = `forked ${repo}`;
    } else if (e.type === 'WatchEvent') {
      text = `starred ${repo}`;
    } else if (e.type === 'ReleaseEvent') {
      text = `released ${p.release?.tag_name} → ${repo}`;
    }
    if (!text) continue;
    const day = new Date(e.created_at).toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', day: '2-digit', month: 'short' });
    const line = `> ${day}  ·  ${text}`;
    if (!lines.includes(line)) lines.push(line);
    if (lines.length === 6) break;
  }
  if (!lines.length) lines.push('> no recent public activity');
  return '```text\n' + lines.join('\n') + '\n```';
}

// ---------- main ----------

async function main() {
  let md = fs.readFileSync('README.md', 'utf8');

  const user = await gh(`/users/${USER}`);
  const repos = await allOwnRepos();

  md = inject(md, 'BIO', bioSection(user));
  md = inject(md, 'PROJECTS', projectsSection(repos));

  const oss = await safe(openSourceSection, undefined);
  if (oss !== undefined) md = inject(md, 'OSS', oss);

  md = inject(md, 'STATS', await statsSection(user, repos));

  const langs = await safe(() => languageSections(repos), null);
  if (langs) {
    md = inject(md, 'LANGS', langs.bars);
    md = inject(md, 'TOPLANGS', langs.badges);
  }

  const activity = await safe(activitySection, null);
  if (activity) md = inject(md, 'ACTIVITY', activity);

  const stamp = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', year: 'numeric',
  }).format(new Date());
  md = inject(md, 'UPDATED', `⚡ Auto-refreshed by a GitHub Action — last run ${stamp} (Asia/Dhaka).`);

  fs.writeFileSync('README.md', md);
  console.log('README updated:', stamp);
}

main().catch((e) => { console.error(e); process.exit(1); });
