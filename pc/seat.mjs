#!/usr/bin/env node
// The seats of a build, each a Claude Code in a tmux session of its name: start
// one, read its screen, answer a question on it, clear it and hand it a handler.
// It does what seat-start.sh, seat-screen.sh, seat-answer.sh and seat-clear.sh
// do on the machine of the build, in Node, so that a PC needs no bash for them.
// The PC half uses it from its windows; from a shell:
//
//   node seat.mjs start "<seat>" [--detached]   (its command, model and effort from the config)
//   node seat.mjs clear "<seat>" <handler file>
//   node seat.mjs screen "<seat>" [lines] | screen --all
//   node seat.mjs answer "<seat>" --choose N | --text "words" | --enter | --escape
//
// The exit codes are those of the scripts: 2 refused, 3 busy or no question,
// 4 typed but not seen on its screen.
import { execFile, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export class Refused extends Error {
  constructor(message, code = 2) {
    super(message);
    this.code = code;
  }
}
const tmux = (...args) =>
  new Promise((done, failed) => {
    execFile("tmux", args, { maxBuffer: 1 << 26 }, (error, out) => (error ? failed(error) : done(out)));
  });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const pane = (seat) => `=${seat}:`;
const has = (seat) => tmux("has-session", "-t", `=${seat}`).then(() => true, () => false);
const clock = () => new Date().toISOString().slice(11, 19) + " UTC";

// ---- reading a screen
const OSC = /\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g;
const plain = (line) => line.replace(OSC, "").replace(/\x1b\[[\d;:?]*[A-Za-z]/g, "");
// A line without what is drawn dim: Claude Code puts a suggestion in an empty box in dim.
function solid(line) {
  line = line.replace(OSC, "");
  let out = "", dim = false, last = 0;
  for (const match of line.matchAll(/\x1b\[([\d;:]*)m/g)) {
    if (!dim) out += line.slice(last, match.index);
    last = match.index + match[0].length;
    const codes = (match[1] || "0").split(/[;:]/).map(Number);
    for (let i = 0; i < codes.length; i += 1) {
      if ([38, 48, 58].includes(codes[i])) i += codes[i + 1] === 5 ? 2 : 4;
      else if (codes[i] === 2) dim = true;
      else if (codes[i] === 0 || codes[i] === 22) dim = false;
    }
  }
  if (!dim) out += line.slice(last);
  return out.replace(/\x1b\[[\d;:?]*[A-Za-z]/g, "");
}
// What is typed in the box for a prompt and not yet sent: the lines between the
// last two rules, the first one led by ❯. "" for an empty box, null for none
// (a question takes the place of the box). Rule lines one under the other are
// one rule, cut in two by a window made narrower.
export function boxOf(lines) {
  const rule = (i) => i >= 0 && /^\s*─{8,}/.test(plain(lines[i]));
  let high = lines.length - 1;
  while (high >= 0 && !rule(high)) high -= 1;
  while (rule(high - 1)) high -= 1;
  let low = high - 1;
  while (low >= 0 && !rule(low)) low -= 1;
  if (high < 0 || low < 0 || !/^\s*❯/.test(plain(lines[low + 1]))) return null;
  return lines
    .slice(low + 1, high)
    .map((line, i) => (i === 0 ? solid(line).replace(/^\s*❯/, "") : solid(line)).replace(/\u00a0/g, " ").trim())
    .join("\n")
    .trim();
}
export async function screenOf(seat, colours = false) {
  const out = await tmux("capture-pane", "-p", ...(colours ? ["-e"] : []), "-t", pane(seat));
  return out.replace(/\n+$/, "").split("\n");
}
// Busy by the session's own record (~/.claude/sessions/<pid>.json), since a
// narrow window cuts "esc to interrupt" off the screen. The record is that of
// the process of the window, or of one the window's shell started.
const parentOf = (pid) => {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    return Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
  } catch {
    return 0;
  }
};
async function busyByRecord(seat) {
  const sessions = join(homedir(), ".claude", "sessions");
  let first, names;
  try {
    first = Number((await tmux("list-panes", "-t", pane(seat), "-F", "#{pane_pid}")).split("\n")[0]);
    names = readdirSync(sessions).filter((name) => name.endsWith(".json"));
  } catch {
    return false;
  }
  return names.some((name) => {
    try {
      const one = JSON.parse(readFileSync(join(sessions, name), "utf8"));
      return one.status === "busy" && (one.pid === first || parentOf(one.pid) === first);
    } catch {
      return false;
    }
  });
}
const ASKS = /enter to select|enter to confirm|do you want|❯ 1\. |esc to cancel/i;
const busyOn = async (seat, text) => text.includes("esc to inter") || (await busyByRecord(seat));
// "gone", "ASKING", "busy" or "idle".
export async function stateOf(seat) {
  let lines;
  try {
    lines = await screenOf(seat, true);
  } catch {
    return "gone";
  }
  const text = lines.map(plain).join("\n");
  if (boxOf(lines) === null && ASKS.test(text)) return "ASKING";
  return (await busyOn(seat, text)) ? "busy" : "idle";
}

// ---- the refusals that keep a seat from being typed over
async function reachable(seat) {
  if (typeof seat !== "string" || seat === "" || /[.:\x00-\x1f]/.test(seat)) throw new Refused("a seat is named by its tmux session, with no . or : in the name.");
  if (!(await has(seat))) {
    const all = await tmux("list-sessions", "-F", "#S").catch(() => "");
    throw new Refused(`no tmux session named ${seat} (sessions here: ${all.trim().split("\n").filter(Boolean).join(", ") || "none"})`);
  }
  if (process.env.TMUX && (await tmux("display-message", "-p", "#S").catch(() => "")).trim() === seat) {
    throw new Refused("that is the terminal this runs in; a seat is cleared by its twin.");
  }
}
function handlerAt(file, from) {
  if (typeof file !== "string" || file.trim() === "") throw new Refused("no handler file given.");
  if (/[\x00-\x1f\x7f]/.test(file)) throw new Refused("the handler file must be one line of plain text.");
  const full = resolve(from, file.trim().replace(/^~(?=$|\/)/, homedir()));
  if (!existsSync(full) || !statSync(full).isFile()) throw new Refused(`no handler file ${file.trim()}`);
  return realpathSync(full);
}
// Waits until the screen shows what is looked for; false when the time is out.
async function until(seat, check, ms) {
  for (const end = Date.now() + ms; ; await wait(100)) {
    const lines = await screenOf(seat, true).catch(() => []);
    if (check(boxOf(lines), lines)) return true;
    if (Date.now() > end) return false;
  }
}

// ---- the four
// Clears a seat (/clear: the same process, an empty context) and hands it one
// line that points at the handler file. A relative file is taken from `from`.
export async function clear(seat, file, from = process.cwd()) {
  const handler = handlerAt(file, from);
  await reachable(seat);
  const lines = await screenOf(seat, true);
  const text = lines.map(plain).join("\n"), box = boxOf(lines);
  if (box === null && !/bypass permissions|\? for shortcuts|Claude Code/.test(text)) throw new Refused(`${seat} does not look like a Claude terminal.`);
  if (await busyOn(seat, text)) throw new Refused(`${seat} is in the middle of a turn. Try again when it is idle.`, 3);
  if (box === null) {
    throw ASKS.test(text) ? new Refused(`${seat} has a question open. Answer it first.`, 3) : new Refused(`${seat} shows no box for a prompt.`);
  }
  if (box !== "") throw new Refused(`${seat} holds words in its box not sent yet: "${box.slice(0, 60)}". Send them or delete them first.`, 3);
  const send = (...keys) => tmux("send-keys", "-t", pane(seat), ...keys);
  const line = `Read the file ${handler} whole and do what it says.`;
  const bare = (words) => (words ?? "").replace(/\s/g, "");
  // Each wait is a pace, as the sleeps of the script were; what is seen at the end decides.
  await send("-l", "/clear");
  await until(seat, (got) => got === "/clear", 3000);
  await wait(500);
  await send("Enter");
  await wait(1000);
  await until(seat, (got) => got === "", 8000);
  await wait(300);
  await send("-l", line);
  await until(seat, (got) => bare(got) === bare(line), 3000);
  await wait(300);
  await send("Enter");
  const seen = await until(seat, (got, all) => got === "" && all.map((one) => plain(one).trim()).join("").includes(basename(handler)), 8000);
  if (!seen) throw new Refused(`typed into ${seat}, but its screen does not show the handler line`, 4);
  return { said: `${seat} cleared at ${clock()} and pointed at ${handler}` };
}
// Clears a seat of another CLI than Claude Code with its own words to start afresh (Codex: /new), then hands it the same
// one line. Its box is not read as Claude's is: it is refused while it is in a turn, as its log or its screen says.
export async function clearOther(seat, file, { from = process.cwd(), words = "/clear", busy = false } = {}) {
  const handler = handlerAt(file, from);
  await reachable(seat);
  if (busy) throw new Refused(`${seat} is in the middle of a turn. Try again when it is idle.`, 3);
  const send = (...keys) => tmux("send-keys", "-t", pane(seat), ...keys);
  const line = `Read the file ${handler} whole and do what it says.`;
  await send("-l", words);
  await wait(300);
  await send("Enter");
  await wait(1500);
  await send("-l", line);
  await wait(300);
  await send("Enter");
  const seen = await until(seat, (_box, all) => all.map((one) => plain(one).trim()).join("").includes(basename(handler)), 8000);
  if (!seen) throw new Refused(`typed into ${seat}, but its screen does not show the handler line`, 4);
  return { said: `${seat} cleared at ${clock()} and pointed at ${handler}` };
}
// Restarts a worker stopped by a limit or a lost line: types "continue" (BOT WORDS: the word that sends Claude Code and
// Codex on). Refused, as clear is, while it is in a turn, has a question open or holds words not sent (Claude Code).
export async function restart(seat, { claude = true, busy = false } = {}) {
  await reachable(seat);
  const send = (...keys) => tmux("send-keys", "-t", pane(seat), ...keys);
  if (claude) {
    const lines = await screenOf(seat, true);
    const text = lines.map(plain).join("\n"), box = boxOf(lines);
    if (await busyOn(seat, text)) throw new Refused(`${seat} is in the middle of a turn.`, 3);
    if (box === null) throw ASKS.test(text) ? new Refused(`${seat} has a question open. Answer it first.`, 3) : new Refused(`${seat} shows no box for a prompt.`);
    if (box !== "") throw new Refused(`${seat} holds words in its box not sent yet: "${box.slice(0, 60)}". Send them or delete them first.`, 3);
    await send("-l", "continue");
    await until(seat, (got) => got === "continue", 3000);
  } else {
    if (busy) throw new Refused(`${seat} is in the middle of a turn.`, 3);
    await send("-l", "continue");
  }
  await wait(300);
  await send("Enter");
  return { said: `${seat} told to continue at ${clock()}` };
}
// Stops a worker (BOT WORDS): Esc ends its turn, then its CLI's process is ended, SIGTERM, and SIGKILL when it has not
// ended in five seconds. Only a process of the seat's own window is ended. The window ends with it when the CLI was its
// command; a shell that started it stays.
export async function stop(seat, pid) {
  await reachable(seat);
  const top = Number((await tmux("list-panes", "-t", pane(seat), "-F", "#{pane_pid}")).split("\n")[0]);
  let up = pid;
  for (let i = 0; i < 50 && up > 1 && up !== top; i += 1) up = parentOf(up);
  if (!pid || up !== top) throw new Refused(`${seat} is not running in its window.`, 3);
  await tmux("send-keys", "-t", pane(seat), "Escape").catch(() => undefined);
  await wait(300);
  const alive = () => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  for (const signal of ["SIGTERM", "SIGKILL"]) {
    try {
      process.kill(pid, signal);
    } catch {}
    for (let i = 0; i < 50 && alive(); i += 1) await wait(100);
    if (!alive()) break;
  }
  return { said: `${seat} stopped at ${clock()}` };
}
// Opens a seat's Claude, or the command of its CLI, in a tmux session of its name; one that is there is left be.
export async function start(seat, { command = ["claude", "--name", "{seat}"], model, effort, cwd = homedir(), claude = true } = {}) {
  if (typeof seat !== "string" || seat === "" || /[.:\x00-\x1f]/.test(seat)) throw new Refused("a seat is named by its tmux session, with no . or : in the name.");
  if (await has(seat)) return { started: false };
  const argv = command.map((part) => String(part).replaceAll("{seat}", seat).replaceAll("{model}", model ?? ""));
  if (claude && model && !argv.includes("--model")) argv.push("--model", model);
  if (claude && effort && !argv.includes("--effort")) argv.push("--effort", effort);
  await tmux("new-session", "-d", "-s", seat, "-x", "200", "-y", "50", "-c", cwd, ...argv);
  for (const option of ["focus-events", "mouse"]) await tmux("set-option", "-t", `=${seat}`, option, "on").catch(() => undefined);
  return { started: true };
}
// Answers a question on a seat's screen; --text also goes to an idle seat.
export async function answer(seat, how, value) {
  await reachable(seat);
  const state = await stateOf(seat);
  const send = (...keys) => tmux("send-keys", "-t", pane(seat), ...keys);
  const asking = () => {
    if (state !== "ASKING") throw new Refused(`${seat} shows no question (it is ${state}).`, 3);
  };
  if (how === "--choose") {
    asking();
    if (!/^[1-9]$/.test(String(value))) throw new Refused("--choose takes a number 1 to 9.");
    await send("-l", String(value));
    await wait(1000);
    if ((await stateOf(seat)) === "ASKING") {
      await send("Enter");
      await wait(1000);
    }
  } else if (how === "--text") {
    if (state !== "ASKING" && state !== "idle") throw new Refused(`${seat} is ${state}.`, 3);
    if (!value) throw new Refused("no words given.");
    await send("-l", String(value));
    await wait(500);
    await send("Enter");
    await wait(1000);
  } else if (how === "--enter" || how === "--escape") {
    asking();
    await send(how === "--enter" ? "Enter" : "Escape");
    await wait(1000);
  } else throw new Refused('use: --choose N | --text "words" | --enter | --escape');
  return { said: `ANSWERED ${seat} (${how} ${String(value ?? "").slice(0, 40)}) at ${clock()}` };
}

// ---- from a shell
async function shell([verb, seat, ...rest]) {
  const last = async (n) => (await screenOf(seat)).filter((line) => line.trim() !== "").slice(-n).join("\n");
  if (verb === "start" && seat) {
    // As it last ran here, kept by the PC half in its folder (workers.json); else Claude Code under the seat's name.
    let own = {};
    try {
      own = JSON.parse(readFileSync(join(process.env.DIRECT_HOME || join(homedir(), ".config", "direct-connection"), "workers.json"), "utf8"))[seat] ?? {};
    } catch {}
    const cwd = own.folder && existsSync(own.folder) ? own.folder : homedir();
    const { started } = await start(seat, own.run?.length ? { command: own.run, cwd, claude: false } : { cwd });
    console.log(started ? `STARTED: ${seat}` : `THERE: ${seat} was running already`);
    if (!rest.includes("--detached") && process.stdout.isTTY) spawnSync("tmux", ["attach", "-t", `=${seat}`], { stdio: "inherit" });
  } else if (verb === "clear" && seat && rest[0]) {
    console.log(`DONE: ${(await clear(seat, rest[0])).said}`);
  } else if (verb === "screen" && seat === "--all") {
    for (const name of (await tmux("list-sessions", "-F", "#S").catch(() => "")).split("\n").filter(Boolean)) {
      console.log(`${(await stateOf(name)).padEnd(8)} ${name}`);
    }
  } else if (verb === "screen" && seat) {
    await reachable(seat);
    console.log(`== ${seat}: ${await stateOf(seat)} ==\n${await last(Number(rest[0]) || 30)}`);
  } else if (verb === "answer" && seat && rest[0]) {
    console.log(`${(await answer(seat, rest[0], rest[1])).said}. Its screen now:\n${await last(12)}`);
  } else {
    console.log('use: seat.mjs start "<seat>" [--detached] | clear "<seat>" <handler file> | screen "<seat>" [lines] | screen --all | answer "<seat>" --choose N|--text "words"|--enter|--escape');
    process.exitCode = 2;
  }
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  shell(process.argv.slice(2)).catch((error) => {
    console.log(`${error.code === 4 ? "CHECK" : "REFUSED"}: ${error.message}`);
    process.exitCode = error instanceof Refused ? error.code : 1;
  });
}
