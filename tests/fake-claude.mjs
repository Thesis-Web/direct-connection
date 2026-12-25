// A stand-in for Claude Code in a terminal, for the tests of the seats: it draws
// a screen as Claude Code draws it (its box for a prompt between two rules, a
// suggestion in dim when the box is empty), keeps the record of its session in
// ~/.claude/sessions, and writes each prompt it takes to ~/said-<name>.txt.
//   node fake-claude.mjs [--name <seat>] [--quiet] [any other argument]
// A prompt "work" makes it busy for a minute ("esc to interrupt" on the screen,
// unless --quiet, as a narrow window cuts it off); "ask" opens a question;
// "/clear" empties what it shows.
// It also writes the log of its session as Claude Code does (~/.claude/projects/<--project, else -fake>/<session>.jsonl): each prompt, and
// an answer; "limit", "limit-past", "offline" and "refused" are answered by the error entries Claude Code writes when it
// stops (their shapes as read in the logs on this hub, 12-23), and "sub-limit" by such an entry of a subagent.
// "sign <login>" is answered by a call of Arch's reader with that login, as the workers on this hub sign in (12-24).
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const name = args.includes("--name") ? args[args.indexOf("--name") + 1] : "fake";
const quiet = args.includes("--quiet");
// --resume <session>: the session of an earlier log, gone on with as Claude Code does (its log is added to).
const session = args.includes("--resume") ? args[args.indexOf("--resume") + 1] : `fake-${process.pid}`;
const said = join(homedir(), `said-${name}.txt`);
const sessions = join(homedir(), ".claude", "sessions");
mkdirSync(sessions, { recursive: true });
writeFileSync(join(homedir(), `args-${name}.json`), JSON.stringify(args));

let shown = ["Welcome to the fake of Claude Code"], box = "", busy = null, asking = false;
const record = () =>
  writeFileSync(join(sessions, `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: session, status: busy ? "busy" : "idle" }));
const project = join(homedir(), ".claude", "projects", args.includes("--project") ? args[args.indexOf("--project") + 1] : "-fake");
mkdirSync(project, { recursive: true });
let n = 0;
const log = (entry) => appendFileSync(join(project, `${session}.jsonl`), JSON.stringify({ isSidechain: false, sessionId: session, timestamp: new Date().toISOString(), ...entry }) + "\n");
const secs = (ms) => Math.floor((Date.now() + ms) / 1000);
const errors = {
  limit: { error: "rate_limit", apiError: "usage_limit_reached", apiErrorStatus: 429, apiErrorParams: { rate_limit_info: { status: "rejected", resetsAt: secs(3_600_000), rateLimitType: "five_hour" } } },
  "limit-past": { error: "rate_limit", apiError: "usage_limit_reached", apiErrorStatus: 429, apiErrorParams: { rate_limit_info: { status: "rejected", resetsAt: secs(-120_000), rateLimitType: "five_hour" } } },
  offline: { error: "server_error", apiError: "connection_failed", apiErrorParams: { connection: "network", connection_code: "EAI_AGAIN" } },
  refused: { error: "invalid_request", apiErrorStatus: 400 },
  "sub-limit": { isSidechain: true, agentId: "a1", error: "rate_limit", apiError: "usage_limit_reached", apiErrorParams: { rate_limit_info: { resetsAt: secs(3_600_000) } } },
};
function answer(text) {
  log({ type: "user", message: { role: "user", content: text } });
  n += 1;
  // "sign <login>": it signs in to Arch as Claude Code does, by a call of Arch's reader in its shell.
  if (text.startsWith("sign ")) {
    log({ type: "assistant", message: { id: `msg-${n}`, model: "claude-fake", role: "assistant", content: [{ type: "tool_use", id: `tool-${n}`, name: "Bash", input: { command: `cd /build; node arch-read.mjs https://arch.test --stack "Mill Two" --user ${text.slice(5)} --pass-file creds/SECRET-PATH.pass info | head -3` } }], usage: { input_tokens: 10, output_tokens: 5 } } });
  } else if (errors[text]) {
    log({ type: "assistant", isApiErrorMessage: true, ...errors[text], message: { id: `msg-${n}`, model: "<synthetic>", role: "assistant", content: [{ type: "text", text: "API Error: SECRET-ERROR-TEXT" }], usage: { input_tokens: 0, output_tokens: 0 } } });
  } else {
    log({ type: "assistant", message: { id: `msg-${n}`, model: "claude-fake", role: "assistant", content: [{ type: "text", text: "Done." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } } });
  }
}
function draw() {
  const rule = "\x1b[37m" + "─".repeat(60) + "\x1b[39m";
  const lines = ["\x1b[1mClaude Code\x1b[22m v0 (fake)", ...shown];
  if (busy && !quiet) lines.push("✻ Working… (esc to interrupt)");
  if (asking) lines.push("Do you want to go on?", "❯ 1. Yes", "  2. No", "Enter to select · Esc to cancel");
  else lines.push(rule, "❯\u00a0" + (box || "\x1b[2mtry: write a test\x1b[0m"), rule, "  ⏵⏵ bypass permissions on · ? for shortcuts");
  process.stdout.write("\x1b[2J\x1b[H" + lines.join("\r\n"));
}
function take(text) {
  appendFileSync(said, text + "\n");
  if (text === "/clear") shown = [];
  else shown.push("❯ " + text);
  if (text !== "/clear") answer(text);
  if (text === "work") {
    busy = setTimeout(() => { busy = null; record(); draw(); }, 60_000);
    record();
  }
  if (text === "ask") asking = true;
}
process.stdin.setRawMode(true);
process.stdin.on("data", (chunk) => {
  const keys = chunk.toString("utf8").replace(/\x1b\[20[01]~/g, "");
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (asking) {
      if (key === "\r" || key === "\x1b" || key === "1" || key === "2") {
        asking = false;
        appendFileSync(said, `(answered ${JSON.stringify(key)})\n`);
      }
      continue;
    }
    if (key === "\r") {
      if (busy || box === "") continue;
      take(box);
      box = "";
    } else if (key === "\x7f") box = box.slice(0, -1);
    else if (key === "\x1b") {
      clearTimeout(busy);
      busy = null;
      record();
    } else if (key >= " ") box += key;
  }
  draw();
});
record();
draw();
setInterval(() => undefined, 1 << 30);
