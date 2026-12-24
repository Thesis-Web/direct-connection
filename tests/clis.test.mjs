// Any LLM's CLI (pc/clis.mjs). OWNER WORDS 12-23 17:54: "The apps from day one were supposed to be for any users llm to
// connect to ... the token watch already does codex... you just have to add ways for the other cli's olaama, cursor,
// if grok has one, gemini, kimi, deepseek etc..." A worker is known by the CLI its process runs, and its tokens are
// read from the log that CLI writes itself; a CLI that writes none is still a worker, and its tokens are "not logged".
import assert from "node:assert/strict";
import test from "node:test";
import { CLIS, cliOfProcess, clisOf, readLine, readWhole, stoppedOf, sumOf } from "../pc/clis.mjs";

test("the CLIs of the owner's list are known, and the config of a PC adds its own or changes one", () => {
  for (const name of ["claude", "codex", "gemini", "qwen", "opencode", "cursor", "grok", "kimi", "ollama", "aider"]) assert.ok(CLIS[name], name);
  const clis = clisOf({ clis: { mine: { run: ["my-llm"], clear: "/reset" }, codex: { clear: "/fresh" } } });
  assert.deepEqual(clis.mine.run, ["my-llm"]);
  assert.equal(clis.codex.clear, "/fresh");
  assert.deepEqual(clis.codex.run, CLIS.codex.run);
});

test("the CLI of a process is known by its command, also when node, python or bun runs it", () => {
  const clis = clisOf({});
  assert.equal(cliOfProcess("claude", ["claude"], clis), "claude");
  assert.equal(cliOfProcess("codex", ["/home/u/.codex/bin/codex", "--model", "x"], clis), "codex");
  assert.equal(cliOfProcess("node", ["node", "/usr/local/bin/gemini"], clis), "gemini");
  assert.equal(cliOfProcess("MainThread", ["/usr/bin/python3", "/home/u/.local/bin/aider", "--model", "deepseek/deepseek-chat"], clis), "aider");
  assert.equal(cliOfProcess("ollama", ["ollama", "run", "llama3"], clis), "ollama");
  assert.equal(cliOfProcess("cursor-agent", ["cursor-agent"], clis), "cursor");
  assert.equal(cliOfProcess("bash", ["-bash"], clis), null);
});

// Codex, as it writes on this hub (codex 0.171, 2026-11-20): the same count can be logged twice; its running total
// is its name.
test("Codex: the cwd, the model, busy or not, and the tokens of each turn, each once", () => {
  const lines = [
    { timestamp: "2026-12-23T09:40:20.492Z", type: "session_meta", payload: { cwd: "/home/u/build", originator: "codex-tui" } },
    { timestamp: "2026-12-23T09:40:21.000Z", type: "turn_context", payload: { model: "gpt-6-astra" } },
    { timestamp: "2026-12-23T09:40:21.100Z", type: "event_msg", payload: { type: "task_started" } },
    { timestamp: "2026-12-23T09:40:21.532Z", type: "event_msg", payload: { type: "token_count", info: null } },
    { timestamp: "2026-12-23T09:51:59.031Z", type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { total_tokens: 15207 }, last_token_usage: { input_tokens: 15073, cached_input_tokens: 12032, output_tokens: 134 } } } },
    { timestamp: "2026-12-23T09:51:59.040Z", type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { total_tokens: 15207 }, last_token_usage: { input_tokens: 15073, cached_input_tokens: 12032, output_tokens: 134 } } } },
    { timestamp: "2026-12-23T09:52:00.000Z", type: "event_msg", payload: { type: "task_complete" } },
  ].map((one) => readLine("codex", JSON.stringify(one)));
  assert.deepEqual(lines[0], [{ cwd: "/home/u/build" }]);
  assert.deepEqual(lines[1], [{ model: "gpt-6-astra" }]);
  assert.deepEqual(lines[2], [{ busy: true }]);
  assert.deepEqual(lines[3], []);
  assert.deepEqual(lines[4], [{ key: "15207", at: Date.parse("2026-12-23T09:51:59.031Z"), fresh: 3041, reread: 12032, out: 134 }]);
  assert.deepEqual(lines[5][0].key, lines[4][0].key);
  assert.deepEqual(lines[6], [{ busy: false }]);
  assert.deepEqual(readLine("codex", "not json"), []);
});

test("Gemini CLI and Qwen Code: the tokens of each answer in a chat file, and the project it is of", () => {
  const chat = JSON.stringify({ sessionId: "s1", projectHash: "abc123", messages: [
    { id: "m1", timestamp: "2026-12-23T10:00:00.000Z", type: "user", content: "hi" },
    { id: "m2", timestamp: "2026-12-23T10:00:05.000Z", type: "gemini", content: "hello", model: "gemini-3-pro", tokens: { input: 900, output: 40, cached: 600, thoughts: 10, tool: 0, total: 950 } },
  ] });
  for (const kind of ["gemini", "qwen"]) {
    assert.deepEqual(readWhole(kind, chat), [{ project: "abc123" }, { model: "gemini-3-pro" }, { key: "m2", at: Date.parse("2026-12-23T10:00:05.000Z"), fresh: 300, reread: 600, out: 50 }]);
  }
  assert.deepEqual(readWhole("gemini", "{broken"), []);
});

test("opencode: the tokens of an answer, from its message file", () => {
  const message = JSON.stringify({ id: "msg_1", role: "assistant", time: { created: 1798070000000 }, modelID: "deepseek-chat", path: { cwd: "/home/u/build" }, tokens: { input: 200, output: 30, reasoning: 5, cache: { read: 1000, write: 50 } } });
  assert.deepEqual(readWhole("opencode", message), [{ cwd: "/home/u/build" }, { model: "deepseek-chat" }, { key: "msg_1", at: 1798070000000, fresh: 250, reread: 1000, out: 35 }]);
  assert.deepEqual(readWhole("opencode", JSON.stringify({ id: "msg_2", role: "user" })), []);
});

test("a CLI that writes no log of its tokens is known, and has no reader: its tokens are not logged, never 0", () => {
  for (const name of ["cursor", "grok", "kimi", "ollama", "aider"]) assert.equal(CLIS[name].read ?? null, null, name);
  assert.deepEqual(sumOf(null, 0), { all: null, today: null });
});

// A worker stopped by a limit or a lost line (OWNER WORDS, his list 12-23: "lost internet or api to the agents or limit
// blocks - auto restart/ manual restart"). Claude Code: the error entry it writes in its log, in the shapes read on this
// hub (12-23): a limit with the time it resets, a lost line, another error; a subagent's is not the worker's.
test("Claude Code: stopped by a limit, a lost line or an error, by its error entry; why in a word, never its text", () => {
  const at = "2026-12-14T16:18:15.780Z";
  const entry = (more) => ({ type: "assistant", timestamp: at, isSidechain: false, isApiErrorMessage: true, message: { model: "<synthetic>", content: [{ type: "text", text: "SECRET" }] }, ...more });
  assert.deepEqual(stoppedOf(entry({ error: "rate_limit", apiError: "usage_limit_reached", apiErrorParams: { rate_limit_info: { status: "rejected", resetsAt: 1797268200, rateLimitType: "five_hour" } } })), { why: "limit", at: Date.parse(at), resets: 1797268200000 });
  assert.deepEqual(stoppedOf(entry({ error: "rate_limit", quotaLimits: { resetsAt: 1795935600 } })), { why: "limit", at: Date.parse(at), resets: 1795935600000 });
  assert.deepEqual(stoppedOf(entry({ error: "rate_limit" })), { why: "limit", at: Date.parse(at), resets: null });
  assert.deepEqual(stoppedOf(entry({ error: "server_error", apiError: "connection_failed", apiErrorParams: { connection: "network", connection_code: "EAI_AGAIN" } })), { why: "lost the line", at: Date.parse(at), resets: null });
  assert.deepEqual(stoppedOf(entry({ error: "server_error", truncatedAfterOutput: true })), { why: "lost the line", at: Date.parse(at), resets: null });
  assert.deepEqual(stoppedOf(entry({ error: "invalid_request", apiErrorStatus: 400 })), { why: "error", at: Date.parse(at), resets: null });
  assert.equal(stoppedOf(entry({ isSidechain: true, error: "rate_limit" })), null);
  assert.equal(stoppedOf({ type: "assistant", timestamp: at, message: { model: "claude-opus-5-5", content: [] } }), null);
  assert.equal(stoppedOf(null), null);
});

// Codex: from Codex's own source (codex-rs, its error event and the rate limits of its token count); not yet seen in a
// log on this hub, where 869 logs hold no error. A turn the user ended (turn_aborted, "interrupted") is no stop.
test("Codex: stopped by its error event or a limit reached in its token count; why in a word, never its text", () => {
  const at = "2026-12-23T10:00:00.000Z";
  const line = (payload) => readLine("codex", JSON.stringify({ timestamp: at, type: "event_msg", payload }));
  const stop = (why, resets = null) => [{ stopped: { why, at: Date.parse(at), resets } }];
  assert.deepEqual(line({ type: "error", message: "SECRET You've hit your usage limit.", codex_error_info: "usage_limit_exceeded" }), stop("limit"));
  assert.deepEqual(line({ type: "error", message: "SECRET", codex_error_info: { http_connection_failed: { http_status_code: null } } }), stop("lost the line"));
  assert.deepEqual(line({ type: "error", message: "SECRET", codex_error_info: { response_stream_disconnected: { http_status_code: null } } }), stop("lost the line"));
  assert.deepEqual(line({ type: "error", message: "stream disconnected before completion: error sending request" }), stop("lost the line"));
  assert.deepEqual(line({ type: "error", message: "You've hit your usage limit. Try again later." }), stop("limit"));
  assert.deepEqual(line({ type: "error", message: "SECRET", codex_error_info: "bad_request" }), stop("error"));
  const limits = (primary, secondary, reached = null) => ({ limit_id: "codex", primary, secondary, rate_limit_reached_type: reached });
  assert.deepEqual(line({ type: "token_count", info: null, rate_limits: limits({ used_percent: 100, window_minutes: 300, resets_at: 1797980064 }, { used_percent: 40, window_minutes: 10080, resets_at: 1798326971 }) }), stop("limit", 1797980064000));
  assert.deepEqual(line({ type: "token_count", info: null, rate_limits: limits({ used_percent: 50, resets_at: 1797980064 }, { used_percent: 100, resets_at: 1798326971 }, "secondary") }), stop("limit", 1798326971000));
  assert.deepEqual(line({ type: "token_count", info: null, rate_limits: limits({ used_percent: 78, resets_at: 1797980064 }, { used_percent: 0, resets_at: 1798326971 }) }), []);
  assert.deepEqual(line({ type: "turn_aborted", reason: "interrupted" }), [{ busy: false }]);
});

test("the tokens of a worker in all and today, from the PC's midnight", () => {
  const midnight = Date.parse("2026-12-23T06:00:00.000Z");
  const events = [{ at: midnight - 60_000, fresh: 100, reread: 5, out: 10 }, { at: midnight + 60_000, fresh: 20, reread: 7, out: 2 }];
  assert.deepEqual(sumOf(events, midnight), { all: 132, today: 22 });
  assert.deepEqual(sumOf([], midnight), { all: 0, today: 0 });
});
