// The workers of the open stack, as Keel's page files them. OWNER WORDS 12-24 20:00 and 20:20 (JOB-MENUS "THE BIG MISS"):
// "those buttons have to see what ever workers are assgined to that stack. and tomorrow a different stack and workers,
// and the next day a different one. and when 7000 people are using it on different stacks of theirs each stack will have
// different workers signed in on different creds"; "the active stack is in the drop down and those workers are cred's
// into that stack,, they are tied to it". The page asks Arch for the logins of the open stack (each with its level) and
// keeps of the PC's workers the ones whose login is one of them. These lines of the page are run here as they stand.
// BOT WORDS: a worker with no login in its log is filed under no stack, never guessed; a seat of the PC's own older
// config (it has a role there) with no login stays on the one build that config names.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { root } from "./help.mjs";

const page = readFileSync(join(root, "web/keel.html"), "utf8");
const lines = page.slice(page.indexOf("// <filed>"), page.indexOf("// </filed>"));
const { filed, levelsBy } = new Function(`${lines}\nreturn { filed, levelsBy };`)();

// One PC, the workers of two stacks on it, as its tick names them.
const w = (worker, login, role = "") => ({ worker, login, role, state: "on" });
const pc = [
  w("pulse builder", "Pulse-builder"), w("pulse tester", "Pulse-tester"), w("pulse judge", "Pulse-judge"),
  w("mill builder", "Mill-builder"), w("shared", "Both-audit"), w("loose", ""), w("gone", "Taken-away"), w("old seat", "", "orch"),
];
// What Arch answers `users` for each stack: a name, a level, and whether the login was taken away.
const pulse = [{ name: "Pulse-builder", role: "builder" }, { name: "Pulse-tester", role: "tester" }, { name: "Pulse-judge", role: "judge" }, { name: "Both-audit", role: "audit" }, { name: "Taken-away", role: "builder", disabled: true }, { name: "Owner", role: "", owner: true }];
const mill = [{ name: "Mill-builder", role: "builder" }, { name: "Both-audit", role: "judge" }];
const names = (list) => list.map((one) => one.worker).sort();

test("each stack shows its own workers and no other's, each with the level its login has on that stack", () => {
  const one = filed(pc, levelsBy(pulse), false), two = filed(pc, levelsBy(mill), false);
  assert.deepEqual(names(one.own), ["pulse builder", "pulse judge", "pulse tester", "shared"]);
  assert.deepEqual(names(two.own), ["mill builder", "shared"]);
  assert.equal(one.own.find((x) => x.worker === "pulse tester").role, "tester");
  assert.equal(one.own.find((x) => x.worker === "pulse builder").role, "builder");
  // every worker is in one of the two lists: none is lost
  assert.equal(one.own.length + one.rest.length, pc.length);
  assert.deepEqual(names(two.rest), ["gone", "loose", "old seat", "pulse builder", "pulse judge", "pulse tester"]);
});

test("a login on two stacks: its worker shows on both, with the level it has on each", () => {
  assert.equal(filed(pc, levelsBy(pulse), false).own.find((x) => x.worker === "shared").role, "audit");
  assert.equal(filed(pc, levelsBy(mill), false).own.find((x) => x.worker === "shared").role, "judge");
});

test("a login taken away in Arch ties its worker to the stack no longer", () => {
  assert.ok(!names(filed(pc, levelsBy(pulse), false).own).includes("gone"));
  assert.ok(names(filed(pc, levelsBy(pulse), false).rest).includes("gone"));
});

test("a worker with no login is of no stack: never guessed, and not lost", () => {
  for (const logins of [levelsBy(pulse), levelsBy(mill), null]) {
    const got = filed(pc, logins, false);
    assert.ok(!names(got.own).includes("loose"));
    assert.ok(names(got.rest).includes("loose"));
  }
});

test("a seat of the PC's older config with no login stays on the build that config names, with its role there; a login stands over it", () => {
  const there = filed([...pc, w("old builder", "Pulse-builder", "orch")], levelsBy(mill), true);
  assert.deepEqual(names(there.own), ["mill builder", "old seat", "shared"]);
  assert.equal(there.own.find((x) => x.worker === "old seat").role, "orch");
  // on another stack the seat of the config is not claimed
  assert.ok(!names(filed(pc, levelsBy(pulse), false).own).includes("old seat"));
  // and a seat of the config that signs in with a login of another stack goes where its login is
  assert.equal(filed([w("old builder", "Pulse-builder", "orch")], levelsBy(pulse), false).own[0].role, "builder");
});

test("a tick of a PC half from before (no login named) still shows its seats on the build its config names", () => {
  const old = [{ worker: "builder", role: "builder", state: "on" }, { worker: "judge", role: "judge", state: "idle" }];
  assert.deepEqual(names(filed(old, levelsBy(mill), true).own), ["builder", "judge"]);
  assert.deepEqual(names(filed(old, null, true).own), ["builder", "judge"]);
  assert.deepEqual(filed(old, levelsBy(pulse), false).own, []);
});

test("a login named as a word every object has is a login like any other", () => {
  assert.deepEqual(filed([w("odd", "constructor"), w("odd 2", "__proto__")], levelsBy(pulse), false).own, []);
  assert.equal(filed([w("odd", "constructor")], levelsBy([{ name: "constructor", role: "builder" }]), false).own[0].role, "builder");
});

test("with no PC, or the logins not read, nothing is claimed", () => {
  assert.deepEqual(filed(undefined, levelsBy(pulse), false), { own: [], rest: [] });
  assert.deepEqual(filed(pc, null, false).own, []);
});

// OWNER WORDS 12-25 11:07: "if I switch builds the site should switch the data to the new active build stack ... all the
// docs, workers, handlers displayed and served should be for that build stack". BOT WORDS 12-25: the tick names the
// stack a worker's sign-in names; the page is given the open stack (its id and title) and files by it first.
const mie = { id: "id-pulse", title: "Pulse" }, other = { id: "id-mill", title: "Mill" };
test("a login on two stacks: a worker whose sign-in names one of them shows on that one only (by title or by id)", () => {
  const list = [{ worker: "shared", login: "Both-audit", stack: "Mill", role: "" }, { worker: "by id", login: "Both-audit", stack: "id-pulse", role: "" }];
  assert.deepEqual(names(filed(list, levelsBy(pulse), false, mie).own), ["by id"]);
  assert.deepEqual(names(filed(list, levelsBy(mill), false, other).own), ["shared"]);
  assert.equal(filed(list, levelsBy(mill), false, other).own[0].role, "judge");
});

test("a worker handed the way in to the open stack, not signed in yet, is of that stack with no level; of another stack it is not", () => {
  const list = [{ worker: "orch", login: "", stack: "Pulse", role: "" }];
  const got = filed(list, levelsBy(pulse), false, mie);
  assert.deepEqual(names(got.own), ["orch"]);
  assert.equal(got.own[0].role, "");
  assert.deepEqual(filed(list, levelsBy(mill), false, other).own, []);
});

test("a visitor who may not read the stack's logins still sees the workers whose sign-in names the open stack", () => {
  const list = [{ worker: "named", login: "Pulse-builder", stack: "Pulse", role: "" }, { worker: "unnamed", login: "Pulse-builder", stack: "", role: "" }];
  assert.deepEqual(names(filed(list, null, false, mie).own), ["named"]);
});

test("a sign-in that names the open stack with a login taken away there, or one the stack does not hold, ties nothing", () => {
  const list = [{ worker: "gone", login: "Taken-away", stack: "Pulse", role: "" }, { worker: "odd", login: "Nobody", stack: "Pulse", role: "" }];
  assert.deepEqual(filed(list, levelsBy(pulse), false, mie).own, []);
});

test("a tick that names no stack is filed by the login alone, as before", () => {
  assert.deepEqual(names(filed(pc, levelsBy(pulse), false, mie).own), ["pulse builder", "pulse judge", "pulse tester", "shared"]);
});

// OWNER WORDS 12-25 11:07: "if I switch builds the site should switch the data to the new active build stack.. i.e. right
// now pulse ... is active so all the docs, workers, handlers displayed and served should be for that build stack, if I
// changed to Keel, or malbolge the helm and keel data served would be the data for those buildsstacks respectively".
// BOT WORDS: a stack that is loaded and not being built now still has its workers: the ones the PC knows (it holds their
// count, `spent[name] = [role, CLI, in all, today, login, stack]`) that do not run. Keel's page shows them on their own
// stack as not running, with their tokens, as the Helm does; never on another stack, and never as signed in.
const { goneOf } = new Function(`${lines}\nreturn { goneOf };`)();
const spent = { "pulse builder": ["", "claude", 9, 9, "Pulse-builder", "Pulse"], "mill builder": ["", "claude", 500, 0, "Mill-builder", "Mill"], "mill judge": ["", "claude", 70, 0, "Both-audit", "Mill"], "nobody": ["", "claude", 5, 0, "", ""] };

test("a worker the PC knows that does not run now is of the stack its last sign-in named, there as not running", () => {
  const live = [{ worker: "pulse builder", login: "Pulse-builder", stack: "Pulse", state: "on" }];
  const gone = goneOf(spent, live);
  assert.deepEqual(names(gone), ["mill builder", "mill judge", "nobody"], "one that runs is not in it");
  assert.ok(gone.every((one) => one.state === "off"));
  assert.deepEqual(gone.find((one) => one.worker === "mill judge"), { worker: "mill judge", login: "Both-audit", stack: "Mill", state: "off" });
  const onMill = filed(gone, levelsBy(mill), false, { id: "m1", title: "Mill" }), onPulse = filed(gone, levelsBy(pulse), false, { id: "p1", title: "Pulse" });
  assert.deepEqual(names(onMill.own), ["mill builder", "mill judge"]);
  assert.equal(onMill.own.find((one) => one.worker === "mill judge").role, "judge", "its level is its login's on the stack");
  assert.deepEqual(onPulse.own, [], "a login of both stacks whose sign-in named the other stack is not of this one");
  assert.deepEqual(goneOf(null, live), []);
  assert.deepEqual(names(goneOf(spent, null)), ["mill builder", "mill judge", "nobody", "pulse builder"]);
});

test("the page files the not-running workers of the open stack after the running ones, words them, and never opens a window or a sign-in for one", () => {
  assert.match(page, /const sorted = \(\) => \{[^\n]*filed\(on \? tick\?\.workers : \[\], logins, false, archStack\)[^\n]*goneOf\(tick\?\.spent, tick\?\.workers\)[^\n]*\};/);
  const stateWord = new Function(`${/^const stateWord = .*$/m.exec(page)[0]}\nreturn stateWord;`)();
  assert.equal(stateWord({ state: "off" }), "not running");
  assert.equal(stateWord({ state: "idle" }), "idle");
  assert.equal(stateWord(undefined), "not running");
  // its button opens the PC's own window at its Start (the user presses there), never the window of a worker that does not run
  assert.match(page, /const openWorker = \(w\) => w\.state === 'off' \? openHere\('\/#start=' \+ encodeURIComponent\(w\.worker\)/);
  assert.match(page, /pane\.open\.hidden = !w \|\| w\.state === 'off';/);
  assert.match(page, /find\(\(w\) => w\.login === u\.name && w\.state !== 'off'\)/, "a login is 'signed in' only by a worker that runs");
});
