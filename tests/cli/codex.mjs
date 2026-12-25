// A stand-in for Codex in a terminal, for the tests of the workers of other CLIs: it writes its log as Codex 0.171 does
// (session_meta, turn_context, task_started, token_count; task_complete when "done" is typed) and draws a screen.
// Its file is named codex.mjs so that its process is known as Codex.
import { appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const folder = join(homedir(), ".codex", "sessions", "2026", "12", "23");
mkdirSync(folder, { recursive: true });
const log = join(folder, `rollout-2026-12-23T00-00-00-${process.pid}.jsonl`);
const write = (type, payload) => appendFileSync(log, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`);
write("session_meta", { cwd: process.cwd(), originator: "codex-tui" });
write("turn_context", { model: "gpt-fake" });
write("event_msg", { type: "task_started" });
write("event_msg", { type: "token_count", info: { total_token_usage: { total_tokens: 1050 }, last_token_usage: { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 50 } } });
console.log("SECRET-SCREEN-OF-CODEX\n› ");
// "limit": the token count of a turn stopped by a limit reached (as codex-rs writes it), then the turn done; "go": a new turn.
const limits = { limit_id: "codex", primary: { used_percent: 100, window_minutes: 300, resets_at: Math.floor(Date.now() / 1000) + 3600 }, secondary: { used_percent: 10, window_minutes: 10080, resets_at: Math.floor(Date.now() / 1000) + 86400 }, rate_limit_reached_type: null };
createInterface({ input: process.stdin }).on("line", (line) => {
  if (line.trim() === "done") write("event_msg", { type: "task_complete" });
  if (line.trim() === "limit") {
    write("event_msg", { type: "token_count", info: null, rate_limits: limits });
    write("event_msg", { type: "task_complete" });
  }
  if (line.trim() === "go") write("event_msg", { type: "task_started" });
  // "sign <login>": it signs in to Arch by a call of Arch's reader in its shell, as its log holds a call (12-25).
  if (line.startsWith("sign ")) write("response_item", { type: "function_call", name: "shell", arguments: JSON.stringify({ command: ["bash", "-lc", `node arch-read.mjs https://arch.test --stack "Mill Two" --user ${line.slice(5).trim()} --pass-file /SECRET-PATH/pass info`] }) });
  console.log(`› ${line}`);
});
