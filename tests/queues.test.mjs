// The signal buttons of Keel's page are the QUEUES of the open stack. OWNER WORDS 12-24 22:11 and 22:14 (JOB-MENUS,
// the last two entries): "friction diff contra drift judgements verdicts requests questions you didn't pick any of
// those up ??? this needs to be fixed,, it's the same problem as the builder"; "it' not one question .. I might have
// 8 or 10 questions waiting for me, or 16 reviews, or 126 frictions I need to review... remember this is not just this
// one build specific .. this is for any build that gets loaded up."
// BOT WORDS: a queue is read from what every stack keeps the same way: the stack's own records in Arch (asked by the
// page with the visitor's own sign-in: friction reports, verdicts, disputed verdicts) and the workers of the stack on
// the PC that wait for an answer. No file, folder or build is named. A friction report waits while it is current or
// proposed. A count is every entry that waits, however many. A signal with nothing behind it on the open stack is not
// shown. The logs an older config of the PC names for its one build stay on that build. These lines of the page are
// run here as they stand.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { root } from "./help.mjs";

const page = readFileSync(join(root, "web/keel.html"), "utf8");
const lines = page.slice(page.indexOf("// <queues>"), page.indexOf("// </queues>"));
const { queues, signalOf, standing } = new Function(`${lines}\nreturn { queues, signalOf, standing: typeof standing === "function" ? standing : null };`)();

const fric = (n, status, at = "2026-12-24 10:00:00") => ({ n, status, at, by: "Some-arch", text: `friction ${n}`, why: "" });
const judged = (v, stamp, disputed) => ({ v, stamp, by: "Some-judge", rev: 7, ...(disputed ? { disputed: { by: "Some-audit", stamp: disputed } } : {}) });
const asking = (worker) => ({ worker, login: "x", role: "builder", state: "ask" });

test("126 friction reports that wait are 126, whatever the stack and however they lie on its lines", () => {
  const rows = Array.from({ length: 42 }, (_, i) => ({ id: `E1.${i + 1}`, fric: [fric(1, "current"), fric(2, "proposed"), fric(3, "current")] }));
  const q = queues(rows, [], {});
  assert.equal(q.friction.n, 126);
  assert.equal(q.friction.entries.length, 126);
  assert.equal(q.friction.entries[0].id, "E1.1#F1");
  assert.equal(q.friction.waits, 126);
});

// MENDED 12-26 about 01:20 CST (the web builder seat outside tmux): this test held "a friction report that is superseded,
// archived or historical ... is not counted", so the button said 4 on a stack whose Friction log in the docs says 9.
// OWNER WORDS 12-26 about 01:05 CST: "according to helm docs friction there are 9 frictions. ????? ... doing half assed
// job again". BOT WORDS: the button's number is the log's number, every report of the stack as the docs count them;
// how many of them wait (current or proposed) is kept beside it and each entry carries its status.
test("every friction report of the stack is counted, as its log in the docs counts them; the ones that wait are told apart", () => {
  const q = queues([{ id: "E2.1", fric: [fric(1, "superseded"), fric(2, "archived"), fric(3, "historical"), fric(4, "current"), fric(5, "proposed")] }], [], {});
  assert.equal(q.friction.n, 5);
  assert.equal(q.friction.waits, 2);
  assert.deepEqual(q.friction.entries.map((e) => [e.id, e.status]), [["E2.1#F1", "superseded"], ["E2.1#F2", "archived"], ["E2.1#F3", "historical"], ["E2.1#F4", "current"], ["E2.1#F5", "proposed"]]);
});

test("the questions are every one that waits: each worker of the stack waiting for an answer and each disputed verdict", () => {
  const rows = Array.from({ length: 7 }, (_, i) => ({ id: `E3.${i + 1}`, verdict: judged("pass", "2026-12-24 11:00:00", "2026-12-24 12:00:00") }));
  rows.push({ id: "E3.8", verdict: judged("pass", "2026-12-24 11:00:00") });
  const q = queues(rows, [asking("one"), asking("two"), asking("three")], {});
  assert.equal(q.questions.n, 10);
  assert.equal(q.questions.entries.filter((e) => e.worker).length, 3);
  assert.equal(q.verdicts.n, 8);
});

test("two stacks never mix: each is counted from its own rows and its own workers", () => {
  const one = queues([{ id: "E1.1", fric: [fric(1, "current")], verdict: judged("fail", "2026-12-24 09:00:00") }], [asking("pulse builder")], {});
  const two = queues([{ id: "E1.1" }, { id: "E1.2" }], [], {});
  assert.deepEqual([one.friction.n, one.verdicts.n, one.questions.n], [1, 1, 1]);
  assert.deepEqual([two.friction.n, two.verdicts.n, two.questions.n], [0, 0, 0]);
});

test("new is what came after the queue was last opened; a worker that waits is new until it is answered", () => {
  const rows = [{ id: "E4.1", fric: [fric(1, "current", "2026-12-24 08:00:00"), fric(2, "current", "2026-12-24 20:00:00")], verdict: judged("pass", "2026-12-24 21:00:00") }];
  const q = queues(rows, [asking("one")], { friction: "2026-12-24 12:00:00", verdicts: "2026-12-24 21:00:00", questions: "2026-12-24 23:00:00" });
  assert.equal(q.friction.fresh, 1);
  assert.equal(q.verdicts.fresh, 0);
  assert.equal(q.questions.fresh, 1);
  // the newest time of a queue is what "opened" keeps
  assert.equal(q.friction.newest, "2026-12-24 20:00:00");
});

test("a stack with no rows read yet (not signed in to Arch, or no Arch stack) has no queue from Arch", () => {
  const q = queues(null, [asking("one")], {});
  assert.equal(q.friction, null);
  assert.equal(q.verdicts, null);
  assert.equal(q.questions.n, 1);
});

// MENDED 12-26 about 01:20 CST (the web builder seat outside tmux): this test held "a signal with nothing behind it on
// the open stack is not shown" (web builder 1, 12-25: a button only when an entry stood behind it, and Judgements on no
// stack). OWNER WORDS 12-26 about 01:05 CST: "when you 'fixed' the buttons you fixed them by deleting most of them.. and
// simply said there isn't logs for this ... the fucking buttons should have never been 'fixed' or deleted from keel page
// (software) just because a fucking active build doesn't have those logs.... because the next fucking active build might
// have those fucking logs in it"; "keels page has no providense on it at all". So: every signal has its button on every
// stack, with its number, also when the number is 0. What still stands of the older test: no count of an older config
// of the PC stands in for one. BOT WORDS: where nothing can be counted yet (no record read from Arch, or the PC has not
// counted the stack) the number is null, shown as no number: a 0 there would be a false count.
const EVERY = ["friction", "diff", "contra", "drift", "judgements", "verdicts", "provenance", "requests", "questions"];
test("every signal has its button on every stack, also with nothing behind it; none is hidden", () => {
  const q = queues([{ id: "E1.1", pins: [{ id: "L1" }], fric: [fric(1, "current")] }], [], { friction: "2026-12-24 10:00:00" });
  for (const key of EVERY) assert.ok(Array.isArray(signalOf(key, q, {}, {})), key);
  for (const key of EVERY) assert.ok(Array.isArray(signalOf(key, q, null, {})), key + " with no PC");
  assert.match(page, new RegExp("const SIGNALS = \\[" + EVERY.map((k) => `\\['${k}', '[A-Z][a-z]+', '[A-Z]'\\]`).join(", ") + "\\];"));
  // the PC counted this stack and holds none of these logs: 0, and the log on the PC is where it opens
  for (const key of ["diff", "contra", "drift"]) assert.deepEqual(signalOf(key, q, {}, {}), [0, 0, "docs"], key);
  assert.deepEqual(signalOf("requests", q, {}, {}), [0, 0, "arch"]);
  assert.deepEqual(signalOf("verdicts", q, {}, {}), [0, 0, "arch"]);
  assert.deepEqual(signalOf("provenance", q, {}, {}), [0, 0, "arch"]);
  // nothing counted yet: no number, never a false 0
  for (const key of ["diff", "contra", "drift", "judgements"]) assert.deepEqual(signalOf(key, q, null, {}), [null, 0, "docs"], key);
  assert.deepEqual(signalOf("judgements", q, {}, {}), [null, 0, "docs"]);
  for (const key of ["friction", "verdicts", "provenance", "requests"]) assert.deepEqual(signalOf(key, queues(null, [], {}), {}, {}), [null, 0, "arch"], key);
  // what the PC counted of the loaded stack
  assert.deepEqual(signalOf("diff", q, { diff: [36, "2026-12-25"] }, {}), [36, 1, "docs"]);
  assert.deepEqual(signalOf("diff", q, { diff: [36, "2026-12-25"] }, { diff: "2026-12-25" }), [36, 0, "docs"]);
  assert.deepEqual(signalOf("judgements", q, { judgements: [955, "2026-12-26T06:18:31.000Z"] }, {}), [955, 1, "docs"]);
  // Arch's own records are counted from Arch alone, whatever a PC sends under their names
  assert.equal(signalOf("friction", q, { friction: [209, 3] }, {})[0], 1);
  assert.equal(signalOf("friction", q, null, {})[2], "arch");
  assert.equal(signalOf("questions", queues([], [asking("a"), asking("b")], {}), null, {})[0], 2);
});

test("the bar draws a button for every signal and drops none; a press never answers that nothing is kept", () => {
  const draw = page.slice(page.indexOf("$('#tools').replaceChildren("), page.indexOf("$('#agents').replaceChildren("));
  assert.doesNotMatch(draw, /got && el\(|filter\(Boolean\)/);
  assert.doesNotMatch(page, /Nothing of this kind is kept/);
});

// OWNER WORDS 12-26 about 01:05 CST: "keels page has no providense on it at all.... ?????". The entries are the loaded
// stack's own, as Arch answers the visitor's sign-in (each "[<line>#<n> · <time> UTC · r<rev> · <login> · <level>] ...").
test("provenance is a signal of the open stack: every entry on its lines, by its number in Arch", () => {
  const prov = "[E4.6.1#1 · 2026-12-24 22:23:46 UTC · r477 · Some-arch · Arch] WHAT: a ruling was written · WHY: the audit asked\n[E4.6.1#2 · 2026-12-25 01:00:19 UTC · r990 · Some-judge · Judge] WHAT: try 2 · WHY: seen";
  const q = queues([{ id: "E4.6.1", prov }, { id: "L160", prov: "[L160#1 · 2026-12-20 05:37:01 UTC · r151 · Some-audit · Audit] WHAT: a test · WHY: asked" }, { id: "E1.1" }], [], { provenance: "2026-12-24 23:00:00" });
  assert.equal(q.provenance.n, 3);
  assert.equal(q.provenance.fresh, 1);
  assert.deepEqual(q.provenance.entries.map((e) => e.id), ["L160#1", "E4.6.1#1", "E4.6.1#2"]);
  assert.deepEqual([q.provenance.entries[2].at, q.provenance.entries[2].rev, q.provenance.entries[2].by], ["2026-12-25 01:00:19", 990, "Some-judge · Judge"]);
  assert.match(q.provenance.entries[2].text, /^WHAT: try 2/);
  assert.deepEqual(signalOf("provenance", q, null, { provenance: "2026-12-24 23:00:00" }), [3, 1, "arch"]);
  assert.equal(queues(null, [], {}).provenance, null);
});

test("the page asks Arch for the open stack's own records, and names no build, file or folder for a signal", () => {
  assert.match(page, /send\('\/api\/state', \{ stack: /);
  assert.doesNotMatch(lines, /Keel|pulse|\.md|\.jsonl|\/home\//i);
});

// OWNER WORDS 12-24 23:00 (JOB-MENUS last entry): "the whole ... helm app is for the active build.. the whole ... Keel
// app is for the active build.. neither have anything to do with the Keel build because it's not active, if I loaded
// the Keel build then both would be on the keel data, if I loaded malbolge then that data"; "these buttons are for the
// user to have a quick glance without having to go back to arch and hunt line by line to see the problems. the friction
// button is correct, the verdict just dumping me into arch not so much"; "reviews.. not requests ,, mistyped".
test("the numbers of the bar are the loaded stack's own: sections from its verdicts, tokens of its own workers, the line its own worker is on", () => {
  const rows = [
    { id: "E0.1", verdict: judged("pass", "2026-12-24 09:00:00") }, // section 0 is rules: nothing of it is judged
    { id: "E1.1", verdict: judged("pass", "2026-12-24 09:00:00") }, { id: "E1.2", verdict: { ...judged("pass", "2026-12-24 09:00:00"), stale: true } },
    { id: "E2.1" }, { id: "B1.1", verdict: judged("pass", "2026-12-24 09:00:00") },
  ];
  const own = [{ worker: "pulse judge", role: "judge", state: "idle" }, { worker: "pulse builder", role: "builder", state: "on", id: "E2.1" }];
  // what the PC counted for every worker on it: [its role in an older config, CLI, in all, today]; "builder" is another build's
  const spent = { "pulse builder": ["", "claude", 5000, 100], "pulse judge": ["", "claude", 700, 0], builder: ["builder", "claude", 99999, 9] };
  const s = standing(rows, own, spent);
  assert.deepEqual(s.sections, [["1", 1, 2], ["2", 0, 1]]);
  assert.deepEqual(s.working, ["E2.1", "pulse builder"]);
  assert.deepEqual(s.tokens, { builder: 5000, judge: 700 });
  assert.equal(s.total, 5700);
});

test("with no records read and no worker of the stack, the bar has nothing of another build to show", () => {
  const s = standing(null, [], { builder: ["builder", "claude", 99999, 9] });
  // null, not 0 (mended 12-24 23:05: seen in the browser trial, a zero for workers the PC never counted is a false count)
  assert.deepEqual([s.sections, s.working, s.tokens, s.total], [null, null, {}, null]);
  assert.equal(standing([], [{ worker: "new one", role: "builder", state: "on" }], { builder: ["builder", "claude", 99999, 9] }).total, null);
});

test("the verdicts are a log read at a glance: each judged line with its verdict, what was met, stale or disputed", () => {
  const q = queues([{ id: "E5.1", verdict: { ...judged("progress", "2026-12-24 09:00:00", "2026-12-24 10:00:00"), met: 2, of: 3, stale: true } }, { id: "E5.2", verdict: judged("pass", "2026-12-24 09:30:00") }], [], {});
  assert.deepEqual(q.verdicts.entries.map((e) => [e.id, e.text]), [["E5.1", "progress 2/3 · stale · disputed"], ["E5.2", "pass"]]);
  assert.doesNotMatch(page, /key === 'verdicts'\) return openArch\(\)/);
});

test("the button is Reviews, and the bar never says its numbers are another build's", () => {
  assert.match(page, /\['requests', 'Reviews', 'R'\]/);
  assert.doesNotMatch(page, /counts tokens for|Your PC runs <|'Your PC runs ' \+/);
});
