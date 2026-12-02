// Draws the last 12 months of GitHub contributions as an axonometric "site plan":
// one plot per day, a block wherever there was work, amber roofs, today's plot pulsing.
// Runs daily in .github/workflows/activity.yml. No dependencies.
// Usage: GITHUB_TOKEN=... node tools/activity.mjs [login] [outFile]
import { readFile, writeFile } from "node:fs/promises";

const login = process.argv[2] || "Adem-Belguith";
const outFile = process.argv[3] || "assets/activity.svg";
const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error("GITHUB_TOKEN is required");

const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount weekday}}}}}}`;
const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-activity" },
  body: JSON.stringify({ query, variables: { login } }),
});
const json = await res.json();
if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
const cal = json.data.user.contributionsCollection.contributionCalendar;
const weeks = cal.weeks.map((w) => w.contributionDays);
const days = weeks.flat();

// ---------- stats ----------
const total = cal.totalContributions;
const active = days.filter((d) => d.contributionCount > 0).length;
const busiest = days.reduce((a, d) => (d.contributionCount > a.contributionCount ? d : a), days[0]);
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
let current = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].contributionCount > 0) current++;
  else if (i === days.length - 1) continue; // today may not have started yet
  else break;
}
const max = Math.max(1, busiest.contributionCount);
const today = days[days.length - 1];
const fmt = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).toUpperCase();

// ---------- drawing ----------
const C = { bg: "#141311", deep: "#1b1a17", ink: "#ece7dc", graphite: "#a29d92", amber: "#e3a548" };
const W = 1000, H = 700, L = 40, R = 960;
const c = 13.6, ox = 128, oy = 214;
const iso = (x, y, z = 0) => [+(ox + (x - y) * c * 0.866).toFixed(1), +(oy + (x + y) * c * 0.5 - z).toFixed(1)];
const pts = (a) => a.map((p) => p.join(",")).join(" ");
const font = async (f) => (await readFile(new URL(`./fonts/${f}`, import.meta.url))).toString("base64");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const T = (f, x, y, size, text, a = "") => {
  const extra = (a.match(/class="([^"]*)"/) || [])[1];
  return `<text x="${x}" y="${y}" font-size="${size}" class="f${f}${extra ? " " + extra : ""}" ${a.replace(/class="[^"]*"/, "")}>${esc(text)}</text>`;
};

const cells = [];
weeks.forEach((wk, x) => wk.forEach((d) => cells.push({ x, y: d.weekday, d })));
cells.sort((a, b) => a.x + a.y - (b.x + b.y) || a.x - b.x);

const inset = 0.14;
let plan = "";
for (const { x, y, d } of cells) {
  const n = d.contributionCount;
  const x0 = x + inset, x1 = x + 1 - inset, y0 = y + inset, y1 = y + 1 - inset;
  if (!n) {
    plan += `<polygon points="${pts([iso(x0, y0), iso(x1, y0), iso(x1, y1), iso(x0, y1)])}" fill="none" stroke="${C.ink}" stroke-opacity=".13" stroke-width=".8"/>`;
    continue;
  }
  const k = Math.sqrt(n / max);
  const h = 8 + 92 * k;
  const right = [iso(x1, y0), iso(x1, y1), iso(x1, y1, h), iso(x1, y0, h)];
  const front = [iso(x0, y1), iso(x1, y1), iso(x1, y1, h), iso(x0, y1, h)];
  const top = [iso(x0, y0, h), iso(x1, y0, h), iso(x1, y1, h), iso(x0, y1, h)];
  plan += `<g><title>${d.date}: ${n} contribution${n > 1 ? "s" : ""}</title>`;
  plan += `<polygon points="${pts(right)}" fill="${C.deep}" stroke="${C.ink}" stroke-opacity=".55" stroke-width=".8"/>`;
  plan += `<polygon points="${pts(front)}" fill="#201e1a" stroke="${C.ink}" stroke-opacity=".55" stroke-width=".8"/>`;
  plan += `<polygon points="${pts(top)}" fill="${C.amber}" fill-opacity="${(0.35 + 0.65 * k).toFixed(2)}" stroke="${C.amber}" stroke-width=".8"/></g>`;
}
// Today's plot
const tw = weeks.length - 1, td = today.weekday;
const [tx, ty] = iso(tw + 0.5, td + 0.5);
plan += `<circle cx="${tx}" cy="${ty}" r="4" fill="none" stroke="${C.amber}" class="pulse"/><circle cx="${tx}" cy="${ty}" r="2" fill="${C.amber}"/>`;

// Month labels along the front edge, weekday labels along the left edge
let labels = "";
let lastMonth = "";
weeks.forEach((wk, x) => {
  const m = new Date(wk[0].date + "T00:00:00Z").toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).toUpperCase();
  if (m !== lastMonth && x > 0) {
    const [lx, ly] = iso(x, 7.9);
    labels += `<path d="M${iso(x, 7.15)}L${iso(x, 7.55)}" stroke="${C.graphite}" stroke-opacity=".7"/>` + T("M", lx, ly + 10, 9, m, `fill="${C.graphite}" text-anchor="middle"`);
  }
  lastMonth = m;
});
[["MON", 1], ["WED", 3], ["FRI", 5]].forEach(([s, d]) => { const [lx, ly] = iso(-0.6, d + 0.5); labels += T("M", lx, ly + 3, 9, s, `fill="${C.graphite}" text-anchor="end"`); });
// Dimension line under the plan
const [ax, ay] = iso(0, 7), [bx, by] = iso(weeks.length, 7);
const off = 34;
labels += `<path d="M${ax - 0} ${ay + off}L${bx} ${by + off}" stroke="${C.graphite}" stroke-opacity=".8" stroke-dasharray="5 5" class="march"/>`;
labels += `<path d="M${ax} ${ay + off - 5}V${ay + off + 5}M${bx} ${by + off - 5}V${by + off + 5}" stroke="${C.graphite}"/>`;

// Stats panel
const sx = 800;
const stat = (y, v, k) => `<path d="M${sx} ${y}H${R}" stroke="${C.ink}" stroke-opacity=".3"/>` + T("H", sx, y + 46, 40, v, `class="display" fill="${C.amber}"`) + T("M", sx, y + 66, 9.5, k, `fill="${C.graphite}"`);
const panel = stat(112, String(total), "CONTRIBUTIONS · 12 MONTHS") + stat(196, String(active), "ACTIVE DAYS") + stat(280, `${longest}d`, "LONGEST STREAK") + stat(364, `${current}d`, "CURRENT STREAK") + stat(448, String(busiest.contributionCount), `BUSIEST DAY · ${fmt(busiest.date)}`) + `<path d="M${sx} 532H${R}" stroke="${C.ink}" stroke-opacity=".3"/>`;

const css = `@font-face{font-family:PH;src:url(data:font/woff2;base64,${await font("hanken.woff2")}) format("woff2");font-weight:100 900}
@font-face{font-family:PM;src:url(data:font/woff2;base64,${await font("plexmono.woff2")}) format("woff2")}
.fH{font-family:PH,Arial,sans-serif}.fM{font-family:PM,Consolas,monospace;letter-spacing:.08em}.display{font-weight:600;letter-spacing:-.04em}
.march{animation:march 1.4s linear infinite}@keyframes march{to{stroke-dashoffset:-10}}
.pulse{animation:pulse 2s ease-out infinite;transform-box:fill-box;transform-origin:center}@keyframes pulse{0%{transform:scale(.6);opacity:1}100%{transform:scale(3.2);opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
let gridLines = "";
for (let i = 1; i < 12; i++) gridLines += `<path d="M${(L + (i * (R - L)) / 12).toFixed(1)} 0V${H}" stroke="${C.ink}" stroke-opacity=".045"/>`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="GitHub activity, last 12 months: ${total} contributions over ${active} active days; longest streak ${longest} days; current streak ${current} days; busiest day ${busiest.date} with ${busiest.contributionCount}.">
<title>GitHub activity, last 12 months: ${total} contributions</title><style>${css}</style>
<rect width="${W}" height="${H}" fill="${C.bg}"/>${gridLines}
<path d="M${L} 10H${R}" stroke="${C.ink}" stroke-opacity=".6"/>${T("M", L, 40, 12.5, "SHEET A-601", `fill="${C.amber}"`)}${T("M", 240, 40, 12.5, "ACTIVITY", `fill="${C.ink}"`)}${T("M", R, 40, 12, "GITHUB CONTRIBUTIONS · SITE PLAN", `fill="${C.graphite}" text-anchor="end"`)}
${T("M", L, 86, 11.5, "ONE PLOT PER DAY · ONE BLOCK WHEREVER THERE WAS WORK", `fill="${C.graphite}"`)}
${plan}${labels}${panel}
${T("M", sx, 560, 9.5, `◉ TODAY · ${fmt(today.date)}`, `fill="${C.amber}"`)}
<path d="M${L} ${H - 52}H${R}" stroke="${C.ink}" stroke-opacity=".3"/>
${T("M", L, H - 24, 10.5, `FIG. A-601 — CONTRIBUTIONS, LAST 12 MONTHS · AXONOMETRIC · HEIGHT = WORK THAT DAY · UPDATED ${fmt(today.date)}`, `fill="${C.graphite}"`)}
</svg>`;
await writeFile(outFile, svg);
console.log(`activity.svg: ${total} contributions, ${active} active days, longest ${longest}, current ${current}, ${(svg.length / 1024).toFixed(1)} KB`);
