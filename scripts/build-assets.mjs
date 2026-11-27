// One-time (re-runnable) generator for the STATIC animated SVG assets:
//   assets/h-*.svg        animated section headings
//   assets/icons-row.svg  floating icon strip under the hero
//   assets/toolkit.svg    animated tech-stack card
//   assets/languages.svg  placeholder (replaced by the daily job)
//   assets/activity.svg   placeholder (replaced by the daily job)
//   scripts/icons.json    language icons used by the daily job
//
// Usage:  npm i lucide-static simple-icons   (anywhere)  then   node scripts/build-assets.mjs
// Only needed if you want to change the toolkit/headings. The README works without re-running it.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'noop.js'));
const si = require('simple-icons');
const OUT = process.env.OUT || process.cwd();
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'scripts'), { recursive: true });

const CYAN = '#00F7FF';
const SANS = `-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif`;
const MONO = `ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`;

// theme-aware variables (dark: bright cyan, light: deeper teal so headings stay readable)
const THEME = `:root{--a:${CYAN};--t:#e6edf3}
@media (prefers-color-scheme: light){:root{--a:#0e7490;--t:#1f2328}}`;

// ---------- icon helpers ----------
function lucide(name) {
  const file = path.join(path.dirname(require.resolve('lucide-static/package.json')), 'icons', `${name}.svg`);
  const raw = fs.readFileSync(file, 'utf8');
  const inner = raw.match(/<svg[\s\S]*?>([\s\S]*?)<\/svg>/)[1];
  // normalise every stroke so it can be "drawn" with dash animation
  return inner.replace(/<(path|circle|rect|line|polyline|polygon|ellipse)\b/g, '<$1 pathLength="1" class="d"');
}
const lucidePlain = (name, stroke = CYAN, w = 2) =>
  `<g fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${lucide(name).replace(/ pathLength="1" class="d"/g, '')}</g>`;

const siPath = (slug) => {
  const icon = si['si' + slug];
  if (!icon) throw new Error('missing simple-icon ' + slug);
  return `<path fill="${CYAN}" d="${icon.path}"/>`;
};
const csharp = `<path d="M12 2.2l8.4 4.85v9.9L12 21.8l-8.4-4.85v-9.9z" fill="none" stroke="${CYAN}" stroke-width="1.6" stroke-linejoin="round"/><text x="12" y="15.2" font-size="8.6" font-weight="800" text-anchor="middle" fill="${CYAN}" font-family="${SANS}">C#</text>`;
const fallbackIcon = lucidePlain('code-xml', CYAN, 2);

// ---------- 1. animated headings ----------
function heading(file, title, icon) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="64" viewBox="0 0 900 64" role="img" aria-label="${title}">
<title>${title}</title>
<defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="0"><stop offset="0" class="s0"/><stop offset=".5" class="s1"/><stop offset="1" class="s0"/></linearGradient></defs>
<style>
${THEME}
.s0{stop-color:var(--a);stop-opacity:0}.s1{stop-color:var(--a);stop-opacity:1}
.ic{fill:none;stroke:var(--a);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.d{stroke-dasharray:1;animation:draw 1.4s cubic-bezier(.65,0,.35,1) .15s both}
.glow{animation:glow 3s ease-in-out 1.6s infinite alternate}
.tx{font:700 28px ${SANS};fill:var(--a);letter-spacing:.2px;animation:slide .8s cubic-bezier(.2,.8,.2,1) .25s both}
.base{fill:var(--a);opacity:.2}
.sw{fill:url(#g);animation:sweep 4.8s linear 1s infinite}
@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes slide{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:none}}
@keyframes glow{from{filter:drop-shadow(0 0 1px var(--a))}to{filter:drop-shadow(0 0 6px var(--a))}}
@keyframes sweep{from{transform:translateX(-180px)}to{transform:translateX(900px)}}
</style>
<g class="glow" transform="translate(4 9) scale(1.75)"><g class="ic">${lucide(icon)}</g></g>
<text class="tx" x="58" y="39">${title}</text>
<rect class="base" x="0" y="60" width="900" height="1.5" rx=".75"/>
<rect class="sw" x="0" y="59.25" width="180" height="3"/>
</svg>`;
  fs.writeFileSync(path.join(OUT, 'assets', file), svg);
}
heading('h-about.svg', 'About me', 'terminal');
heading('h-build.svg', 'What I build', 'layers');
heading('h-toolkit.svg', 'The toolkit', 'layout-grid');
heading('h-projects.svg', 'Open source &amp; projects', 'folder-git-2');
heading('h-numbers.svg', 'By the numbers', 'chart-column');
heading('h-activity.svg', 'Recent activity', 'activity');
heading('h-contact.svg', "Let's build something", 'mail');

// ---------- 2. floating icon strip ----------
(function iconRow() {
  const icons = ['rocket', 'zap', 'laptop', 'sparkles', 'flame'];
  const tiles = icons
    .map((n, i) => {
      const x = 6 + i * 84;
      return `<g transform="translate(${x} 18)"><g class="bob" style="animation-delay:${(i * 0.35).toFixed(2)}s">
<rect class="tile" width="72" height="72" rx="20" style="animation-delay:${(i * 0.35).toFixed(2)}s"/>
<g class="glow" transform="translate(13 13) scale(1.9)" style="animation-delay:${(i * 0.5).toFixed(2)}s"><g class="ic" style="--i:${i}">${lucide(n)}</g></g>
</g></g>`;
    })
    .join('\n');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="430" height="110" viewBox="0 0 430 110" role="img" aria-label="rocket, bolt, laptop, sparkles, flame">
<style>
${THEME}
.tile{fill:var(--a);fill-opacity:.07;stroke:var(--a);stroke-opacity:.38;stroke-width:1.2;animation:tile 3.6s ease-in-out infinite}
.ic{fill:none;stroke:var(--a);stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round}
.d{stroke-dasharray:1;animation:draw 1.5s cubic-bezier(.65,0,.35,1) calc(.2s + var(--i,0) * .18s) both}
.bob{animation:bob 3.6s ease-in-out infinite}
.glow{animation:glow 2.6s ease-in-out infinite alternate}
@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
@keyframes glow{from{filter:drop-shadow(0 0 1px var(--a))}to{filter:drop-shadow(0 0 7px var(--a))}}
@keyframes tile{0%,100%{stroke-opacity:.25}50%{stroke-opacity:.7}}
</style>
${tiles}
</svg>`;
  fs.writeFileSync(path.join(OUT, 'assets', 'icons-row.svg'), svg);
})();

// ---------- 3. toolkit card ----------
(function toolkit() {
  const rows = [
    ['Languages', [['Java', siPath('Openjdk')], ['JavaScript', siPath('Javascript')], ['C++', siPath('Cplusplus')], ['C#', csharp]]],
    ['Frameworks', [['Spring Boot', siPath('Springboot')], ['React', siPath('React')]]],
    ['Databases', [['MySQL', siPath('Mysql')], ['MongoDB', siPath('Mongodb')]]],
    ['Tools', [['Git', siPath('Git')], ['GitHub', siPath('Github')], ['Figma', siPath('Figma')]]],
    ['Learning', [['AI &amp; ML', lucidePlain('brain-circuit', CYAN, 2)]]],
  ];
  const W = 880, LABEL_W = 160, PAD = 18, CHIP_H = 36, GAP = 10;
  const areaX = LABEL_W + 14, areaW = W - areaX - PAD;
  let y = 0, body = '', n = 0;
  rows.forEach(([label, chips], r) => {
    let cx = 0, cy = 0, placed = '';
    chips.forEach(([name, icon]) => {
      const textW = Math.round(name.replace(/&amp;/g, '&').length * 8.1);
      const w = 16 + 20 + 9 + textW + 18;
      if (cx + w > areaW) { cx = 0; cy += CHIP_H + GAP; }
      const d = (n++ * 0.07).toFixed(2);
      placed += `<g transform="translate(${areaX + cx} ${y + 16 + cy})"><g class="chip" style="animation-delay:${d}s">
<rect class="cb" width="${w}" height="${CHIP_H}" rx="10" style="animation-delay:${d}s"/>
<g class="ico" transform="translate(16 8) scale(.83)" style="animation-delay:${d}s">${icon}</g>
<text class="ct" x="${16 + 20 + 9}" y="23">${name}</text></g></g>`;
      cx += w + GAP;
    });
    const rowH = 32 + cy + CHIP_H;
    body += `<text class="lb" x="26" y="${y + rowH / 2 + 5}">${label}</text>`;
    if (r > 0) body += `<line class="dv" x1="0" y1="${y}" x2="${W}" y2="${y}"/>`;
    body += placed;
    y += rowH;
  });
  const H = y;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Toolkit">
<defs>
<clipPath id="c"><rect x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="14"/></clipPath>
<linearGradient id="sh" x1="0" x2="1"><stop offset="0" stop-color="${CYAN}" stop-opacity="0"/><stop offset=".5" stop-color="${CYAN}" stop-opacity=".12"/><stop offset="1" stop-color="${CYAN}" stop-opacity="0"/></linearGradient>
</defs>
<style>
.card{fill:#0d1117}
.bd{fill:none;stroke:${CYAN};stroke-opacity:.28;stroke-width:1.5}
.dv{stroke:${CYAN};stroke-opacity:.14}
.lb{font:700 16px ${SANS};fill:#e6edf3}
.cb{fill:#161b22;stroke:${CYAN};stroke-opacity:.3;stroke-width:1.2;animation:pulse 4s ease-in-out infinite}
.ct{font:600 14px ${SANS};fill:#e6edf3}
.chip{animation:up .7s cubic-bezier(.2,.8,.2,1) both}
.ico{animation:ipulse 3.2s ease-in-out infinite;transform-box:fill-box}
.shine{fill:url(#sh);animation:shine 7s ease-in-out 1.2s infinite}
@keyframes up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes pulse{0%,100%{stroke-opacity:.22}50%{stroke-opacity:.6}}
@keyframes ipulse{0%,100%{opacity:.82}50%{opacity:1}}
@keyframes shine{from{transform:translateX(-300px)}to{transform:translateX(${W + 100}px)}}
</style>
<rect class="card" x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="14"/>
<g clip-path="url(#c)">${body}<rect class="shine" x="0" y="0" width="260" height="${H}" transform="skewX(-18)"/></g>
<rect class="bd" x="0.75" y="0.75" width="${W - 1.5}" height="${H - 1.5}" rx="14"/>
</svg>`;
  fs.writeFileSync(path.join(OUT, 'assets', 'toolkit.svg'), svg);
})();

// ---------- 4. placeholders for the daily-generated cards ----------
function placeholder(file, label) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="120" viewBox="0 0 880 120">
<style>.t{font:600 15px ${MONO};fill:${CYAN};animation:b 2s ease-in-out infinite}@keyframes b{50%{opacity:.35}}</style>
<rect x=".75" y=".75" width="878.5" height="118.5" rx="14" fill="#0d1117" stroke="${CYAN}" stroke-opacity=".28" stroke-width="1.5"/>
<text class="t" x="440" y="65" text-anchor="middle">${label}</text></svg>`;
  fs.writeFileSync(path.join(OUT, 'assets', file), svg);
}
placeholder('languages.svg', '&gt; language stats generate on first auto-refresh…');
placeholder('activity.svg', '&gt; activity graph generates on first auto-refresh…');

// ---------- 5. language icon map for the daily job ----------
const map = {
  JavaScript: siPath('Javascript'), TypeScript: siPath('Typescript'), Java: siPath('Openjdk'), 'C++': siPath('Cplusplus'),
  'C#': csharp, C: siPath('C'), Python: siPath('Python'), HTML: siPath('Html5'), CSS: siPath('Css'), SCSS: siPath('Sass'),
  PHP: siPath('Php'), Kotlin: siPath('Kotlin'), Dart: siPath('Dart'), Go: siPath('Go'), Rust: siPath('Rust'),
  Shell: siPath('Gnubash'), Dockerfile: siPath('Docker'), Vue: siPath('Vuedotjs'), Swift: siPath('Swift'),
  Ruby: siPath('Ruby'), Lua: siPath('Lua'), 'Jupyter Notebook': siPath('Jupyter'),
};
fs.writeFileSync(path.join(OUT, 'scripts', 'icons.json'), JSON.stringify({ icons: map, fallback: fallbackIcon }, null, 1));
console.log('assets built in', path.join(OUT, 'assets'));
