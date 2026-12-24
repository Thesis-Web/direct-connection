// The token watch of the PC (pc/watch.mjs). OWNER WORDS 12-23 20:34: "I love my token watch,, what you have there is a
// light version ... I would like all the features of my token watch there". His token watch (~/token-watch/collect.py on
// his hub) reads the logs Claude Code and Codex write and shows, for the last 5 hours: each session open now (its state
// and why, its context, this turn, the last 5 minutes and 5 hours), the ones finished, all of them together, the shells
// left running, and the limits of the account. BOT WORDS: the PC does the same and sends the numbers and names only: no
// prompt, no title Claude made up from a prompt, no text of a log.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { createWatch, readLimits } from "../pc/watch.mjs";
import { folder } from "./help.mjs";

const NOW = Date.parse("2026-12-23T20:00:00Z");
const at = (s) => new Date(NOW - s * 1000).toISOString();
const lines = (...entries) => entries.map((e) => JSON.stringify(e)).join("\n") + "\n";
const said = (s, text) => ({ type: "user", timestamp: at(s), message: { role: "user", content: text } });
const done = (s, id, tool) => ({ type: "user", timestamp: at(s), message: { role: "user", content: [{ type: "tool_result", tool_use_id: tool }] }, id });
const answer = (s, id, usage, { tool, stop = tool ? "tool_use" : "end_turn" } = {}) => ({
  type: "assistant", timestamp: at(s),
  message: { id, model: "claude-opus-5-5", stop_reason: stop, usage, content: tool ? [{ type: "tool_use", id: "tu-" + id, name: tool, input: { command: "SECRET-INPUT" } }] : [{ type: "text", text: "SECRET-ANSWER" }] },
});
const use = (read, made, fresh, out) => ({ cache_read_input_tokens: read, cache_creation_input_tokens: made, input_tokens: fresh, output_tokens: out });

function machine() {
  const home = folder();
  const projects = join(home, ".claude", "projects", "-home-u-work");
  mkdirSync(projects, { recursive: true });
  const codex = join(home, ".codex", "sessions", "2026", "12", "23");
  mkdirSync(codex, { recursive: true });
  return { home, projects, codex };
}
const none = { live: new Map(), cwds: new Map(), shells: [], codex: new Set() };

test("each session: its calls, re-read, newly cached, fresh input and written out, in the last 5 minutes, hour and 5 hours", () => {
  const { home, projects } = machine();
  const sid = "aaaaaaaa-1111-2222-3333-444444444444";
  writeFileSync(join(projects, sid + ".jsonl"), lines(
    { type: "ai-title", aiTitle: "SECRET-TITLE made from a prompt" },
    said(19000, "older than 5 hours"), answer(18990, "m0", use(9, 9, 9, 9)),
    said(4010, "SECRET-PROMPT"), answer(4000, "m1", use(1000, 200, 10, 50), { tool: "Bash" }), done(3990, "u1", "tu-m1"),
    answer(400, "m2", use(1200, 0, 5, 30)), said(100, "again"), answer(90, "m3", use(1300, 100, 1, 20)),
  ));
  const watch = createWatch({ home });
  watch.scan(NOW);
  watch.read();
  const got = watch.snap(NOW, { ...none, live: new Map([[sid, 4242]]) });
  const [row] = got.rows;
  assert.equal(row.id, "aaaaaaaa");
  assert.equal(row.name, "Session aaaaaaaa");
  assert.equal(row.cli, "claude");
  assert.equal(row.model, "opus-5-5");
  assert.equal(row.state, "idle");
  assert.equal(row.why, "finished");
  assert.equal(row.ctx, 1401);
  assert.deepEqual(row.m5, [1, 1300, 100, 1, 20]);
  assert.deepEqual(row.h1, [2, 2500, 100, 6, 50]);
  assert.deepEqual(row.h5, [3, 3500, 300, 16, 100]);
  assert.deepEqual(row.tt, [1, 1300, 100, 1, 20]);
  assert.deepEqual(got.total.h5, [3, 3500, 300, 16, 100]);
  assert.ok(!JSON.stringify(got).match(/SECRET/), "no prompt, title, answer or input of a log");
});

test("a name the user gave (a seat, --name or /rename) names it; a sub-agent is named by its parent", () => {
  const { home, projects } = machine();
  const sid = "bbbbbbbb-1111-2222-3333-444444444444", seat = "cccccccc-1111-2222-3333-444444444444";
  writeFileSync(join(projects, sid + ".jsonl"), lines({ type: "custom-title", customTitle: "my builder" }, said(50, "go"), answer(40, "n1", use(10, 1, 1, 1))));
  writeFileSync(join(projects, seat + ".jsonl"), lines(said(50, "go"), answer(40, "n2", use(10, 1, 1, 1))));
  mkdirSync(join(projects, sid, "subagents"), { recursive: true });
  writeFileSync(join(projects, sid, "subagents", "agent-1.jsonl"), lines(said(30, "look"), answer(20, "n3", use(10, 1, 1, 1), { tool: "Grep" })));
  const watch = createWatch({ home, named: (id) => (id === seat ? "judge" : "") });
  watch.scan(NOW);
  watch.read();
  const rows = watch.snap(NOW, { ...none, live: new Map([[sid, 1], [seat, 2]]) }).rows;
  const by = (name) => rows.find((r) => r.name === name);
  assert.ok(by("my builder"));
  assert.ok(by("judge"));
  assert.equal(by("Sub-agent of bbbbbbbb")?.kind, "sub-agent");
  assert.equal(by("Sub-agent of bbbbbbbb").state, "working");
  assert.equal(by("Sub-agent of bbbbbbbb").why, "running Grep");
});

test("its state, as his token watch says it: working, slow, stalled, needs you, idle, ended", () => {
  const { home, projects } = machine();
  const ids = ["d1", "d2", "d3", "d4", "d5", "d6"].map((p) => p.padEnd(8, "0") + "-1111-2222-3333-444444444444");
  writeFileSync(join(projects, ids[0] + ".jsonl"), lines(said(30, "go"), answer(20, "s1", use(1, 1, 1, 1), { tool: "Bash" })));
  writeFileSync(join(projects, ids[1] + ".jsonl"), lines(said(400, "go"), answer(300, "s2", use(1, 1, 1, 1), { tool: "Bash" })));
  writeFileSync(join(projects, ids[2] + ".jsonl"), lines(said(900, "go"), answer(700, "s3", use(1, 1, 1, 1), { tool: "WebFetch" })));
  writeFileSync(join(projects, ids[3] + ".jsonl"), lines(said(900, "go"), answer(800, "s4", use(1, 1, 1, 1), { tool: "AskUserQuestion" })));
  writeFileSync(join(projects, ids[4] + ".jsonl"), lines(said(900, "go"), answer(800, "s5", use(1, 1, 1, 1))));
  writeFileSync(join(projects, ids[5] + ".jsonl"), lines(said(900, "go"), answer(800, "s6", use(1, 1, 1, 1), { tool: "Bash" })));
  const watch = createWatch({ home });
  watch.scan(NOW);
  watch.read();
  const rows = watch.snap(NOW, { ...none, live: new Map(ids.slice(0, 5).map((id, i) => [id, i + 1])) }).rows;
  const of = (i) => rows.find((r) => r.id === ids[i].slice(0, 8));
  assert.deepEqual([of(0).state, of(0).why], ["working", "running Bash"]);
  assert.deepEqual([of(1).state, of(1).why], ["slow", "Bash still running"]);
  assert.deepEqual([of(2).state, of(2).why], ["stalled", "WebFetch has not come back"]);
  assert.deepEqual([of(3).state, of(3).why], ["you", "waiting for your answer"]);
  assert.deepEqual([of(4).state, of(4).why], ["idle", "finished"]);
  assert.deepEqual([of(5).state, of(5).why], ["done", "ended in the middle of its turn"]);
  assert.equal(of(0).turn, 30);
  assert.equal(of(2).quiet, 700);
});

test("Codex: listed with its own figures, and not in the sums (it is not on the Claude limits)", () => {
  const { home, codex } = machine();
  const ev = (s, type, payload) => ({ timestamp: at(s), type, payload });
  writeFileSync(join(codex, "rollout-2026-12-23T19-00-00-0199aaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jsonl"), lines(
    ev(100, "session_meta", { cwd: "/home/u/work" }), ev(99, "turn_context", { model: "gpt-5.5" }), ev(98, "event_msg", { type: "task_started" }),
    ev(90, "event_msg", { type: "token_count", info: { total_token_usage: { total_tokens: 1050 }, last_token_usage: { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 50 } } }),
    ev(90, "event_msg", { type: "token_count", info: { total_token_usage: { total_tokens: 1050 }, last_token_usage: { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 50 } } }),
  ));
  const watch = createWatch({ home });
  watch.scan(NOW);
  watch.read();
  const got = watch.snap(NOW, { ...none, codex: new Set(["/home/u/work"]) });
  const [row] = got.rows;
  assert.equal(row.cli, "codex");
  assert.equal(row.name, "Codex in work");
  assert.equal(row.state, "working");
  assert.deepEqual(row.h5, [1, 400, 0, 600, 50]);
  assert.deepEqual(got.total.h5, [0, 0, 0, 0, 0]);
});

test("a shell a session left running: over 2 minutes, or its session idle or waiting for you", () => {
  const { home, projects } = machine();
  const sid = "eeeeeeee-1111-2222-3333-444444444444";
  writeFileSync(join(projects, sid + ".jsonl"), lines(said(30, "go"), answer(20, "h1", use(1, 1, 1, 1), { tool: "Bash" })));
  const watch = createWatch({ home });
  watch.scan(NOW);
  watch.read();
  const got = watch.snap(NOW, { ...none, live: new Map([[sid, 77]]), shells: [{ pid: 901, parent: 77, age: 30 }, { pid: 902, parent: 77, age: 130 }, { pid: 903, parent: 5, age: 3 }] });
  assert.deepEqual(got.shells, [{ pid: 901, age: 30, owner: "Session eeeeeeee", left: false }, { pid: 902, age: 130, owner: "Session eeeeeeee", left: true }]);
});

test("the limits of the account, read from Anthropic with the login on this PC: used, the rise in the last 5 minutes, the reset", () => {
  const state = { rows: [], at: 0, note: "", hist: [] };
  const reset = "2026-12-23T22:00:00Z";
  readLimits(state, { five_hour: { utilization: 40, resets_at: reset }, seven_day: { utilization: 12.5, resets_at: "2026-12-28T00:00:00Z" } }, NOW / 1000 - 300);
  readLimits(state, { five_hour: { utilization: 46, resets_at: reset }, seven_day: { utilization: 13, resets_at: "2026-12-28T00:00:00Z" } }, NOW / 1000);
  assert.deepEqual(state.rows.map((r) => [r.label, r.pct, r.rise, r.reset]), [["5-hour window", 46, 6, Date.parse(reset) / 1000], ["Week, all models", 13, 0.5, Date.parse("2026-12-28T00:00:00Z") / 1000]]);
  assert.equal(state.note, "");
  readLimits(state, {}, NOW / 1000 + 10);
  assert.equal(state.note, "Anthropic sent no limits");
});
