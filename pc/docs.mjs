// The one-click docs, built on the PC (slice e2; ~/keel-panel/JOB-HELM.md, "(e) One-click docs: the design"). OWNER
// WORDS 12-23 20:18: "run ledger, token ledger, verdicts, provenance, drift, contra, access, questions, rework, gate/ci
// results, errors, cost per passed line ... Key every log on run ID and spec line ID ... I don't want the transcripts".
// BOT WORDS: each row is {run, lines, at, who, what}. The run is Keel's turn, T<turn>, read from the check list Keel
// commits to the repo (log/turns/turn-N.md, E3.15); its time is from its first tick to the next turn's start, and a turn
// with no tick yet starts when the one before ended. A row with only a time belongs to the run whose time holds it.
// Numbers, names, headings and the words of Arch's own entries only: never a line's text, a body, a prompt or a screen.
import { execFileSync } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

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
    // BOT WORDS: an entry that names a contra-diff or a difference is of Contra; every other one (a gap) is of Diff.
    if (entry) out.push({ at, who, kind: /contra-diff|differ/i.test(entry[1]) ? "contra" : "diff", lines: linesIn(entry[1]), what: [block, entry[1].trim()].filter(Boolean).join(" · ") });
  }
  return out;
}

// The repo of the build, read here: the check lists, the contra log, the commits with the note the CI left on each.
// `light`: the logs kept in files alone, no commit read (the counts of the tick).
export function readRepo(repo, docs = {}, light = false) {
  const turns = join(repo, docs.turns ?? "log/turns"), contraFile = join(repo, docs.contra ?? "log/gap-and-contra-diff.md");
  const sheets = existsSync(turns)
    ? readdirSync(turns).map((n) => /^turn-(\d+)\.md$/.exec(n)).filter(Boolean).map((m) => parseSheet(readFileSync(join(turns, m[0]), "utf8"), Number(m[1]))).sort((a, b) => a.turn - b.turn)
    : [];
  const contra = existsSync(contraFile) ? contraOf(readFileSync(contraFile, "utf8")) : [];
  let commits = [];
  if (!light) try {
    const out = execFileSync("git", ["-C", repo, "log", "-n", "2000", `--notes=${docs.ci ?? "ci"}`, "--format=%H%x00%cI%x00%an%x00%s%x00%N%x1e"], { encoding: "utf8", maxBuffer: 256 << 20, stdio: ["ignore", "pipe", "ignore"] });
    commits = out.split("\x1e").map((c) => c.replace(/^\n/, "")).filter(Boolean).map((c) => {
      const [commit, at, who, subject, ci = ""] = c.split("\0");
      return { commit, at: iso(at), who, subject, ci: ci.trim() };
    }).reverse();
  } catch {}
  return { sheets, contra, commits };
}

// The checkout of a stack on this PC (owner 12-25: "all the docs ... displayed and served should be for that build
// stack"). BOT WORDS: Arch names the stack's repository (`code`: its origin, or owner/name of a connected one) and, when
// a machine sent the tree, the folder it was sent from. That folder first, then the folders the stack's workers run in:
// the first that is a git checkout whose origin is that repository. A stack kept in local git only (Arch names no origin)
// is the folder Arch names and no other. Nothing else on the PC is ever taken for it.
const tail = (x) => String(x ?? "").trim().replace(/\.git$/i, "").replace(/\/+$/, "").split(/[:/]/).filter(Boolean).slice(-2).join("/").toLowerCase();
const gitOf = (dir, ...args) => {
  try {
    return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};
// What git says of a folder, asked once in half a minute (many stacks are looked for among the same folders).
const facts = new Map();
function factOf(dir) {
  const was = facts.get(dir);
  if (was && Date.now() - was.at < 30_000) return was;
  const top = gitOf(dir, "rev-parse", "--show-toplevel"), one = { top, origin: top ? tail(gitOf(top, "remote", "get-url", "origin")) : "", at: Date.now() };
  facts.set(dir, one);
  return one;
}
export function checkoutOf(code, folders = []) {
  const root = code?.root || "", want = code?.repo && code.repo !== root ? tail(code.repo) : "";
  if (!want && !root) return null;
  for (const dir of [root, ...folders]) {
    if (!dir || !existsSync(dir)) continue;
    const { top, origin } = factOf(dir);
    if (!top) continue;
    if (want ? origin === want : dir === root && !origin) return top;
  }
  return null;
}

// Every folder an agent session of this PC has run in, the newest first (BOT WORDS, friction log B92): Claude Code keeps
// a folder of logs for each, and its newest log names the folder. They are only places to LOOK for a stack's checkout
// when Arch names no folder and no worker of the stack runs: `checkoutOf` still takes none but the repository Arch names.
export function sessionFolders(home) {
  const root = join(home, ".claude", "projects"), found = [];
  let dirs = [];
  try { dirs = readdirSync(root); } catch {}
  for (const name of dirs) {
    try {
      const logs = readdirSync(join(root, name)).filter((n) => n.endsWith(".jsonl")).map((n) => ({ n, at: statSync(join(root, name, n)).mtimeMs })).sort((a, b) => b.at - a.at);
      if (!logs.length) continue;
      const fd = openSync(join(root, name, logs[0].n), "r"), head = Buffer.alloc(65536);
      const text = head.subarray(0, readSync(fd, head, 0, head.length, 0)).toString("utf8");
      closeSync(fd);
      const m = /"cwd":("(?:[^"\\]|\\.)*")/.exec(text);
      if (m) found.push({ dir: JSON.parse(m[1]), at: logs[0].at });
    } catch {}
  }
  return [...new Set(found.sort((a, b) => b.at - a.at).map((f) => f.dir))];
}

// The checkouts beside the ones those folders are in (people keep their repositories together; on the hub no session had
// run IN the checkout of one stack). Places to look, no more: `checkoutOf` takes only the repository Arch names.
export function besideOf(folders) {
  const out = new Set();
  for (const dir of folders) {
    let top = dir;
    while (top !== dirname(top) && !existsSync(join(top, ".git"))) top = dirname(top);
    if (top === dirname(top)) continue;
    try {
      for (const name of readdirSync(dirname(top))) if (existsSync(join(dirname(top), name, ".git"))) out.add(join(dirname(top), name));
    } catch {}
  }
  return [...out];
}

// What the Helm hands (e4), read in the user's browser with the one sign-in, for ONE stack: the stack (id, title), its
// records in Arch (the lines' verdicts, provenance, rulings and friction, never a line's text; its versions; its access
// log), the repository Arch names for it, the workers the page files under it, and Keel's turns and flags when they
// are that stack's. A hand that names no stack (an older Helm) is of no stack: null, and nothing is kept.
const str = (x, n) => typeof x === "string" && x.length <= n;
const list = (x, n) => Array.isArray(x) && x.length <= n;
const NOTE = ["n", "status", "text", "why", "by", "level", "at", "rev"];
const only = (x, keys) => Object.fromEntries(keys.filter((k) => x?.[k] !== undefined && x[k] !== null && typeof x[k] !== "object").map((k) => [k, x[k]]));
function cleanArch(arch) {
  if (arch === undefined || arch === null) return null;
  if (!list(arch.rows, 20000) || !(arch.revs === null || arch.revs === undefined || list(arch.revs, 100000)) || !(arch.access === null || arch.access === undefined || list(arch.access, 100000))) throw new Error("The Arch records are { rev, rows, revs, access }.");
  return {
    rev: Number(arch.rev) || null,
    rows: arch.rows.filter((r) => str(r?.id, 40)).map((r) => ({ id: r.id, ...(r.verdict && typeof r.verdict === "object" ? { verdict: only(r.verdict, ["v", "by", "level", "rev", "stamp", "met", "of", "stale", "disputed"]) } : {}), ...(str(r.prov, 200000) ? { prov: r.prov } : {}), ...(list(r.rul, 500) ? { rul: r.rul.map((x) => only(x, NOTE)) } : {}), ...(list(r.fric, 500) ? { fric: r.fric.map((x) => only(x, NOTE)) } : {}) })),
    revs: arch.revs ? arch.revs.map((v) => only(v, ["rev", "author", "action", "stamp"])) : null,
    access: arch.access ? arch.access.map((r) => ({ ...only(r, ["at", "who", "kind", "level", "what"]), lines: list(r?.lines, 200) ? r.lines.filter((l) => str(l, 40)) : [] })) : null,
  };
}
export function cleanStack(body = {}) {
  const { stack, arch, code, workers } = body;
  if (stack === undefined || stack === null) return null;
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(String(stack.id ?? "")) || !str(stack.title, 200)) throw new Error("A stack is { id, title }.");
  if (!(workers === undefined || workers === null || (list(workers, 500) && workers.every((w) => str(w, 120))))) throw new Error("The workers are a list of names.");
  return { stack: { id: stack.id, title: stack.title }, arch: cleanArch(arch), code: code && typeof code === "object" ? { repo: str(code.repo, 400) ? code.repo : "", root: str(code.root, 400) ? code.root : "" } : null, workers: workers ?? [], ...(body.turns === undefined || body.turns === null ? { turns: [], said: null } : cleanHanded(body)), at: new Date().toISOString() };
}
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
// "[E4.6.1#1 · 2026-12-23 10:00:00 UTC · r12 · name · level] WHAT: ... · WHY: ...": Arch numbers an entry by its line
// (E4.6.1#1, L160#1), an older stack by a word (P1); "(closed) " may stand before it.
const provOf = (id, text) =>
  String(text ?? "").split("\n").map((t) => /^(?:\(\w+\) )?\[([^\s·\]]+) · (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) UTC · r(\d+) · ([^·\]]+?) · ([^\]]+)\] (.*)$/.exec(t)).filter(Boolean)
    .map(([, n, at, rev, name, level, body]) => ({ lines: [id], at: iso(at), who: `${name} · ${level}`, what: `${n} · r${rev} · ${body}` }));
const VERDICT = /^Verdict (\S+) · (\w+)(?: (\d+)\/(\d+))?/;

// `checkout`: the name of the stack's checkout found on this PC, "" when none was (the repo's logs then say so);
// undefined when the caller reads no checkout at all.
export function logsOf({ sheets = [], ledger = [], arch = null, commits = [], contra = [], said = null, checkout }, now = new Date().toISOString()) {
  const noRepo = checkout === "" ? " No checkout of this stack's repository was found on this PC: looked where Arch says its tree was sent from, and in the folders its workers run in." : "";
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

  const noArch = "Arch's records of a stack come with the Helm's Docs: open Docs from the Helm with the stack loaded (the Helm reads them with your one sign-in and hands them to this PC).";
  const logs = [
    log("run", "Run ledger", "the turn check lists of the build: committed to its repository (log/turns), or handed live by the Helm", runs.flatMap((r) => sheets.find((s) => s.turn === r.turn).tasks.map((t) => ({ run: r.id, lines: r.lines, at: t.ticked, who: t.by ?? "", what: `${t.role}: ${t.task}${t.ticked ? "" : " · not ticked"}` }))), "No turn check list in the repository yet (log/turns)." + noRepo),
    log("tokens", "Token ledger", "the PC's ledger: a row a session each 5 minutes it moved", ledgerRows.filter((r) => r.calls > 0 || r.state === "you" || r.state === "stalled").map((r) => ({ lines: lineOf(r), at: r.at, to: r.to, who: r.worker, what: `${fmt(r.calls)} calls · ${fmt(r.reread)} re-read · ${fmt(r.cached)} cached · ${fmt(r.fresh)} fresh · ${fmt(r.out)} out · ${r.state}${times(r)}` })), "The PC's ledger has no row of this stack's workers in this time yet."),
    log("verdicts", "Verdicts", arch?.revs ? `Arch · ${arch.stack}: every verdict, from its versions` : `Arch${arch ? ` · ${arch.stack}` : ""}: the standing verdicts (this login cannot read the history)`, verdicts.map(({ v, rev, ...r }) => r), arch ? "No verdict in Arch yet." : noArch),
    log("provenance", "Provenance", `Arch${arch ? ` · ${arch.stack}` : ""}: the entries on each line`, rows.flatMap((r) => provOf(r.id, r.prov)), arch ? "No provenance entry in Arch, or this login cannot read it." : noArch),
    log("drift", "Drift", "the flags of the build (the observer's reports), handed by the Helm", (said ?? []).filter((s) => s.kind === "flag").map((s) => ({ lines: linesIn(s.text), at: iso(s.at), who: s.from, what: `flag to ${s.to}: ${s.text}` })), said ? "No flag yet." : "The flags of a build come with the Helm's Docs (the Helm reads them with your one sign-in), when the build has them."),
    ...[["diff", "Diff", "the gaps"], ["contra", "Contra", "the contra-diffs"]].map(([key, label, which]) =>
      log(key, label, `the repository's gap and contra-diff log, ${which}: the headings`, contra.filter((c) => (c.kind ?? "contra") === key).map((c) => ({ run: contraRun(c), lines: c.lines, at: c.at, who: c.who, what: c.what })), (contra.length ? `The gap and contra-diff log holds no entry of this kind.` : "No gap and contra-diff log in the repo (log/gap-and-contra-diff.md).") + noRepo)),
    log("access", "Access", `Arch${arch ? ` · ${arch.stack}` : ""}: who asked for what of the stack, and the lines named`, (arch?.access ?? []).map((r) => ({ lines: r.lines ?? [], at: iso(r.at), who: r.who, what: `${r.what} · ${r.level || "no level"}${r.kind === "llm" ? " · an agent" : ""}` })), arch ? (arch.access ? "No one has asked for this stack yet." : "This login cannot read Arch's access log: the owner and the levels that read the history can (Arch build 57 or later).") : noArch),
    log("questions", "Questions", "the PC's ledger: a worker waiting for your answer", ledgerRows.filter((r) => r.state === "you").map((r) => ({ lines: lineOf(r), at: r.at, to: r.to, who: r.worker, what: `${r.why}${times(r)}` })), "No worker of this stack asked you anything in this time."),
    log("rework", "Rework", "Arch's verdicts (a line judged again after a fail) and the turns (a line built again)", rework, "No line judged again after a fail, and none built twice."),
    log("ci", "Gate / CI", "the notes the repo's CI writes on each commit (refs/notes/ci): its result line", commits.filter((c) => c.ci).map((c) => ({ lines: linesIn(c.subject), at: c.at, who: "CI", what: `${c.commit.slice(0, 7)} · ${ciWord(c.ci)}` })), "The repo's CI wrote nothing here: no git notes under refs/notes/ci." + noRepo),
    log("errors", "Errors", "the PC's ledger: a worker stopped, or stalled, and why", ledgerRows.filter((r) => r.state === "stalled" || /^stopped/.test(r.why ?? "")).map((r) => ({ lines: lineOf(r), at: r.at, to: r.to, who: r.worker, what: `${r.state === "stalled" ? "stalled: " : ""}${r.why}${times(r)}` })), "No worker of this stack stopped or stalled in this time."),
    log("cost", "Cost per passed line", "the PC's ledger over Arch's passes, a run at a time (tokens; never priced)", cost, "No run spent tokens or passed a line yet."),
    log("rulings", "Rulings", `Arch${arch ? ` · ${arch.stack}` : ""}: the rulings on each line`, notes("rul", "R"), arch ? "No ruling in Arch yet." : noArch),
    log("friction", "Friction", `Arch${arch ? ` · ${arch.stack}` : ""}: the friction reports on each line`, notes("fric", "F"), arch ? "No friction report in Arch yet." : noArch),
    log("revisions", "Spec revisions", `Arch${arch ? ` · ${arch.stack}` : ""}: every version of the stack and what it changed`, (arch?.revs ?? []).map((v) => ({ lines: linesIn(v.action), at: iso(v.stamp), who: v.author, what: `r${v.rev} · ${v.action ?? ""}` })), arch ? "This login cannot read Arch's history." : noArch),
    log("commits", "Commits", "the repo's git", commits.map((c) => ({ lines: linesIn(c.subject), at: c.at, who: c.who, what: `${c.commit.slice(0, 7)} · ${c.subject}` })), noRepo ? noRepo.trim() : "No commit in the checkout of this stack's repository."),
  ];
  // `judgements`: every verdict given, counted only where the stack's history was handed (the standing ones are not all).
  return { now, runs, logs, ...(arch?.revs ? { judgements: [verdicts.length, verdicts.reduce((m, v) => (String(v.at ?? "") > m ? v.at : m), "")] } : {}), link: arch?.link ?? "", stack: arch ? { ...(arch.id ? { id: arch.id } : {}), name: arch.stack, rev: arch.rev ?? null, link: arch.link ?? "" } : null };
}

// What the PC's tick carries of a stack's own logs (owner 12-24: "diff , contra, drift are my logs that are normally part
// of my builds"): how many entries each holds and the time of the newest, only of a log that holds any. No entry's words.
export function countsOf(docs) {
  const out = {};
  for (const key of ["diff", "contra", "drift"]) {
    const rows = docs.logs.find((l) => l.key === key)?.rows ?? [];
    if (rows.length) out[key] = [rows.length, rows.reduce((m, r) => (String(r.at ?? "") > m ? r.at : m), "")];
  }
  // Judgements (BOT WORDS 12-26): each verdict the judge gave, 0 included once the stack's history is here.
  if (docs.judgements) out.judgements = docs.judgements;
  return out;
}
