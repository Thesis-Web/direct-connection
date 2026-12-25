// The ledger of the PC (pc/ledger.mjs): slice e1 of the one-click docs (~/keel-panel/JOB-HELM.md, "(e) One-click docs:
// the design"). OWNER WORDS 12-23 20:18 (his answer to Q1): "run ledger, token ledger, verdicts, provenance, drift, contra,
// access, questions, rework, gate/ci results, errors, cost per passed line, Audit pack ... Key every log on run ID and spec
// line ID ... I don't want the transcripts". BOT WORDS: every 5 minutes the PC keeps, for each session that moved, one
// row: when, who, its CLI, the spec line its worker was on, its calls, re-read, newly cached, fresh input and output in
// those 5 minutes, its state and why. Numbers and names only, a file a day in the PC's own folder, for the PC alone.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { keepLedger, ledgerRows, readLedger } from "../pc/ledger.mjs";
import { folder } from "./help.mjs";

const snap = { now: 1_800_000_000, rows: [
  { id: "aa", kind: "session", name: "builder", cli: "claude", model: "opus-5-5", state: "working", why: "running Bash", quiet: 2, turn: 40, ctx: 9e4, m5: [3, 900, 50, 20, 400], h5: [9, 9, 9, 9, 9] },
  { id: "bb", kind: "session", name: "judge", cli: "claude", model: "opus-5-5", state: "idle", why: "", quiet: 900, turn: 0, ctx: 5e4, m5: [0, 0, 0, 0, 0], h5: [4, 4, 4, 4, 4] },
  { id: "cc", kind: "session", name: "Codex in work", cli: "codex", model: "gpt", state: "done", why: "ended", quiet: 30, turn: 0, ctx: 1e3, m5: [1, 10, 0, 5, 7], h5: [1, 10, 0, 5, 7] },
] };

test("one row for each session that moved in the 5 minutes, with the spec line its worker was on; none for a still one", () => {
  // Mended 12-25: a row names the stack its worker was signed in to ("" when none), so the docs of a stack show its own.
  const rows = ledgerRows(snap, [{ worker: "builder", id: "E5.8" }, { worker: "judge", id: "E5.7" }]);
  assert.deepEqual(rows, [
    { at: "2027-01-15T08:00:00.000Z", worker: "builder", cli: "claude", line: "E5.8", stack: "", calls: 3, reread: 900, cached: 50, fresh: 20, out: 400, state: "working", why: "running Bash" },
    { at: "2027-01-15T08:00:00.000Z", worker: "Codex in work", cli: "codex", line: null, stack: "", calls: 1, reread: 10, cached: 0, fresh: 5, out: 7, state: "done", why: "ended" },
  ]);
});

test("a stop, or a question for the user, is kept even when no call was made in the 5 minutes", () => {
  const still = { now: snap.now, rows: [{ ...snap.rows[1], name: "audit", state: "you", why: "waiting for your answer" }, { ...snap.rows[1], name: "orch", state: "stalled", why: "no word from the model" }] };
  assert.deepEqual(ledgerRows(still, []).map((r) => [r.worker, r.state]), [["audit", "you"], ["orch", "stalled"]]);
});

test("kept as a file a day in the PC's folder, for the PC alone, and read back in order; no text of a session is in it", () => {
  const home = folder();
  keepLedger(home, ledgerRows(snap, [{ worker: "builder", id: "E5.8" }]));
  keepLedger(home, ledgerRows({ ...snap, now: snap.now + 300 }, []));
  const file = join(home, "ledger", "2027-01-15.jsonl");
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(readFileSync(file, "utf8").trim().split("\n").length, 4);
  const back = readLedger(home, "2027-01-15T00:00:00Z", "2027-01-16T00:00:00Z");
  assert.deepEqual(back.map((r) => [r.at, r.worker]), [["2027-01-15T08:00:00.000Z", "builder"], ["2027-01-15T08:00:00.000Z", "Codex in work"], ["2027-01-15T08:05:00.000Z", "builder"], ["2027-01-15T08:05:00.000Z", "Codex in work"]]);
  assert.deepEqual(readLedger(home, "2027-01-15T08:01:00Z", "2027-01-16T00:00:00Z").length, 2);
  assert.doesNotMatch(readFileSync(file, "utf8"), /opus|model|ctx|turn/);
});

test("the PC keeps a row a session each 5 minutes from its token watch", () => {
  const pc = readFileSync(join(import.meta.dirname, "..", "pc", "direct-connection.mjs"), "utf8");
  assert.match(pc, /import \{ keepLedger, ledgerRows \} from "\.\/ledger\.mjs";/);
  assert.match(pc, /keepLedger\(home, ledgerRows\(snap, of\("worker:"\)\)\)/);
  assert.match(pc, /Math\.floor\(now \/ 300_000\)/);
});
