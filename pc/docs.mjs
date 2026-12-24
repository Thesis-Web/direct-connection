// The one-click docs, built on the PC (slice e2; ~/keel-panel/JOB-HELM.md, "(e) One-click docs: the design"). OWNER
// WORDS 12-23 20:18: "run ledger, token ledger, verdicts, provenance, drift, contra, access, questions, rework, gate/ci
// results, errors, cost per passed line ... Key every log on run ID and spec line ID ... I don't want the transcripts".
// BOT WORDS: each row is {run, lines, at, who, what}. The run is Keel's turn, T<turn>, read from the check list Keel
// commits to the repo (log/turns/turn-N.md, E3.15); its time is from its first tick to the next turn's start, and a turn
// with no tick yet starts when the one before ended. A row with only a time belongs to the run whose time holds it.
// Numbers, names, headings and the words of Arch's own entries only: never a line's text, a body, a prompt or a screen.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const LINE = /\b[LRBE]\d+(?:\.\d+)*\b/g;
export const linesIn = (text) => [...new Set(String(text ?? "").match(LINE) ?? [])];
const iso = (x) => {
  if (!x) return null;
  const s = String(x);
  if (/^\d{4}-\d\d-\d\d$/.test(s)) return s; // a day only
  const t = Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s) ? s.replace(" ", "T") + "Z" : s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};
const fmt = (n) => (n < 1000 ? String(Math.round(n)) : n < 1e6 ? (n / 1e3).toFixed(1) + "k" : (n / 1e6).toFixed(1) + "M");
const byAt = (a, b) => { const x = a.at ?? "~", y = b.at ?? "~"; return x < y ? -1 : x > y ? 1 : 0; }; // no time: last

// A check list as Keel writes it: "# Turn 2 check list: <block>", then "- [x] role: task · <ISO> · <worker>".
export function parseSheet(text, turn) {
  const block = /^# Turn \d+ check list: (.*)$/m.exec(text)?.[1].trim() ?? "";
  const tasks = [];
  for (const line of text.split("\n")) {
    const m = /^- \[(x| )\] ([^:]+): (.*?)(?: · (\d{4}-\d\d-\d\dT[\d:.]+Z) · (.+))?$/.exec(line.trimEnd());
    if (m) tasks.push({ role: m[2], task: m[3], ticked: m[1] === "x" && m[4] ? m[4] : null, by: m[1] === "x" && m[5] ? m[5] : null });
  }
  return { turn, block, tasks };
}

export function runsOf(sheets) {
  const ticks = (s) => s.tasks.map((t) => t.ticked).filter(Boolean).sort();
  // In the order of their time (a new Keel account counts its turns from 1 again): a turn by its first tick, a turn
  // with no tick yet just after the turn numbered before it.
  const byTurn = [...sheets].sort((a, b) => a.turn - b.turn).map((s) => ({ s, own: ticks(s) }));
  byTurn.forEach((x, i) => (x.key = x.own[0] ?? byTurn[i - 1]?.own.at(-1) ?? byTurn[i - 1]?.key ?? ""));
  const timed = [...byTurn].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.s.turn - b.s.turn));
  const runs = [];
  for (const { s, own } of timed) {
    const before = runs.at(-1);
    runs.push({ id: `T${s.turn}`, turn: s.turn, block: s.block, lines: linesIn(s.block), from: own[0] ?? before?.last ?? null, to: null, last: own.at(-1) ?? before?.last ?? null });
  }
  for (let i = 0; i < runs.length - 1; i += 1) runs[i].to = runs[i + 1].from;
  return runs.map(({ last, ...r }) => r);
}

export function runAt(runs, at) {
  const t = iso(at);
  if (!t || t.length === 10) return null;
  return runs.find((r) => r.from && r.from <= t && (!r.to || t < r.to))?.id ?? null;
}

// A session that stays still (no call) in the same state is one row, with how many times and until when.
export function foldLedger(rows) {
  const out = [], last = new Map();
  for (const r of [...rows].sort(byAt)) {
    const was = last.get(r.worker);
    if (was && r.calls === 0 && was.calls === 0 && was.state === r.state && was.why === r.why && Date.parse(r.at) - Date.parse(was.to ?? was.at) <= 360_000) {
      was.to = r.at;
      was.n = (was.n ?? 1) + 1;
      continue;
    }
    const one = { ...r };
    out.push(one);
    last.set(r.worker, one);
  }
  return out;
}

// The gap and contra-diff log (Keel E2.11): "## Block 9 · builder · 2026-12-21", then an entry a "### " heading.
export function contraOf(text) {
  const out = [];
  let block = "", who = "", at = null;
  for (const line of String(text ?? "").split("\n")) {
    const head = /^## (.*)$/.exec(line);
    if (head) {
      const parts = head[1].split(" · ").map((p) => p.trim());
      at = parts.find((p) => /^\d{4}-\d\d-\d\d$/.test(p)) ?? null;
      block = parts[0] ?? "";
      who = parts.length > 2 ? parts[1] : "";
      continue;
    }
    const entry = /^### (.*)$/.exec(line);
    if (entry) out.push({ at, who, lines: linesIn(entry[1]), what: [block, entry[1].trim()].filter(Boolean).join(" · ") });
  }
  return out;
}

// The repo of the build, read here: the check lists, the contra log, the commits with the note the CI left on each.
export function readRepo(repo, docs = {}) {
  const turns = join(repo, docs.turns ?? "log/turns"), contraFile = join(repo, docs.contra ?? "log/gap-and-contra-diff.md");
  const sheets = existsSync(turns)
    ? readdirSync(turns).map((n) => /^turn-(\d+)\.md$/.exec(n)).filter(Boolean).map((m) => parseSheet(readFileSync(join(turns, m[0]), "utf8"), Number(m[1]))).sort((a, b) => a.turn - b.turn)
    : [];
  const contra = existsSync(contraFile) ? contraOf(readFileSync(contraFile, "utf8")) : [];
  let commits = [];
  try {
    const out = execFileSync("git", ["-C", repo, "log", "-n", "2000", `--notes=${docs.ci ?? "ci"}`, "--format=%H%x00%cI%x00%an%x00%s%x00%N%x1e"], { encoding: "utf8", maxBuffer: 256 << 20, stdio: ["ignore", "pipe", "ignore"] });
    commits = out.split("\x1e").map((c) => c.replace(/^\n/, "")).filter(Boolean).map((c) => {
      const [commit, at, who, subject, ci = ""] = c.split("\0");
      return { commit, at: iso(at), who, subject, ci: ci.trim() };
    }).reverse();
  } catch {}
  return { sheets, contra, commits };
}

// What the Helm hands (e4): Keel's turns and its flags and nudges, read in the user's browser with the one sign-in.
const str = (x, n) => typeof x === "string" && x.length <= n;
const time = (x) => typeof x === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(x);
export function cleanHanded({ turns, said } = {}) {
  if (!Array.isArray(turns) || turns.length > 1000) throw new Error("Hand the turns as a list.");
  const sheets = turns.map((s) => {
    if (!s || !Number.isInteger(s.turn) || s.turn < 1 || !str(s.block, 200) || !Array.isArray(s.tasks) || s.tasks.length > 200) throw new Error("A turn is { turn, block, tasks }.");
    return { turn: s.turn, block: s.block, tasks: s.tasks.map((k) => {
      if (!k || !str(k.role, 80) || !str(k.task, 300) || !(k.ticked === null || time(k.ticked)) || !(k.by === null || str(k.by, 80))) throw new Error("A task is { role, task, ticked, by }.");
      return { role: k.role, task: k.task, ticked: k.ticked, by: k.by };
    }) };
  });
  if (said === undefined || said === null) return { turns: sheets, said: null };
  if (!Array.isArray(said) || said.length > 5000) throw new Error("Hand the flags as a list.");
  return { turns: sheets, said: said.map((x) => {
    if (!x || !["flag", "nudge"].includes(x.kind) || !str(x.from, 80) || !str(x.to, 80) || !str(x.text, 4000) || !time(x.at)) throw new Error("A flag is { kind, from, to, text, at }.");
    return { n: Number(x.n) || 0, kind: x.kind, from: x.from, to: x.to, text: x.text, at: x.at };
  }) };
}

// One line of the CI's note: the last that says passed or failed, else its last line.
const ciWord = (note) => {
  const lines = String(note).split("\n").map((l) => l.trim()).filter(Boolean);
  return (lines.findLast((l) => /\b(passed|failed|failure|success)\b/i.test(l)) ?? lines.at(-1) ?? "").slice(0, 120);
};
// "[P1 · 2026-12-23 10:00:00 UTC · r12 · name · level] WHAT: ... · WHY: ..."
const provOf = (id, text) =>
  String(text ?? "").split("\n").map((t) => /^\[(\w+) · (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) UTC · r(\d+) · ([^·\]]+?) · ([^\]]+)\] (.*)$/.exec(t)).filter(Boolean)
    .map(([, n, at, rev, name, level, body]) => ({ lines: [id], at: iso(at), who: `${name} · ${level}`, what: `${n} · r${rev} · ${body}` }));
const VERDICT = /^Verdict (\S+) · (\w+)(?: (\d+)\/(\d+))?/;

export function logsOf({ sheets = [], ledger = [], arch = null, commits = [], contra = [], said = null }, now = new Date().toISOString()) {
  const runs = runsOf(sheets);
  const keyed = (rows) => rows.map((r) => ({ run: r.run !== undefined ? r.run : runAt(runs, r.at), lines: r.lines ?? [], at: r.at ?? null, who: r.who ?? "", what: r.what, ...(r.to ? { to: r.to } : {}) })).sort(byAt);
  const log = (key, label, from, rows, none) => ({ key, label, from, rows: keyed(rows), none: rows.length ? "" : none });
  const ledgerRows = foldLedger(ledger);
  const times = (r) => (r.n > 1 ? ` · ${r.n} times to ${r.to.slice(11, 16)} UTC` : "");
  const lineOf = (r) => (r.line ? [r.line] : []);

  // Arch: every verdict from its versions; the standing ones alone when its history cannot be read.
  const rows = arch?.rows ?? [];
  const verdicts = arch?.revs
    ? arch.revs.map((v) => ({ ...v, m: VERDICT.exec(v.action ?? "") })).filter((v) => v.m)
        .map((v) => ({ lines: [v.m[1]], at: iso(v.stamp), who: v.author, what: `${v.m[2]}${v.m[3] ? ` ${v.m[3]}/${v.m[4]}` : ""} · r${v.rev}`, v: v.m[2], rev: v.rev }))
    : rows.filter((r) => r.verdict).map(({ id, verdict: v }) => ({ lines: [id], at: iso(v.stamp), who: v.by, what: `${v.v}${v.of !== undefined ? ` ${v.met}/${v.of}` : ""} · r${v.rev}${v.stale ? " · stale" : ""}${v.disputed ? " · disputed" : ""}`, v: v.v, rev: v.rev }));
  verdicts.sort(byAt);
  const rework = [];
  const failed = new Map();
  for (const v of verdicts) {
    const line = v.lines[0];
    if (failed.has(line) && v.v !== "fail") rework.push({ lines: [line], at: v.at, who: v.who, what: `${v.v} after fail (r${failed.get(line)})` });
    if (v.v === "fail") failed.set(line, v.rev);
    else failed.delete(line);
  }
  const built = new Map();
  for (const r of runs)
    for (const line of r.lines) {
      if (built.has(line)) rework.push({ run: r.id, lines: [line], at: r.from, who: "", what: `built again: first in ${built.get(line)}` });
      else built.set(line, r.id);
    }
  const notes = (field, many) => rows.flatMap((r) => (r[field] ?? []).map((x) => ({ lines: [r.id], at: iso(x.at), who: `${x.by} · ${x.level}`, what: `${r.id}#${many}${x.n} · ${x.status} · ${x.text}` })));

  // The contra log knows a day only: its run is the newest that began by that day's end and builds one of its lines.
  const contraRun = (c) => runs.filter((r) => r.from && (!c.at || r.from.slice(0, 10) <= c.at) && r.lines.some((l) => c.lines.includes(l))).at(-1)?.id ?? null;

  // Cost per passed line: the tokens of a run over the lines that got a pass in it.
  const passes = verdicts.filter((v) => v.v === "pass");
  const cost = runs.flatMap((r) => {
    const mine = ledger.filter((x) => runAt(runs, x.at) === r.id);
    const passed = [...new Set(passes.filter((v) => runAt(runs, v.at) === r.id).map((v) => v.lines[0]))];
    if (!mine.length && !passed.length) return [];
    const sum = Object.fromEntries(["calls", "fresh", "out", "cached", "reread"].map((k) => [k, mine.reduce((s, x) => s + (x[k] ?? 0), 0)]));
    const n = passed.length, each = (k) => fmt(n ? sum[k] / n : sum[k]);
    const figures = `${each("calls")} calls, ${each("fresh")} fresh, ${each("out")} out, ${each("cached")} cached, ${each("reread")} re-read`;
    return [{ run: r.id, lines: passed, at: r.from, who: "", what: n ? `${n} passed · per line: ${figures}` : `none passed · spent: ${figures}` }];
  });

  const noArch = "No Arch in the config of this PC, or it did not answer: Arch is read with this PC's own reader login (config.arch).";
  const logs = [
    log("run", "Run ledger", "Keel's turn check lists: committed to the repo, or handed live by the Helm", runs.flatMap((r) => sheets.find((s) => s.turn === r.turn).tasks.map((t) => ({ run: r.id, lines: r.lines, at: t.ticked, who: t.by ?? "", what: `${t.role}: ${t.task}${t.ticked ? "" : " · not ticked"}` }))), "No turn check list in the repo yet (log/turns, written by Keel)."),
    log("tokens", "Token ledger", "the PC's ledger: a row a session each 5 minutes it moved", ledgerRows.filter((r) => r.calls > 0 || r.state === "you" || r.state === "stalled").map((r) => ({ lines: lineOf(r), at: r.at, to: r.to, who: r.worker, what: `${fmt(r.calls)} calls · ${fmt(r.reread)} re-read · ${fmt(r.cached)} cached · ${fmt(r.fresh)} fresh · ${fmt(r.out)} out · ${r.state}${times(r)}` })), "The PC's ledger has no row in this time yet."),
    log("verdicts", "Verdicts", arch?.revs ? `Arch · ${arch.stack}: every verdict, from its versions` : `Arch${arch ? ` · ${arch.stack}` : ""}: the standing verdicts (this login cannot read the history)`, verdicts.map(({ v, rev, ...r }) => r), arch ? "No verdict in Arch yet." : noArch),
    log("provenance", "Provenance", `Arch${arch ? ` · ${arch.stack}` : ""}: the entries on each line`, rows.flatMap((r) => provOf(r.id, r.prov)), arch ? "No provenance entry in Arch, or this login cannot read it." : noArch),
    log("drift", "Drift", "Keel: the flags (the observer's reports), handed by the Helm", (said ?? []).filter((s) => s.kind === "flag").map((s) => ({ lines: linesIn(s.text), at: iso(s.at), who: s.from, what: `flag to ${s.to}: ${s.text}` })), said ? "No flag in Keel." : "Keel's flags come with the Helm's Docs (the Helm reads them with your one sign-in)."),
    log("contra", "Contra", "the repo's gap and contra-diff log (Keel E2.11): the headings", contra.map((c) => ({ run: contraRun(c), lines: c.lines, at: c.at, who: c.who, what: c.what })), "No gap and contra-diff log in the repo (log/gap-and-contra-diff.md)."),
    log("access", "Access", `Arch${arch ? ` · ${arch.stack}` : ""}: who asked for what of the stack, and the lines named`, (arch?.access ?? []).map((r) => ({ lines: r.lines ?? [], at: iso(r.at), who: r.who, what: `${r.what} · ${r.level || "no level"}${r.kind === "llm" ? " · an agent" : ""}` })), arch ? (arch.access ? "No one has asked for this stack yet." : "This login cannot read Arch's access log: the owner and the levels that read the history can (Arch build 57 or later).") : noArch),
    log("questions", "Questions", "the PC's ledger: a worker waiting for your answer", ledgerRows.filter((r) => r.state === "you").map((r) => ({ lines: lineOf(r), at: r.at, to: r.to, who: r.worker, what: `${r.why}${times(r)}` })), "No worker asked you anything in this time."),
    log("rework", "Rework", "Arch's verdicts (a line judged again after a fail) and Keel's turns (a line built again)", rework, "No line judged again after a fail, and none built twice."),
    log("ci", "Gate / CI", "the notes the repo's CI writes on each commit (refs/notes/ci): its result line", commits.filter((c) => c.ci).map((c) => ({ lines: linesIn(c.subject), at: c.at, who: "CI", what: `${c.commit.slice(0, 7)} · ${ciWord(c.ci)}` })), "The repo's CI wrote nothing here: no git notes under refs/notes/ci."),
    log("errors", "Errors", "the PC's ledger: a worker stopped, or stalled, and why", ledgerRows.filter((r) => r.state === "stalled" || /^stopped/.test(r.why ?? "")).map((r) => ({ lines: lineOf(r), at: r.at, to: r.to, who: r.worker, what: `${r.state === "stalled" ? "stalled: " : ""}${r.why}${times(r)}` })), "No worker stopped or stalled in this time."),
    log("cost", "Cost per passed line", "the PC's ledger over Arch's passes, a run at a time (tokens; never priced)", cost, "No run spent tokens or passed a line yet."),
    log("rulings", "Rulings", `Arch${arch ? ` · ${arch.stack}` : ""}: the rulings on each line`, notes("rul", "R"), arch ? "No ruling in Arch yet." : noArch),
    log("friction", "Friction", `Arch${arch ? ` · ${arch.stack}` : ""}: the friction reports on each line`, notes("fric", "F"), arch ? "No friction report in Arch yet." : noArch),
    log("revisions", "Spec revisions", `Arch${arch ? ` · ${arch.stack}` : ""}: every version of the stack and what it changed`, (arch?.revs ?? []).map((v) => ({ lines: linesIn(v.action), at: iso(v.stamp), who: v.author, what: `r${v.rev} · ${v.action ?? ""}` })), arch ? "This login cannot read Arch's history." : noArch),
    log("commits", "Commits", "the repo's git", commits.map((c) => ({ lines: linesIn(c.subject), at: c.at, who: c.who, what: `${c.commit.slice(0, 7)} · ${c.subject}` })), "No commit in the repo, or no repo in the config of this PC."),
  ];
  return { now, runs, logs, link: arch?.link ?? "", stack: arch ? { name: arch.stack, rev: arch.rev ?? null, link: arch.link ?? "" } : null };
}
