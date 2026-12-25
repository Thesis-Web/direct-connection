// The Audit pack (pc/pack.mjs): slice e3 of the one-click docs. OWNER WORDS 12-23 20:18: "One button on any run exports
// the spec revision, verdicts, provenance chain, diffs, access log, and cost as a single sealed file. Companies will pay
// for this, because it's what they hand to a client, an auditor, or their own security team ... I don't want the
// transcripts". BOT WORDS: built and sealed on the PC: one JSON file, each part with its SHA-256, the whole signed
// Ed25519 by a seal key the PC makes once; its public key in the file, and how to check it. Saved by the browser here.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { logsOf, parseSheet } from "../pc/docs.mjs";
import { checkPack, packOf, seal, sealKey } from "../pc/pack.mjs";
import { call, folder, freePort, run } from "./help.mjs";

const turn1 = "# Turn 1 check list: E1.7\n\n- [x] orch: builder spun up on the block · 2027-01-15T08:00:00.000Z · orch-2\n";
const turn2 = "# Turn 2 check list: E1.8\n\n- [x] orch: builder spun up on the block · 2027-01-15T09:00:00.000Z · orch-1\n";
const arch = {
  stack: "Keel", rev: 15, link: "https://arch.test/arch/#stack=s1",
  rows: [{ id: "E1.7", text: "THE LINE ITSELF", verdict: { v: "pass", by: "judge-12", level: "Judge", rev: 14, stamp: "2027-01-15 08:50:00", met: 5, of: 5 }, prov: "[P1 · 2027-01-15 07:30:00 UTC · r11 · judge-12 · Judge] WHAT: read before the run · WHY: the chain" }],
  revs: [{ rev: 14, author: "judge-12", action: "Verdict E1.7 · pass 5/5", stamp: "2027-01-15 08:50:00" }, { rev: 15, author: "owner", action: "Save E1.8", stamp: "2027-01-15 09:30:00" }],
};
const ledger = [{ at: "2027-01-15T08:05:00.000Z", worker: "builder-9", cli: "claude", line: "E1.7", calls: 4, reread: 4000, cached: 200, fresh: 40, out: 800, state: "working", why: "running Bash" }];
const docs = logsOf({ sheets: [parseSheet(turn1, 1), parseSheet(turn2, 2)], ledger, arch, commits: [], contra: [], said: null }, "2027-01-15T10:00:00.000Z");
const diffs = [{ commit: "a".repeat(40), at: "2027-01-15T08:15:00.000Z", who: "builder-9", subject: "E1.7: built", diff: "diff --git a/x b/x\n+one\n" }];

test("the seal key is made once on the PC, for the PC alone, and is the same after", () => {
  const home = folder();
  const one = sealKey(home);
  assert.equal(statSync(join(home, "seal-key.json")).mode & 0o777, 0o600);
  assert.match(one.public, /^-----BEGIN PUBLIC KEY-----/);
  assert.equal(sealKey(home).public, one.public);
  assert.match(one.id, /^[0-9a-f]{16}$/);
});

test("a pack holds what the owner named for one run: the spec revision, verdicts, provenance chain, diffs, access and cost", () => {
  const pack = packOf(docs, "T1", diffs, "2027-01-15T10:00:00.000Z");
  assert.deepEqual(Object.keys(pack.parts), ["run", "revision", "verdicts", "provenance", "diffs", "access", "cost"]);
  assert.deepEqual(pack.parts.run, { id: "T1", block: "E1.7", lines: ["E1.7"], from: "2027-01-15T08:00:00.000Z", to: "2027-01-15T09:00:00.000Z" });
  // The revision of the spec the run ended on: the newest version in its time, else the stack's revision as read.
  assert.deepEqual(pack.parts.revision, { stack: "Keel", rev: 14, link: "https://arch.test/arch/#stack=s1" });
  assert.deepEqual(pack.parts.verdicts.map((r) => r.what), ["pass 5/5 · r14"]);
  // The chain: every entry on the run's lines, also one written before the run.
  assert.deepEqual(pack.parts.provenance.map((r) => r.what), ["P1 · r11 · WHAT: read before the run · WHY: the chain"]);
  assert.deepEqual(pack.parts.diffs, diffs);
  assert.match(pack.parts.access.none, /Arch build 57/);
  assert.deepEqual(pack.parts.cost.tokens.map((r) => r.who), ["builder-9"]);
  assert.match(pack.parts.cost.per[0].what, /^1 passed/);
  assert.doesNotMatch(JSON.stringify(pack), /THE LINE ITSELF|transcript/i);
  assert.throws(() => packOf(docs, "T9", [], "2027-01-15T10:00:00.000Z"), /No run T9/);
});

test("sealed: each part has its SHA-256, the whole is signed; a part or the seal changed is found, and which", () => {
  const key = sealKey(folder());
  const sealed = seal(packOf(docs, "T1", diffs, "2027-01-15T10:00:00.000Z"), key);
  assert.equal(sealed.format, "exnulla-audit-pack/1");
  assert.equal(sealed.seal.alg, "Ed25519");
  assert.equal(sealed.seal.public, key.public);
  assert.match(sealed.parts.diffs.sha256, /^[0-9a-f]{64}$/);
  assert.match(sealed.check, /SHA-256/);
  assert.deepEqual(checkPack(sealed), { ok: true, bad: [] });
  const changed = JSON.parse(JSON.stringify(sealed));
  changed.parts.verdicts.data[0].what = "pass 5/5 · r99";
  assert.deepEqual(checkPack(changed), { ok: false, bad: ["verdicts"] });
  const resigned = JSON.parse(JSON.stringify(sealed));
  resigned.parts.diffs.sha256 = "0".repeat(64);
  assert.deepEqual(checkPack(resigned).ok, false);
  const other = JSON.parse(JSON.stringify(sealed));
  other.seal.public = sealKey(folder()).public;
  assert.deepEqual(checkPack(other), { ok: false, bad: ["seal"] });
});

test("the PC makes the pack of a run for its docs window alone, with the diffs of the run's time from the repo", async (t) => {
  const home = folder(), repo = folder(), port = await freePort();
  const git = (...args) => execFileSync("git", ["-C", repo, ...args], { env: { ...process.env, GIT_AUTHOR_DATE: "2027-01-15T08:15:00Z", GIT_COMMITTER_DATE: "2027-01-15T08:15:00Z" } });
  git("init", "-q", "-b", "main");
  git("config", "user.name", "builder-9");
  git("config", "user.email", "b@test");
  mkdirSync(join(repo, "log", "turns"), { recursive: true });
  writeFileSync(join(repo, "log", "turns", "turn-1.md"), turn1);
  writeFileSync(join(repo, "log", "turns", "turn-2.md"), turn2);
  writeFileSync(join(repo, "work.txt"), "THE-WORK-OF-THE-RUN\n");
  git("add", ".");
  git("commit", "-q", "-m", "E1.7: built");
  // Mended 12-25 (the docs are the loaded stack's: tests/stackdocs.test.mjs): the pack is of a run of a STACK, whose
  // checkout is the one Arch names for it; no repository is named in the config.
  writeFileSync(join(home, "config.json"), JSON.stringify({ site: "http://127.0.0.1:9", port }));
  await run(t, "pc/direct-connection.mjs", [], { DIRECT_HOME: home, HOME: home, XDG_RUNTIME_DIR: home }, port);
  const at = `http://localhost:${port}`;
  assert.equal((await call(`${at}/api/docshanded`, { method: "POST", body: { stack: { id: "s1", title: "Try" }, arch: null, code: { repo, root: repo }, workers: [], turns: null, said: null }, headers: { origin: at } })).status, 200);
  assert.equal((await call(`${at}/api/pack`, { method: "POST", body: { stack: "s1", run: "T1" }, headers: { origin: "https://exnulla.com" } })).status, 403);
  assert.equal((await call(`${at}/api/pack`, { method: "POST", body: { stack: "s1", run: "T9" }, headers: { origin: at } })).status, 409);
  const got = await call(`${at}/api/pack`, { method: "POST", body: { stack: "s1", run: "T1" }, headers: { origin: at } });
  assert.equal(got.status, 200);
  assert.deepEqual(checkPack(got.json), { ok: true, bad: [] });
  assert.deepEqual(got.json.parts.diffs.data.map((d) => d.subject), ["E1.7: built"]);
  assert.match(got.json.parts.diffs.data[0].diff, /THE-WORK-OF-THE-RUN/);
  assert.equal(got.json.seal.public, JSON.parse(readFileSync(join(home, "seal-key.json"), "utf8")).public);
});

test("the docs window: one button on a run makes its pack and saves it on this PC", () => {
  const html = readFileSync(join(import.meta.dirname, "..", "pc", "docs.html"), "utf8");
  assert.match(html, /post\('pack', \{ stack: stackId\(\), run/); // mended 12-25: the pack is of a run of the stack of the window
  assert.match(html, /data-key="P"/);
  assert.match(html, /download = 'audit-pack-/);
});
