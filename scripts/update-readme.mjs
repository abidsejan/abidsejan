// Rewrites the dynamic sections of README.md from live GitHub data.
// Node 20+, zero dependencies. Needs GITHUB_TOKEN (provided by Actions).
import fs from 'node:fs';
import crypto from 'node:crypto';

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
  if (user.bio) bits.push(`<i>${user.bio.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</i>`);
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

  return `### Open source contributions

<sub>Merged pull requests in projects I don't own — **${items.length}** merged across **${groups.size}** ${groups.size === 1 ? 'project' : 'projects'}. This section appears automatically.</sub>

| Project | Stack | Stars | Merged PRs | Latest |
| --- | --- | :---: | :---: | --- |
${rows.join('\n')}

<br/>`;
}

const CYAN = '#00F7FF';
const SANS = `-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif`;
const MONO = `ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`;
const BRANCH = process.env.GITHUB_REF_NAME || 'main';
const ICONS = JSON.parse(fs.readFileSync(new URL('./icons.json', import.meta.url), 'utf8'));

const SHARED_CSS = `.card{fill:#0d1117}.bd{fill:none;stroke:${CYAN};stroke-opacity:.28;stroke-width:1.5}
.lab{font:600 12px ${MONO};fill:${CYAN};letter-spacing:2px}
.mut{font:500 12px ${SANS};fill:#8b949e}
.shine{fill:url(#sh);animation:shine 8s ease-in-out 1.5s infinite}
@keyframes shine{from{transform:translateX(-300px) skewX(-18deg)}to{transform:translateX(1000px) skewX(-18deg)}}`;
const SHINE_DEFS = `<linearGradient id="sh" x1="0" x2="1"><stop offset="0" stop-color="${CYAN}" stop-opacity="0"/><stop offset=".5" stop-color="${CYAN}" stop-opacity=".1"/><stop offset="1" stop-color="${CYAN}" stop-opacity="0"/></linearGradient>`;

function writeAsset(name, svg) {
  fs.mkdirSync('assets', { recursive: true });
  fs.writeFileSync(`assets/${name}`, svg);
  const hash = crypto.createHash('md5').update(svg).digest('hex').slice(0, 8);
  // raw URL + content hash: GitHub's image cache only refreshes when the data actually changed
  return `https://raw.githubusercontent.com/${USER}/${PROFILE_REPO}/${BRANCH}/assets/${name}?v=${hash}`;
}

function languagesSvg(top, sum, repoCount) {
  const W = 880, rowH = 42, H = 74 + top.length * rowH;
  const rows = top.map(([name, bytes], i) => {
    const pct = (bytes / sum) * 100;
    const y = 82 + i * rowH;
    const bw = Math.max(8, Math.round((pct / 100) * 520));
    const icon = ICONS.icons[name] || ICONS.fallback;
    const d = (0.15 + i * 0.12).toFixed(2);
    return `<g transform="translate(30 ${y - 12})"><g class="ic" style="animation-delay:${d}s">${icon}</g></g>
<text class="nm" x="66" y="${y + 5}" style="animation-delay:${d}s">${name.replace(/&/g, '&amp;')}</text>
<rect x="215" y="${y - 5}" width="520" height="10" rx="5" fill="#21262d"/>
<rect class="bar" x="215" y="${y - 5}" width="${bw}" height="10" rx="5" fill="url(#bg)" style="animation-delay:${d}s"/>
<circle class="dot" cx="${215 + bw}" cy="${y}" r="3.2" fill="#fff" style="animation-delay:${(+d + 1.1).toFixed(2)}s"/>
<text class="pc" x="850" y="${y + 5}" text-anchor="end" style="animation-delay:${d}s">${pct.toFixed(1)}%</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Top languages">
<defs><clipPath id="c"><rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="14"/></clipPath>
<linearGradient id="bg" x1="0" x2="1"><stop offset="0" stop-color="#00b8c4"/><stop offset="1" stop-color="${CYAN}"/></linearGradient>${SHINE_DEFS}</defs>
<style>${SHARED_CSS}
.ic{animation:up .7s cubic-bezier(.2,.8,.2,1) both}
.nm{font:600 15px ${SANS};fill:#e6edf3;animation:up .7s cubic-bezier(.2,.8,.2,1) both}
.pc{font:600 14px ${MONO};fill:${CYAN};animation:up .7s ease both}
.bar{transform-box:fill-box;transform-origin:left;animation:grow 1.3s cubic-bezier(.2,.8,.2,1) both}
.dot{animation:blink 2.4s ease-in-out infinite both}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes up{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes blink{0%,100%{opacity:.25}50%{opacity:1}}
</style>
<rect class="card" x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="14"/>
<g clip-path="url(#c)"><text class="lab" x="30" y="38">TOP LANGUAGES</text>
<text class="mut" x="850" y="38" text-anchor="end">by bytes · ${repoCount} most recently pushed public repos</text>
<line x1="30" y1="52" x2="850" y2="52" stroke="${CYAN}" stroke-opacity=".14"/>
${rows.join('\n')}
<rect class="shine" x="0" y="0" width="240" height="${H}"/></g>
<rect class="bd" x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="14"/></svg>`;
}

function activitySvg(calendar) {
  const weeks = calendar.weeks.map((w) => ({
    date: w.contributionDays[0]?.date,
    v: w.contributionDays.reduce((n, d) => n + d.contributionCount, 0),
  }));
  const W = 880, H = 320, x0 = 70, x1 = 840, yT = 128, yB = 270;
  const max = Math.max(1, ...weeks.map((w) => w.v));
  const niceMax = Math.max(4, Math.ceil(max / 4) * 4);
  const step = (x1 - x0) / Math.max(1, weeks.length - 1);
  const P = weeks.map((w, i) => [x0 + i * step, yB - (w.v / niceMax) * (yB - yT)]);
  const cl = (y) => Math.min(yB, Math.max(yT - 6, y));
  let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, cl(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, cl(p2[1] - (p3[1] - p1[1]) / 6)];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  const area = `${d} L${x1} ${yB} L${x0} ${yB} Z`;
  const grid = [0, 1, 2, 3, 4].map((i) => {
    const y = yB - (i / 4) * (yB - yT);
    return `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="${CYAN}" stroke-opacity="${i === 0 ? 0.3 : 0.1}" ${i ? 'stroke-dasharray="3 5"' : ''}/>
<text class="ax" x="${x0 - 12}" y="${y + 4}" text-anchor="end">${Math.round((i / 4) * niceMax)}</text>`;
  });
  let lastM = -1, lastX = -999;
  const months = weeks.map((w, i) => {
    if (!w.date) return '';
    const m = new Date(w.date + 'T00:00:00Z').getUTCMonth();
    if (m === lastM) return '';
    lastM = m;
    if (P[i][0] > x1 - 20 || P[i][0] - lastX < 44) return '';
    lastX = P[i][0];
    return `<text class="ax" x="${P[i][0].toFixed(1)}" y="${yB + 24}" text-anchor="middle">${new Date(Date.UTC(2000, m, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}</text>`;
  });
  const peakIdx = weeks.findIndex((w) => w.v === max);
  const last = P[P.length - 1];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Contribution activity">
<defs><clipPath id="c"><rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="14"/></clipPath>
<linearGradient id="af" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${CYAN}" stop-opacity=".38"/><stop offset="1" stop-color="${CYAN}" stop-opacity="0"/></linearGradient>
<linearGradient id="ls" x1="0" x2="1"><stop offset="0" stop-color="#00b8c4"/><stop offset="1" stop-color="${CYAN}"/></linearGradient>${SHINE_DEFS}</defs>
<style>${SHARED_CSS}
.ax{font:500 11px ${MONO};fill:#8b949e}
.big{font:800 40px ${SANS};fill:#fff;animation:up .8s cubic-bezier(.2,.8,.2,1) both}
.ln{fill:none;stroke:url(#ls);stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;animation:draw 2.6s cubic-bezier(.65,0,.35,1) .3s both;filter:drop-shadow(0 0 5px ${CYAN})}
.ar{fill:url(#af);animation:fade 1.4s ease 1.6s both}
.pk{animation:fade .8s ease 2.4s both}
.ring{transform-box:fill-box;transform-origin:center;animation:ring 2.2s ease-out 2.8s infinite}
.hd{animation:fade .8s ease 2.6s both}
@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes up{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes ring{from{transform:scale(1);opacity:.7}to{transform:scale(4.2);opacity:0}}
</style>
<rect class="card" x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="14"/>
<g clip-path="url(#c)"><text class="lab" x="30" y="38">CONTRIBUTION ACTIVITY</text>
<text class="mut" x="850" y="38" text-anchor="end">last 12 months · contributions per week</text>
<text class="big" x="30" y="92">${calendar.totalContributions.toLocaleString('en-US')}</text>
<text class="mut" x="${30 + calendar.totalContributions.toLocaleString('en-US').length * 25 + 16}" y="90">contributions · peak week ${max}</text>
${grid.join('\n')}
${months.join('')}
<path class="ar" d="${area}"/>
<path class="ln" pathLength="1" d="${d}"/>
<g class="pk"><circle cx="${P[peakIdx][0].toFixed(1)}" cy="${P[peakIdx][1].toFixed(1)}" r="4" fill="#0d1117" stroke="${CYAN}" stroke-width="2"/></g>
<g class="hd"><circle class="ring" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="4" fill="${CYAN}"/>
<circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="4.5" fill="#fff" stroke="${CYAN}" stroke-width="2"/></g>
<rect class="shine" x="0" y="0" width="240" height="${H}"/></g>
<rect class="bd" x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="14"/></svg>`;
}

async function statsSection(user, repos, cc) {
  const stars = repos.reduce((n, r) => n + r.stargazers_count, 0);
  const forks = repos.reduce((n, r) => n + r.forks_count, 0);
  const commits = cc ? cc.totalCommitContributions : '—';
  const contribs = cc ? cc.contributionCalendar.totalContributions : '—';

  return `| Public repos | Stars earned | Forks | Followers | Commits (12 mo) | Contributions (12 mo) | On GitHub since |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **${user.public_repos}** | **${stars}** | **${forks}** | **${user.followers}** | **${commits}** | **${contribs}** | **${new Date(user.created_at).getFullYear()}** |`;
}

async function languageCard(repos) {
  const pool = repos.filter((r) => r.name !== PROFILE_REPO).slice(0, 30);
  const totals = {};
  await Promise.all(
    pool.map(async (r) => {
      const langs = await safe(() => gh(`/repos/${USER}/${r.name}/languages`), {});
      for (const [k, v] of Object.entries(langs)) totals[k] = (totals[k] || 0) + v;
    }),
  );
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  if (!sum) return null;
  const top = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const url = writeAsset('languages.svg', languagesSvg(top, sum, pool.length));
  return `<div align="center">\n<img src="${url}" width="100%" alt="Top languages by bytes" />\n</div>`;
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

  const gqlData = await safe(
    () => gql(
      `query($login:String!){ user(login:$login){ contributionsCollection{
         totalCommitContributions
         contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount } } } } } }`,
      { login: USER },
    ),
    null,
  );
  const cc = gqlData?.user?.contributionsCollection;

  md = inject(md, 'STATS', await statsSection(user, repos, cc));

  const langs = await safe(() => languageCard(repos), null);
  if (langs) md = inject(md, 'LANGS', langs);

  if (cc?.contributionCalendar?.weeks?.length) {
    const url = writeAsset('activity.svg', activitySvg(cc.contributionCalendar));
    md = inject(md, 'GRAPH', `<div align="center">\n<img src="${url}" width="100%" alt="Contribution activity" />\n</div>`);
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
