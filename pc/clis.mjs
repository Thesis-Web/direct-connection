// The CLIs of the workers: any user's LLM, IDE or CLI (owner, 12-23: "The apps from day one were supposed to be for any
// users llm to connect to"). A worker is known by the CLI its process runs; its tokens are read from the log that CLI
// writes itself, here on the PC. A CLI that writes no such log is still a worker: its light comes from its screen, and
// its tokens are "not logged", never 0.
//
// Each CLI: run, the names its command goes by; logs, where it writes them (under the home); read, how they are read;
// whole, whether a file is read whole (rewritten each time) or a line at a time (appended to); clear, the words that
// start it afresh in its window; start, the command that opens it (else its first name; "{model}" is the seat's model). The config of a PC adds its own CLIs or changes one: "clis": { "name": { ... } }.
// DeepSeek and Kimi also run inside other CLIs (Claude Code, opencode, aider) by their APIs: those count them.
import { basename } from "node:path";

export const CLIS = {
  claude: { name: "Claude Code", run: ["claude"], logs: ".claude/projects", read: "claude", clear: "/clear" },
  codex: { name: "Codex", run: ["codex"], logs: ".codex/sessions", read: "codex", clear: "/new" },
  gemini: { name: "Gemini CLI", run: ["gemini"], logs: ".gemini/tmp", read: "gemini", whole: true, clear: "/clear" },
  qwen: { name: "Qwen Code", run: ["qwen"], logs: ".qwen/tmp", read: "gemini", whole: true, clear: "/clear" },
  opencode: { name: "opencode", run: ["opencode"], logs: ".local/share/opencode/storage/message", read: "opencode", whole: true, clear: "/new" },
  cursor: { name: "Cursor", run: ["cursor-agent"], read: null, clear: "/clear" },
  grok: { name: "Grok", run: ["grok"], read: null, clear: "/clear" },
  kimi: { name: "Kimi", run: ["kimi"], read: null, clear: "/clear" },
  ollama: { name: "Ollama", run: ["ollama"], read: null, clear: "/clear", start: ["ollama", "run", "{model}"] },
  aider: { name: "aider", run: ["aider"], read: null, clear: "/clear" },
};

export function clisOf(config) {
  const all = Object.fromEntries(Object.entries(CLIS).map(([name, cli]) => [name, { ...cli }]));
  for (const [name, own] of Object.entries(config?.clis ?? {})) all[name] = { read: null, run: [name], ...(all[name] ?? {}), ...own };
  return all;
}

// The CLI a process runs, by its name or its command; a script run by node, python, bun or deno by the script's name.
const RUNNERS = /^(node|nodejs|bun|deno|python[\d.]*|MainThread)$/;
export function cliOfProcess(comm, argv, clis) {
  const bare = (path) => basename(String(path ?? "")).replace(/\.(m?js|cjs|py|exe)$/, "");
  const names = [comm, bare(argv[0])];
  if (RUNNERS.test(comm) || RUNNERS.test(bare(argv[0]))) names.push(bare(argv.slice(1).find((arg) => !arg.startsWith("-"))));
  for (const [name, cli] of Object.entries(clis)) if (names.some((one) => one && cli.run?.includes(one))) return name;
  return null;
}

const json = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
const n = (value) => (Number.isFinite(value) ? value : 0);
const timeOf = (text) => (typeof text === "string" ? Date.parse(text) : NaN);

// A worker stopped (OWNER WORDS, his list 12-23: "lost internet or api to the agents or limit blocks"): why in a word,
// "limit", "lost the line" (no internet, or no answer from the API) or "error"; when; and when a limit resets (ms) or
// null. The text of the error stays on the PC.
const stop = (why, at, resets = null) => ({ why, at, resets: resets || null });
// Claude Code: the error entry it writes in the log of the session when it gives up (the shapes read on this hub, 12-23).
// A subagent's is not the worker's.
export function stoppedOf(entry) {
  if (!entry?.isApiErrorMessage || entry.isSidechain) return null;
  const at = timeOf(entry.timestamp);
  if (entry.error === "rate_limit" || entry.apiError === "usage_limit_reached") {
    return stop("limit", at, n(entry.apiErrorParams?.rate_limit_info?.resetsAt ?? entry.quotaLimits?.resetsAt) * 1000);
  }
  if (entry.apiError === "connection_failed" || entry.error === "server_error") return stop("lost the line", at);
  return stop("error", at);
}
// Codex: a limit reached, in the rate limits its token count carries: the window used up that resets last.
function limitOf(limits) {
  if (!limits || typeof limits !== "object") return null;
  const windows = [limits.primary, limits.secondary].filter((one) => one && typeof one === "object");
  let full = windows.filter((one) => n(one.used_percent) >= 100);
  if (full.length === 0 && !limits.rate_limit_reached_type) return null;
  if (full.length === 0) full = windows.toSorted((a, b) => n(b.used_percent) - n(a.used_percent)).slice(0, 1);
  return { resets: Math.max(0, ...full.map((one) => n(one.resets_at))) * 1000 };
}
const CODEX_LIMIT = /usage_limit|usage limit|rate.?limit|quota/i;
const CODEX_LINE = /connection|disconnected|stream|network|timed? ?out|error sending request|server_error|too_many_failed|overloaded/i;

// One line of a log read a line at a time: what it tells. { cwd }, { model }, { busy }, { stopped }, and the tokens of
// one turn { key, at, fresh, reread, out }: fresh = input not read again from a cache, reread = read again, out =
// written. The key names the turn, so that a turn logged twice is counted once.
// Codex's error event and its rate limits are read as codex-rs writes them; no log on this hub holds one yet (12-23).
export function readLine(kind, line) {
  if (kind !== "codex") return [];
  const entry = json(line);
  const p = entry?.payload;
  if (!p || typeof p !== "object") return [];
  if (entry.type === "session_meta") return typeof p.cwd === "string" ? [{ cwd: p.cwd }] : [];
  if (entry.type === "turn_context") return typeof p.model === "string" ? [{ model: p.model }] : [];
  if (p.type === "task_started") return [{ busy: true }];
  if (p.type === "task_complete" || p.type === "turn_aborted") return [{ busy: false }];
  if (p.type === "error") {
    const what = p.codex_error_info != null ? JSON.stringify(p.codex_error_info) : String(p.message ?? "");
    return [{ stopped: stop(CODEX_LIMIT.test(what) ? "limit" : CODEX_LINE.test(what) ? "lost the line" : "error", timeOf(entry.timestamp)) }];
  }
  if (p.type === "token_count") {
    const facts = [];
    if (p.info?.last_token_usage) {
      const last = p.info.last_token_usage, cached = n(last.cached_input_tokens);
      facts.push({ key: String(p.info.total_token_usage?.total_tokens ?? entry.timestamp), at: timeOf(entry.timestamp), fresh: Math.max(0, n(last.input_tokens) - cached), reread: cached, out: n(last.output_tokens) });
    }
    const limit = limitOf(p.rate_limits);
    if (limit) facts.push({ stopped: stop("limit", timeOf(entry.timestamp), limit.resets) });
    return facts;
  }
  return [];
}

// A log read whole. Gemini CLI and Qwen Code: a chat file of the session, its answers each with its tokens, and the
// hash of the project folder it was run in. opencode: one file a message.
export function readWhole(kind, text) {
  kind = CLIS[kind]?.read ?? kind; // a CLI is read as the CLI it is made from (Qwen Code: as Gemini CLI)
  const all = json(text);
  if (!all || typeof all !== "object") return [];
  if (kind === "gemini") {
    const said = [];
    if (typeof all.projectHash === "string") said.push({ project: all.projectHash });
    const answers = (Array.isArray(all.messages) ? all.messages : []).filter((m) => m?.type === "gemini" && m.tokens);
    const model = answers.findLast((m) => typeof m.model === "string")?.model;
    if (model) said.push({ model });
    for (const m of answers) {
      const t = m.tokens, cached = n(t.cached);
      said.push({ key: String(m.id), at: timeOf(m.timestamp), fresh: Math.max(0, n(t.input) - cached), reread: cached, out: n(t.output) + n(t.thoughts) });
    }
    return said;
  }
  if (kind === "opencode") {
    if (all.role !== "assistant" || !all.tokens) return [];
    const t = all.tokens, said = [];
    if (typeof all.path?.cwd === "string") said.push({ cwd: all.path.cwd });
    if (typeof all.modelID === "string") said.push({ model: all.modelID });
    said.push({ key: String(all.id), at: n(all.time?.created), fresh: n(t.input) + n(t.cache?.write), reread: n(t.cache?.read), out: n(t.output) + n(t.reasoning) });
    return said;
  }
  return [];
}

// The tokens of a worker (new input and output, as the tick counts them), in all and since the PC's midnight. A CLI that
// logs none has null.
export function sumOf(events, midnight) {
  if (!events) return { all: null, today: null };
  let all = 0, today = 0;
  for (const { at, fresh, out } of events) {
    all += fresh + out;
    if (at >= midnight) today += fresh + out;
  }
  return { all, today };
}
