// The PC's docs window (pc/docs.mjs, pc/docs.html at /docs): slice e2 of the one-click docs (~/keel-panel/JOB-HELM.md,
// "(e) One-click docs: the design"). OWNER WORDS 12-23 20:18 (his answer to Q1): "run ledger, token ledger, verdicts,
// provenance, drift, contra, access, questions, rework, gate/ci results, errors, cost per passed line, Audit pack ...
// Shared keys. Key every log on run ID and spec line ID. Then any row in any log is one click from the same line in every
// other log ... I don't want the transcripts". BOT WORDS: every log is built on the PC, each row {run, lines, at, who,
// what}; the run is Keel's turn (T<turn>), read from the check lists Keel commits to the repo (log/turns/turn-N.md); a row
// with only a time belongs to the run whose time holds it. Nothing of it goes to the site.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { contraOf, foldLedger, linesIn, logsOf, parseSheet, readRepo, runAt, runsOf } from "../pc/docs.mjs";
import { call, folder, freePort, run } from "./help.mjs";

const turn1 = `# Turn 1 check list: E1.7

- [x] orch: builder spun up on the block · 2027-01-15T08:00:00.000Z · orch-2
- [x] builder: block built and checked with its tests · 2027-01-15T08:20:00.000Z · builder-9
- [ ] judge: verdict written
`;
const turn2 = `# Turn 2 check list: E1.8 and E1.9

- [x] orch: builder spun up on the block · 2027-01-15T09:00:00.000Z · orch-1
- [x] judge: verdict written · 2027-01-15T09:40:00.000Z · judge-12
`;
const turn3 = `# Turn 3 check list: E1.7

- [ ] orch: builder spun up on the block
`;
const sheets = [parseSheet(turn1, 1), parseSheet(turn2, 2), parseSheet(turn3, 3)];

test("a check list Keel commits reads back as its turn: the block, each task, who ticked it and when", () => {
  assert.deepEqual(sheets[0], {
    turn: 1,
    block: "E1.7",
    tasks: [
      { role: "orch", task: "builder spun up on the block", ticked: "2027-01-15T08:00:00.000Z", by: "orch-2" },
      { role: "builder", task: "block built and checked with its tests", ticked: "2027-01-15T08:20:00.000Z", by: "builder-9" },
      { role: "judge", task: "verdict written", ticked: null, by: null },
    ],
  });
  assert.deepEqual(linesIn("E1.8 and E1.9, after L280 · B2.1; not E or x1.2"), ["E1.8", "E1.9", "L280", "B2.1"]);
});

test("a run is a turn: from its first tick to the next turn's start; a turn with no tick starts when the one before ended", () => {
  const runs = runsOf(sheets);
  assert.deepEqual(runs.map(({ id, lines, from, to }) => [id, lines, from, to]), [
    ["T1", ["E1.7"], "2027-01-15T08:00:00.000Z", "2027-01-15T09:00:00.000Z"],
    ["T2", ["E1.8", "E1.9"], "2027-01-15T09:00:00.000Z", "2027-01-15T09:40:00.000Z"],
    ["T3", ["E1.7"], "2027-01-15T09:40:00.000Z", null],
  ]);
  assert.equal(runAt(runs, "2027-01-15T07:59:59.000Z"), null);
  assert.equal(runAt(runs, "2027-01-15T08:59:59.000Z"), "T1");
  assert.equal(runAt(runs, "2027-01-15T09:00:00.000Z"), "T2");
  assert.equal(runAt(runs, "2027-01-16T00:00:00.000Z"), "T3");
});

test("turns counted again from 1 (a new Keel account) are put in the order of their time, not of their number", () => {
  const late = parseSheet("# Turn 1 check list: E1.9\n\n- [x] orch: builder spun up on the block · 2027-01-15T10:00:00.000Z · orch-2\n", 1);
  const early = parseSheet("# Turn 2 check list: E1.7\n\n- [x] orch: builder spun up on the block · 2027-01-15T08:00:00.000Z · orch-2\n", 2);
  const runs = runsOf([late, early]);
  assert.deepEqual(runs.map(({ id, from, to }) => [id, from, to]), [
    ["T2", "2027-01-15T08:00:00.000Z", "2027-01-15T10:00:00.000Z"],
    ["T1", "2027-01-15T10:00:00.000Z", null],
  ]);
  assert.equal(runAt(runs, "2027-01-15T10:30:00.000Z"), "T1");
});

test("a session that stays stalled, or waits on the user, is one row with how long, not a row each 5 minutes", () => {
  const still = (at, state = "stalled") => ({ at, worker: "orch", cli: "claude", line: "E1.7", calls: 0, reread: 0, cached: 0, fresh: 0, out: 0, state, why: "no word from the model" });
  const folded = foldLedger([still("2027-01-15T08:00:00.000Z"), still("2027-01-15T08:05:00.000Z"), still("2027-01-15T08:10:00.000Z"), still("2027-01-15T08:15:00.000Z", "you")]);
  assert.deepEqual(folded.map((r) => [r.at, r.to ?? null, r.n ?? 1, r.state]), [
    ["2027-01-15T08:00:00.000Z", "2027-01-15T08:10:00.000Z", 3, "stalled"],
    ["2027-01-15T08:15:00.000Z", null, 1, "you"],
  ]);
});

test("the gap and contra-diff log reads as entries: its day, who wrote it, its lines, its heading; never its body", () => {
  const text = "# Gap and contra-diff log\n\nIntro.\n\n## Block 9 · builder · 2027-01-15\n\n### E1.7 · held: a test reads the reader\n\nSECRET body of the entry.\n\n### E2.5 and E1.6 · contra-diff: ship.sh copies the page\n\nbody\n";
  assert.deepEqual(contraOf(text), [
    // Mended 12-25 (tests/buildlogs.test.mjs): an entry now says its kind, as the log is two logs, Diff and Contra.
    { at: "2027-01-15", who: "builder", kind: "diff", lines: ["E1.7"], what: "Block 9 · E1.7 · held: a test reads the reader" },
    { at: "2027-01-15", who: "builder", kind: "contra", lines: ["E2.5", "E1.6"], what: "Block 9 · E2.5 and E1.6 · contra-diff: ship.sh copies the page" },
  ]);
  assert.doesNotMatch(JSON.stringify(contraOf(text)), /SECRET/);
});

// One of each source, as the PC reads them.
const ledger = [
  { at: "2027-01-15T08:05:00.000Z", worker: "builder-9", cli: "claude", line: "E1.7", calls: 4, reread: 4000, cached: 200, fresh: 40, out: 800, state: "working", why: "running Bash" },
  { at: "2027-01-15T08:10:00.000Z", worker: "judge-12", cli: "claude", line: null, calls: 0, reread: 0, cached: 0, fresh: 0, out: 0, state: "you", why: "waiting for your answer" },
  { at: "2027-01-15T09:10:00.000Z", worker: "builder-7", cli: "codex", line: "E1.8", calls: 2, reread: 100, cached: 0, fresh: 60, out: 200, state: "done", why: "stopped: error or usage limit" },
  { at: "2027-01-15T09:15:00.000Z", worker: "orch-1", cli: "claude", line: null, calls: 0, reread: 0, cached: 0, fresh: 0, out: 0, state: "stalled", why: "no word from the model" },
];
const prov = "[P1 · 2027-01-15 08:30:00 UTC · r12 · judge-12 · Judge] WHAT: the test of E1.7 was read · WHY: to judge it\n[P2 · 2027-01-15 09:20:00 UTC · r14 · audit-11 · Audit] WHAT: the lint was run · WHY: on the push";
const arch = {
  stack: "Keel",
  link: "https://arch.test/arch/#stack=s1",
  rows: [
    { id: "E1.7", text: "THE LINE ITSELF", verdict: { v: "pass", by: "judge-12", level: "Judge", rev: 14, stamp: "2027-01-15 08:50:00", met: 5, of: 5 }, prov, rul: [{ n: 1, status: "current", text: "Built as (a)", why: "the owner said", by: "arch", level: "Arch", at: "2027-01-15 08:40:00", rev: 13 }], fric: [{ n: 1, status: "current", text: "The reader is slow", by: "builder-9", level: "Builder", at: "2027-01-15 08:25:00", rev: 12 }] },
    { id: "E1.8", text: "another", verdict: { v: "fail", by: "judge-12", level: "Judge", rev: 15, stamp: "2027-01-15 09:30:00", met: 2, of: 4 } },
  ],
  revs: [
    { rev: 15, author: "judge-12", action: "Verdict E1.8 · fail 2/4", stamp: "2027-01-15 09:30:00" },
    { rev: 14, author: "judge-12", action: "Verdict E1.7 · pass 5/5", stamp: "2027-01-15 08:50:00" },
    { rev: 13, author: "judge-12", action: "Verdict E1.7 · fail 3/5", stamp: "2027-01-15 08:35:00" },
    { rev: 12, author: "owner", action: "Save E1.7", stamp: "2027-01-15 07:00:00" },
  ],
};
const commits = [
  { commit: "a".repeat(40), at: "2027-01-15T08:15:00.000Z", who: "builder-9", subject: "E1.7: the reader read once", ci: "$ npm ci\nlots\nci passed" },
  { commit: "b".repeat(40), at: "2027-01-15T09:25:00.000Z", who: "builder-7", subject: "Turn 2 check list", ci: "" },
];
const contra = contraOf("## Block 9 · builder · 2027-01-15\n\n### E1.8 · silent: the port\n");
const said = [
  { n: 1, kind: "flag", from: "observer-3", to: "builder-9", text: "drifts from E1.7: a stub", at: "2027-01-15T08:12:00.000Z" },
  { n: 2, kind: "nudge", from: "orch-1", to: "builder-7", text: "go on", at: "2027-01-15T09:05:00.000Z" },
];
const src = { sheets, ledger, arch, commits, contra, said };
const NOW = "2027-01-15T10:00:00.000Z";

// Mended 12-25: Diff stands beside Contra (OWNER WORDS 12-24 23:00: "diff , contra, drift are my logs that are normally
// part of my builds"); his order of 12-23 is kept for the rest.
test("every log the owner named, in his order, and each row keyed on its run and its spec lines", () => {
  const { runs, logs } = logsOf(src, NOW);
  assert.deepEqual(runs.map((r) => r.id), ["T1", "T2", "T3"]);
  assert.deepEqual(logs.map((l) => l.key), ["run", "tokens", "verdicts", "provenance", "drift", "diff", "contra", "access", "questions", "rework", "ci", "errors", "cost", "rulings", "friction", "revisions", "commits"]);
  for (const log of logs) {
    assert.ok(log.label && log.from, `${log.key} says what it is and where it comes from`);
    assert.ok(log.rows.length || log.none, `${log.key} has rows or says why it has none`);
    for (const r of log.rows) assert.deepEqual(Object.keys(r).filter((k) => ["run", "lines", "at", "who", "what"].includes(k)).sort(), ["at", "lines", "run", "what", "who"], `${log.key} row`);
  }
  const of = (key) => logs.find((l) => l.key === key).rows;
  assert.deepEqual(of("run").filter((r) => r.run === "T1").map((r) => [r.lines, r.at, r.who, r.what]), [
    [["E1.7"], "2027-01-15T08:00:00.000Z", "orch-2", "orch: builder spun up on the block"],
    [["E1.7"], "2027-01-15T08:20:00.000Z", "builder-9", "builder: block built and checked with its tests"],
    [["E1.7"], null, "", "judge: verdict written · not ticked"],
  ]);
  assert.deepEqual(of("tokens").map((r) => [r.run, r.lines, r.who]), [["T1", ["E1.7"], "builder-9"], ["T1", [], "judge-12"], ["T2", ["E1.8"], "builder-7"], ["T2", [], "orch-1"]]);
  assert.match(of("tokens")[0].what, /4 calls · 4\.0k re-read · 200 cached · 40 fresh · 800 out · working/);
  // The verdicts as Arch gave them, each one, from its versions; the standing one alone when its history cannot be read.
  assert.deepEqual(of("verdicts").map((r) => [r.run, r.lines, r.at, r.who, r.what]), [
    ["T1", ["E1.7"], "2027-01-15T08:35:00.000Z", "judge-12", "fail 3/5 · r13"],
    ["T1", ["E1.7"], "2027-01-15T08:50:00.000Z", "judge-12", "pass 5/5 · r14"],
    ["T2", ["E1.8"], "2027-01-15T09:30:00.000Z", "judge-12", "fail 2/4 · r15"],
  ]);
  assert.deepEqual(of("provenance").map((r) => [r.run, r.lines, r.at, r.who, r.what]), [
    ["T1", ["E1.7"], "2027-01-15T08:30:00.000Z", "judge-12 · Judge", "P1 · r12 · WHAT: the test of E1.7 was read · WHY: to judge it"],
    ["T2", ["E1.7"], "2027-01-15T09:20:00.000Z", "audit-11 · Audit", "P2 · r14 · WHAT: the lint was run · WHY: on the push"],
  ]);
  assert.deepEqual(of("drift").map((r) => [r.run, r.lines, r.who, r.what]), [["T1", ["E1.7"], "observer-3", "flag to builder-9: drifts from E1.7: a stub"]]);
  // Mended 12-25: this entry ("silent: the port") is a gap, so it is of Diff; Contra holds the contra-diffs alone.
  assert.deepEqual(of("diff").map((r) => [r.run, r.lines, r.at, r.who]), [["T2", ["E1.8"], "2027-01-15", "builder"]]);
  assert.deepEqual(of("contra"), []);
  assert.deepEqual(of("questions").map((r) => [r.run, r.who, r.what]), [["T1", "judge-12", "waiting for your answer"]]);
  assert.deepEqual(of("errors").map((r) => [r.run, r.who, r.what]), [["T2", "builder-7", "stopped: error or usage limit"], ["T2", "orch-1", "stalled: no word from the model"]]);
  // Rework: a line judged again after a fail, and a line built again in a later run.
  assert.deepEqual(of("rework").map((r) => [r.run, r.lines, r.what]), [
    ["T1", ["E1.7"], "pass after fail (r13)"],
    ["T3", ["E1.7"], "built again: first in T1"],
  ]);
  assert.deepEqual(of("ci").map((r) => [r.run, r.lines, r.who, r.what]), [["T1", ["E1.7"], "CI", "aaaaaaa · ci passed"]]);
  assert.deepEqual(of("commits").map((r) => [r.run, r.lines, r.what]), [["T1", ["E1.7"], "aaaaaaa · E1.7: the reader read once"], ["T2", [], "bbbbbbb · Turn 2 check list"]]);
  assert.deepEqual(of("rulings").map((r) => [r.run, r.lines, r.who, r.what]), [["T1", ["E1.7"], "arch · Arch", "E1.7#R1 · current · Built as (a)"]]);
  assert.deepEqual(of("friction").map((r) => [r.run, r.lines, r.what]), [["T1", ["E1.7"], "E1.7#F1 · current · The reader is slow"]]);
  assert.deepEqual(of("revisions").map((r) => [r.run, r.lines, r.what]).slice(0, 2), [[null, ["E1.7"], "r12 · Save E1.7"], ["T1", ["E1.7"], "r13 · Verdict E1.7 · fail 3/5"]]);
  // Cost per passed line: the tokens of a run over the lines that got a pass in it.
  assert.deepEqual(of("cost").map((r) => [r.run, r.lines]), [["T1", ["E1.7"]], ["T2", []]]);
  assert.match(of("cost")[0].what, /^1 passed · per line: 4 calls, 40 fresh, 800 out, 200 cached, 4\.0k re-read$/);
  assert.match(of("cost")[1].what, /^none passed · spent: 2 calls, 60 fresh, 200 out, 0 cached, 100 re-read$/);
  // Arch keeps no access log yet: it says so.
  assert.equal(of("access").length, 0);
  assert.match(logs.find((l) => l.key === "access").none, /Arch build 57/);
  // Never the line's text, a body, a prompt or a screen.
  assert.doesNotMatch(JSON.stringify(logs), /THE LINE ITSELF|SECRET|lots/);
});

test("with no Arch, no Keel flags and no CI notes, each log says where it would come from", () => {
  const { logs } = logsOf({ sheets, ledger: [], arch: null, commits: [], contra: [], said: null }, NOW);
  const none = Object.fromEntries(logs.filter((l) => !l.rows.length).map((l) => [l.key, l.none]));
  assert.match(none.verdicts, /Arch/);
  assert.match(none.drift, /Helm/);
  assert.match(none.ci, /notes/);
  assert.match(none.tokens, /ledger/);
});

test("Arch's history unread (a level that cannot read it): the standing verdicts are the log, and it says so", () => {
  const { logs } = logsOf({ ...src, arch: { ...arch, revs: null } }, NOW);
  const verdicts = logs.find((l) => l.key === "verdicts");
  assert.deepEqual(verdicts.rows.map((r) => [r.lines, r.what]), [[["E1.7"], "pass 5/5 · r14"], [["E1.8"], "fail 2/4 · r15"]]);
  assert.match(verdicts.from, /standing/);
});

// A repo as Keel leaves it: its check lists, its contra log, a commit with a CI note.
function repo() {
  const dir = folder();
  const git = (...args) => execFileSync("git", ["-C", dir, ...args], { env: { ...process.env, GIT_AUTHOR_DATE: "2027-01-15T08:15:00Z", GIT_COMMITTER_DATE: "2027-01-15T08:15:00Z" } });
  git("init", "-q", "-b", "main");
  git("config", "user.name", "builder-9");
  git("config", "user.email", "b@test");
  mkdirSync(join(dir, "log", "turns"), { recursive: true });
  writeFileSync(join(dir, "log", "turns", "turn-1.md"), turn1);
  writeFileSync(join(dir, "log", "turns", "turn-2.md"), turn2);
  writeFileSync(join(dir, "log", "gap-and-contra-diff.md"), "## Block 9 · builder · 2027-01-15\n\n### E1.8 · silent: the port\n");
  git("add", ".");
  git("commit", "-q", "-m", "E1.7: the reader read once");
  git("notes", "--ref=ci", "add", "-m", "$ npm ci\nTOKEN-LIKE-LINE\ncd passed", "HEAD");
  return dir;
}

test("the repo is read on the PC: its check lists, its contra log, its commits with the CI's note", () => {
  const dir = repo();
  const got = readRepo(dir, {});
  assert.deepEqual(got.sheets.map((s) => [s.turn, s.block]), [[1, "E1.7"], [2, "E1.8 and E1.9"]]);
  assert.deepEqual(got.contra.map((c) => c.lines), [["E1.8"]]);
  assert.equal(got.commits.length, 1);
  assert.deepEqual([got.commits[0].at, got.commits[0].who, got.commits[0].subject], ["2027-01-15T08:15:00.000Z", "builder-9", "E1.7: the reader read once"]);
  assert.match(got.commits[0].ci, /cd passed/);
  assert.deepEqual(readRepo(folder(), {}), { sheets: [], contra: [], commits: [] });
});

test("the PC serves its docs window at /docs, and the logs to that window alone", async (t) => {
  const home = folder();
  const port = await freePort();
  mkdirSync(join(home, "ledger"));
  writeFileSync(join(home, "ledger", "2027-01-15.jsonl"), ledger.map((r) => JSON.stringify(r)).join("\n") + "\n");
  // Mended 12-25 (the docs are the loaded stack's: tests/stackdocs.test.mjs): the repository is no longer named in the
  // config; the stack is handed with the checkout Arch names for it, and the docs are asked for that stack.
  const dir = repo();
  writeFileSync(join(home, "config.json"), JSON.stringify({ site: "http://127.0.0.1:9", port }));
  await run(t, "pc/direct-connection.mjs", [], { DIRECT_HOME: home, HOME: home, XDG_RUNTIME_DIR: home }, port);
  const at = `http://localhost:${port}`;
  assert.equal((await call(`${at}/api/docshanded`, { method: "POST", body: { stack: { id: "s1", title: "Try" }, arch: null, code: { repo: dir, root: dir }, workers: ["builder-9", "judge-12", "builder-7", "orch-1"], turns: null, said: null }, headers: { origin: at } })).status, 200);
  const page = await call(`${at}/docs`);
  assert.equal(page.status, 200);
  assert.match(page.text, /<title>Docs · Direct Connection<\/title>/);
  assert.equal(page.text, readFileSync(join(import.meta.dirname, "..", "pc", "docs.html"), "utf8"));
  assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal(page.headers.get("x-frame-options"), "DENY");
  assert.equal((await call(`${at}/api/docs`, { method: "POST", body: { stack: "s1" }, headers: { origin: "https://exnulla.com" } })).status, 403);
  const got = await call(`${at}/api/docs`, { method: "POST", body: { stack: "s1" }, headers: { origin: at } });
  assert.equal(got.status, 200);
  assert.deepEqual(got.json.runs.map((r) => r.id), ["T1", "T2"]);
  const of = (key) => got.json.logs.find((l) => l.key === key);
  assert.deepEqual(of("tokens").rows.map((r) => r.who), ["builder-9", "judge-12", "builder-7", "orch-1"]);
  assert.deepEqual(of("ci").rows.map((r) => r.what), ["0000000 · cd passed".replace("0000000", of("commits").rows[0].what.slice(0, 7))]);
  assert.match(of("verdicts").none, /Arch/);
  assert.doesNotMatch(got.text, /TOKEN-LIKE-LINE/);
});

test("the docs window: a run or a line is one click to it in every log, kept in the address, with keys", () => {
  const html = readFileSync(join(import.meta.dirname, "..", "pc", "docs.html"), "utf8");
  assert.match(html, /#run=/);
  assert.match(html, /#line=/);
  assert.match(html, /addEventListener\('hashchange'/);
  assert.match(html, /post\('docs'/);
  // Keys: / the line box, R the runs, Esc all again, U read again; shown on the buttons as on Arch and Keel.
  for (const key of ["/", "R", "Esc", "U"]) assert.match(html, new RegExp(`data-key="${key.replace("/", "\\/")}"`));
  // Rows are put as text, never as HTML: a log may hold anything.
  assert.doesNotMatch(html, /innerHTML/);
});

// e4, the PC's end: the Helm's part Docs reads Keel's turns and flags with the one sign-in and hands them to the docs
// window of this PC (as a handler is handed), which keeps them here; the live turns stand over the committed ones.
test("Keel's turns and flags handed by the site of this PC are kept on the PC and read into the logs", async (t) => {
  const home = folder();
  const port = await freePort();
  // Mended 12-25 (tests/stackdocs.test.mjs): the turns are handed WITH their stack and kept a stack apart
  // (docs-<stack id>.json, not docs-handed.json); the checkout is the one Arch names, not one of the config.
  const dir = repo();
  writeFileSync(join(home, "config.json"), JSON.stringify({ site: "http://127.0.0.1:9", port }));
  await run(t, "pc/direct-connection.mjs", [], { DIRECT_HOME: home, HOME: home, XDG_RUNTIME_DIR: home }, port);
  const at = `http://localhost:${port}`;
  const handed = { stack: { id: "s1", title: "Try" }, arch: null, code: { repo: dir, root: dir }, workers: [], turns: [parseSheet(turn3, 3), { ...parseSheet(turn2, 2), block: "E1.8" }], said };
  assert.equal((await call(`${at}/api/docshanded`, { method: "POST", body: handed, headers: { origin: "https://exnulla.com" } })).status, 403);
  assert.equal((await call(`${at}/api/docshanded`, { method: "POST", body: { ...handed, turns: "no" }, headers: { origin: at } })).status, 409);
  assert.equal((await call(`${at}/api/docshanded`, { method: "POST", body: { ...handed, turns: [{ turn: 1, block: "x", tasks: [{ role: "orch", task: "t", ticked: "not a time", by: null }] }] }, headers: { origin: at } })).status, 409);
  assert.equal((await call(`${at}/api/docshanded`, { method: "POST", body: handed, headers: { origin: at } })).status, 200);
  assert.equal(statSync(join(home, "docs-s1.json")).mode & 0o777, 0o600);
  const got = await call(`${at}/api/docs`, { method: "POST", body: { stack: "s1" }, headers: { origin: at } });
  assert.deepEqual(got.json.runs.map((r) => [r.id, r.block]), [["T1", "E1.7"], ["T2", "E1.8"], ["T3", "E1.7"]]);
  assert.deepEqual(got.json.logs.find((l) => l.key === "drift").rows.map((r) => r.who), ["observer-3"]);
  assert.equal(got.json.site, "http://127.0.0.1:9");
});

test("the docs window takes what the site of its PC hands, answers it, and makes a pack when the address asks (#pack=T12)", () => {
  const html = readFileSync(join(import.meta.dirname, "..", "pc", "docs.html"), "utf8");
  assert.match(html, /addEventListener\('message'/);
  assert.match(html, /e\.origin !== docs\?\.site/);
  assert.match(html, /postMessage\(\{ dc: 'got' \}, e\.origin\)/);
  assert.match(html, /post\('docshanded'/);
  assert.match(html, /get\('pack'\)/);
});

// BOT WORDS (JOB-HELM.md (e), slice e5): Arch build 57 keeps an access log for each stack, a row {at, who, kind, level,
// what, lines} for every call a login makes on it, read by the owner and the levels that read the history (verb "access").
// The PC reads it with its own reader login; each row is keyed on the run of its time and the lines it named, and a run's
// Audit pack carries the rows of its time and of its lines.
test("the Access log is Arch's access log of the stack: each row keyed on the run of its time and the lines it named", async () => {
  const { packOf } = await import("../pc/pack.mjs");
  const access = [
    { at: "2027-01-15T07:30:00.000Z", who: "owner", kind: "person", level: "owner", what: "state", lines: [] },
    { at: "2027-01-15T08:20:00.000Z", who: "judge-12", kind: "llm", level: "judge", what: "verdict", lines: ["E1.7"] },
  ];
  const docs = logsOf({ ...src, arch: { ...arch, access } }, NOW);
  const log = docs.logs.find((l) => l.key === "access");
  assert.deepEqual(log.rows.map((r) => [r.run, r.lines, r.at, r.who, r.what]), [
    [null, [], "2027-01-15T07:30:00.000Z", "owner", "state · owner"],
    ["T1", ["E1.7"], "2027-01-15T08:20:00.000Z", "judge-12", "verdict · judge · an agent"],
  ]);
  assert.match(log.from, /Arch · Keel/);
  const pack = packOf(docs, "T1", [], NOW);
  assert.deepEqual(pack.parts.access.rows.map((r) => r.who), ["judge-12"]);
  assert.equal(pack.parts.access.none, "");
  // A login that may not read it, or an Arch older than build 57: none, and it says why.
  const none = logsOf({ ...src, arch: { ...arch, access: null } }, NOW).logs.find((l) => l.key === "access");
  assert.equal(none.rows.length, 0);
  assert.match(none.none, /owner and the levels that read the history/);
  assert.match(none.none, /Arch build 57/);
});

// Mended 12-25 (tests/stackdocs.test.mjs): the PC had ONE reader login, of one stack named in its config; the access log
// of the loaded stack is read by the Helm with the visitor's own sign-in and handed, so the PC asks Arch for none.
test("the PC asks Arch for no access log itself: the loaded stack's comes with what the Helm hands", () => {
  const pc = readFileSync(join(import.meta.dirname, "../pc/direct-connection.mjs"), "utf8");
  assert.doesNotMatch(pc, /archPost\("access"/);
});

// OWNER WORDS 12-23 22:5x (verbatim in ~/keel-panel/JOB-MENUS.md): "I click on a log and can't get back to the list of
// logs. need a print or save/share button... so I can share the log to another part of my drive without moving it from
// there. probably a print button"; 23:0x: "the docs window on your pc didn't answer for the audit pack ... it should just
// open the blank audit pack I would think,, "audit was not run"". BOT WORDS: a log clicked in the list opens alone, with
// All logs (B, Backspace or Esc) to come back, Save a copy (S: the rows shown, as a .csv; the log stays where it is) and
// Print (T); the Audit pack button always answers, in a line that is seen, and says "Audit was not run" when it was not.
test("a log opens alone and comes back to the list; Save a copy and Print; the Audit pack always answers", () => {
  const html = readFileSync(join(import.meta.dirname, "..", "pc", "docs.html"), "utf8");
  for (const words of ["'data-key': 'B'", "'← All logs'", "'data-key': 'S'", "'Save a copy'", "'data-key': 'T'", "'Print'", "window.print()", "text/csv", "@media print"]) assert.ok(html.includes(words), words);
  assert.match(html, /e\.key === 'Backspace'/);
  assert.doesNotMatch(html, /<button id="pack"[^>]*disabled/);
  assert.match(html, /<p id="say" role="status" hidden><\/p>/);
  assert.match(html, /Audit was not run/);
  assert.match(html, /Choose a run: the Audit pack is of one run/);
});

// FOUND 12-26 about 01:00 CST on the owner's PC: the Provenance log of Market Intelligence Engine read "No provenance
// entry in Arch" while Arch answered 637 entries. The reader took an entry's number for one word ("P1"); Arch numbers an
// entry by its line: "E4.6.1#1", "L160#1", "R1.1#1". OWNER WORDS 12-26: "I see providense, contra, verdicts... I mean is
// this not pulses????"
test("the Provenance log reads Arch's entries by their real numbers: a line's ID, #, the entry's number", () => {
  const prov = "[E4.6.1#1 · 2026-12-24 22:23:46 UTC · r477 · Some-arch · Arch] WHAT: a ruling was written · WHY: the audit asked\n[E4.6.1#2 · 2026-12-25 01:00:19 UTC · r990 · Some-judge · Judge] WHAT: try 2 · WHY: seen";
  const rows = [{ id: "E4.6.1", prov }, { id: "L160", prov: "[L160#1 · 2026-12-20 05:37:01 UTC · r151 · Some-audit · Audit] WHAT: a test · WHY: asked" }, { id: "R1.1", prov: "(closed) [R1.1#1 · 2026-12-20 04:57:16 UTC · r120 · Some-audit · Audit] WHAT: audit of r99 · WHY: proven" }];
  const log = logsOf({ arch: { stack: "Any", rows }, checkout: "" }).logs.find((l) => l.key === "provenance");
  assert.equal(log.rows.length, 4);
  assert.deepEqual(log.rows.map((r) => [r.lines[0], r.who]), [["R1.1", "Some-audit · Audit"], ["L160", "Some-audit · Audit"], ["E4.6.1", "Some-arch · Arch"], ["E4.6.1", "Some-judge · Judge"]]);
  assert.match(log.rows[3].what, /^E4\.6\.1#2 · r990 · WHAT: try 2/);
  assert.equal(log.none, "");
});
