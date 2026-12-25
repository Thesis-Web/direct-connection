#!/usr/bin/env node
// Direct Connection, the half on the user's own machine. It watches the build
// here (tmux windows, the logs of Claude Code, headless workers, the logs of
// the build, the git), and serves it here, on localhost: the screens of the
// workers, the prompts typed to them and the texts of the logs never leave
// this machine. To the site it sends one small thing, the tick: which lights
// are on, on which line of the spec, and counts. The site tells it one thing,
// in the answer to a tick: the version to renew to, when a page was loaded. So
// nobody on the web can type to a worker.
//
//   node direct-connection.mjs [config file]
//
// It dials out and opens no port but one on localhost. Two things are looked
// at on a clock, since nothing trips for them: the revision of the stack in
// Arch, and a log on a Windows drive seen from WSL.
import { closeSync, createReadStream, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, readlinkSync, renameSync, rmSync, statSync, watch, watchFile, writeFileSync } from "node:fs";
import { homedir, hostname, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { execFile, execFileSync, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { connect as dial } from "node:net";
import { createServer } from "node:http";
import { clear, clearOther, restart, start, stop } from "./seat.mjs";
import { codeOf, unpack, versionOf } from "./version.mjs";
import { createHash } from "node:crypto";
import { cliOfProcess, clisOf, readLine, readWhole, stoppedOf, sumOf } from "./clis.mjs";
import { askLimits, createWatch, readProcs } from "./watch.mjs";
import { keepLedger, ledgerRows } from "./ledger.mjs";
import { readLedger } from "./ledger.mjs";
import { checkoutOf, cleanStack, countsOf, logsOf, readRepo, sessionFolders, besideOf } from "./docs.mjs";
import { packOf, readDiffs, seal, sealKey } from "./pack.mjs";

// --unit prints a systemd user unit that starts this with the PC (see the
// README), with the paths of this node and this file, and the PATH of the shell
// for tmux and claude. It writes nothing.
if (process.argv[2] === "--unit") {
  const quoted = (text) => `"${text.replace(/["\\]/g, "\\$&").replace(/%/g, "%%")}"`;
  console.log(["[Unit]", "Description=Direct Connection: the build on this PC, served on localhost", "After=network-online.target", "",
    "[Service]", `ExecStart=${quoted(process.execPath)} ${quoted(import.meta.filename)}`, `Environment=${quoted(`PATH=${process.env.PATH ?? "/usr/bin:/bin"}`)}`, "Restart=on-failure", "RestartSec=5", "",
    "[Install]", "WantedBy=default.target"].join("\n"));
  process.exit(0);
}
// The keeper: the process the user starts (in a tmux pane, a shell, or by systemd) runs the half as its child, and
// starts it again when it ends to renew. So the half renews itself wherever it runs. A signal to the keeper goes to
// the child, and the child ends when the keeper is gone.
const RENEW = 75;
if (!process.env.DIRECT_CHILD) {
  let child = null;
  const go = () => {
    child = spawn(process.execPath, [...process.execArgv, import.meta.filename, ...process.argv.slice(2)], { stdio: ["inherit", "inherit", "inherit", "ipc"], env: { ...process.env, DIRECT_CHILD: "1" } });
    child.on("exit", (code, signal) => {
      if (code === RENEW) return go();
      if (!signal) process.exit(code ?? 0);
      process.removeAllListeners(signal);
      process.kill(process.pid, signal);
    });
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => child?.kill(signal));
  go();
  await new Promise(() => {}); // the rest of this file is the child's
}
process.on("disconnect", () => process.exit(0));
const home = process.env.DIRECT_HOME || join(homedir(), ".config", "direct-connection");
mkdirSync(home, { recursive: true, mode: 0o700 });
const configFile = process.argv[2] ?? join(home, "config.json");
if (!existsSync(configFile)) {
  console.error(`Write your config first: ${configFile}. config.example.json shows it.`);
  process.exit(2);
}
const config = { seats: [], logs: {}, since: "2000-01-01T00:00:00Z", build: "", ...JSON.parse(readFileSync(configFile, "utf8")) };
const site = config.site.replace(/\/+$/, "");
const port = config.port ?? 8797;
const passOf = (path) => readFileSync(path, "utf8").split("\n")[0].replace(/\r$/, "");
const kept = (name, none) => {
  try {
    return JSON.parse(readFileSync(join(home, name), "utf8"));
  } catch {
    return none;
  }
};
const keep = (name, value) => {
  writeFileSync(join(home, `${name}.next`), JSON.stringify(value), { mode: 0o600 });
  renameSync(join(home, `${name}.next`), join(home, name));
};

// ---- what is known here, handed to the windows open on this machine
const things = new Map();
const open_ = new Set();
const tell = (name, data) => {
  for (const { res } of open_) res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
};
function set(key, value) {
  if (JSON.stringify(things.get(key) ?? null) === JSON.stringify(value)) return;
  if (value === null) things.delete(key);
  else things.set(key, value);
  tell("set", [[key, value]]);
  tickSoon();
}
// ---- the workers
const seats = new Map();
const logs = new Map();
const roleOf = new Map(config.seats.map(({ seat, role }) => [seat, role]));
const nameIs = new Map(config.seats.flatMap(({ seat, names }) => (names ?? []).map((name) => [name, seat])));
const nameOf = (path) => path.split("/").at(-1) ?? path;
const short = (text) => text.length > 110 ? `${text.slice(0, 109)}…` : text;
// What a tool call is, in a few words.
function actOf(name, input) {
    const at = (key) => typeof input[key] === "string" ? input[key] : "";
    if (name === "Bash")
        return short(at("description") || at("command"));
    if (name === "Read")
        return short(`Reading ${nameOf(at("file_path"))}`);
    if (name === "Edit" || name === "Write") {
        return short(`Writing ${nameOf(at("file_path"))}`);
    }
    if (name === "SendMessage")
        return short(`Message to ${at("to")}`);
    return short(`${name} ${at("description") || at("pattern") || at("query")}`);
}
// ---- the login of a worker (owner 12-24: "those workers are cred's into that stack,, they are tied to it"). A worker
// is tied to a stack by the Arch login it signs in with, and its own log says which: the `--user` of a call of Arch's
// reader (`arch-read ... --user <login> --pass-file ...`). The login of its newest call stands (log.login); with no call
// of its own, the login it was handed in a prompt or in a handler it read (log.handed). Only the name is kept, and only
// the name goes in the tick. BOT WORDS: with neither it has no login, and is filed under no stack: never guessed.
// Only a `--user` that stands beside its `--pass-file` is a sign-in (not `systemctl --user restart` in the same text).
const signsIn = (text) => text.includes("--user") && text.includes("--pass-file");
const NAME = String.raw`(?:\\*["'])?([A-Za-z0-9][\w.-]{0,63})(?:\\*["'])?`;
const SIGN = new RegExp(String.raw`--user[ =]+${NAME}\s+--pass-file|--pass-file[ =]+\S+\s+--user[ =]+${NAME}(?![\w.-])`, "g");
function loginIn(text) {
    let found = "";
    for (const [, one, two] of text.matchAll(SIGN)) found = one ?? two;
    return found;
}
// The stack a sign-in names (`--stack "<title or id>"`), the name only: a login may be a login of two stacks, and the
// worker is of the one it signs in to. A worker handed the way in to a stack (a handler that says `--user <login>`) is
// of that stack before its first sign-in (owner 12-25: "the worker run lights on helm which are not working with the
// active build"; found: the workers that had not signed in since they were cleared were filed under no stack).
const STACK = /--stack[ =]+(?:\\*(["'])(.{1,120}?)\\*\1|([^\s"'\\]{1,120}))/g;
function stackIn(text) {
    let found = "";
    // A placeholder of a handler ("<stack>", $STACK) is no stack.
    for (const [, , quoted, bare] of text.matchAll(STACK)) if (!/[<>$`]/.test(quoted ?? bare)) found = quoted ?? bare;
    return found;
}
const bySession = new Map(); // the session of a log -> the log
// What the PC keeps of each worker, in its own folder: its last login and stack (names only) and the sessions it ran,
// so a worker cleared or started again is still of its stack, and its tokens are still its own. A newer sign-in replaces it.
const known = kept("workers.json", {});
const sessionOf = new Map(Object.entries(known).flatMap(([name, one]) => (one.sessions ?? []).map((session) => [session, name])));
function signOf(one) {
    const log = bySession.get(one.session), had = known[one.seat] ?? {};
    const login = log?.login || log?.handed || "", stack = log?.stack || log?.handedStack || "";
    const now = login ? { login, stack: stack || (had.login === login ? had.stack ?? "" : "") }
        : stack && had.stack && had.stack !== stack ? { login: "", stack }
        : { login: had.login ?? "", stack: stack || had.stack || "" };
    const sessions = had.sessions ?? [];
    if (now.login !== (had.login ?? "") || now.stack !== (had.stack ?? "") || !sessions.includes(one.session)) {
        known[one.seat] = { ...now, since: had.since ?? new Date().toISOString(), sessions: sessions.includes(one.session) ? sessions : [...sessions, one.session] };
        sessionOf.set(one.session, one.seat);
        keep("workers.json", known);
    }
    return now;
}
function readEntry(log, line, live) {
    const names = signsIn(line), answer = line.includes('"type":"assistant"');
    if (names && !answer) {
        log.handed = loginIn(line) || log.handed;
        log.handedStack = stackIn(line) || log.handedStack;
    }
    // Most of a log is what tools gave back: it is passed over unread.
    if (!line.includes('"type":"assistant"') &&
        !line.includes('"custom-title"') &&
        !(live && line.includes('"type":"user"'))) {
        return;
    }
    let entry;
    try {
        entry = JSON.parse(line);
    }
    catch {
        return;
    }
    if (entry.type === "custom-title")
        log.name = entry.customTitle ?? log.name;
    const message = entry.message;
    if (!message)
        return;
    const at = Date.parse(entry.timestamp ?? "");
    if (at > log.last) {
        log.last = at;
        if (live)
            live.last = at;
    }
    if (entry.type === "user" && live && !entry.isMeta) {
        const said = typeof message.content === "string"
            ? message.content
            : (message.content ?? [])
                .filter(({ type }) => type === "text")
                .map(({ text }) => text ?? "")
                .join(" ");
        if (said.trim() === "" || said.startsWith("<"))
            return;
        const file = /\/([\w.-]+)\.md\b/.exec(said);
        // A prompt typed after a stop ends it ("continue", by hand or by the PC).
        if (!entry.isSidechain)
            live.stopped = null;
        live.task = file ? file[1] : short(said.replace(/\s+/g, " "));
        live.steps = 0;
        live.since = entry.timestamp ?? "";
        return;
    }
    if (entry.type !== "assistant")
        return;
    // Stopped by a limit, a lost line or an error, by the entry Claude Code writes when it gives up; an answer ends it.
    if (live && !entry.isSidechain) {
        const stop = stoppedOf(entry);
        if (stop)
            live.stopped = stop;
        else if (message.model !== "<synthetic>" && message.usage) {
            live.stopped = null;
            live.answered = Math.max(live.answered ?? 0, at || 0);
        }
    }
    const { id, usage, content, model } = message;
    if (names && Array.isArray(content)) {
        for (const part of content) {
            const call = part.type === "tool_use" ? JSON.stringify(part.input ?? {}) : "";
            if (signsIn(call)) {
                log.login = loginIn(call) || log.login;
                log.stack = stackIn(call) || log.stack;
            }
        }
    }
    if (id && usage && model !== "<synthetic>") {
        const now = [
            (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
            usage.cache_read_input_tokens ?? 0,
            usage.output_tokens ?? 0,
        ];
        const before = log.usage.get(id) ?? [0, 0, 0];
        log.usage.set(id, now);
        log.sum.fresh += now[0] - before[0];
        log.sum.reread += now[1] - before[1];
        log.sum.out += now[2] - before[2];
        // By the day it was spent on, for the tokens of today (the Helm).
        const day = dayOf(at);
        log.days.set(day, (log.days.get(day) ?? 0) + now[0] - before[0] + now[2] - before[2]);
        if (live) {
            live.window = now[0] + now[1];
            live.model = model ?? live.model;
        }
    }
    if (!live || typeof content === "string")
        return;
    for (const part of content ?? []) {
        if (part.type === "tool_use") {
            live.act = actOf(part.name ?? "", part.input ?? {});
            live.steps += 1;
            const ids = JSON.stringify(part.input ?? {}).match(/\bE\d+\.\d+\b/g);
            if (ids)
                live.id = ids[ids.length - 1];
        }
        else if (part.type === "text" && part.text) {
            live.act = short(part.text.replace(/\s+/g, " "));
        }
    }
}
const transcripts = join(homedir(), ".claude", "projects");
// The day of a time on this PC, as the Helm counts "today": from the PC's own midnight.
const dayOf = (ms) => {
    const at = new Date(Number.isFinite(ms) ? ms : Date.now());
    return `${at.getFullYear()}-${at.getMonth() + 1}-${at.getDate()}`;
};
const liveOf = (path) => {
    const session = basename(path, ".jsonl");
    return [...seats.values()].find((one) => one.session === session) ?? null;
};
// Reads what was added to a log since the last time.
function readLog(path) {
    let log = logs.get(path);
    if (!log) {
        log = {
            at: 0,
            rest: "",
            name: "",
            seat: "",
            usage: new Map(),
            sum: { fresh: 0, reread: 0, out: 0 },
            days: new Map(),
            last: 0,
            login: "",
            handed: "",
            stack: "",
            handedStack: "",
        };
        logs.set(path, log);
        bySession.set(basename(path, ".jsonl"), log);
    }
    let fd;
    try {
        fd = openSync(path, "r");
    }
    catch {
        return;
    }
    const live = liveOf(path);
    // A log read while its seat lives is that seat's for good, whatever the
    // session was named and also after the seat is cleared.
    if (live)
        log.seat = live.seat;
    else if (!log.seat)
        log.seat = sessionOf.get(basename(path, ".jsonl")) ?? "";
    const chunk = Buffer.alloc(1 << 20);
    const held = log.rest === "" ? [] : [Buffer.from(log.rest, "latin1")];
    try {
        const { size } = fstatSync(fd);
        while (log.at < size) {
            const n = readSync(fd, chunk, 0, chunk.length, log.at);
            if (n === 0)
                break;
            log.at += n;
            held.push(Buffer.from(chunk.subarray(0, n)));
        }
    }
    finally {
        closeSync(fd);
    }
    const whole = Buffer.concat(held);
    const last = whole.lastIndexOf(10);
    log.rest = whole.subarray(last + 1).toString("latin1");
    if (last === -1)
        return;
    for (const line of whole.subarray(0, last).toString("utf8").split("\n")) {
        readEntry(log, line, live);
    }
}
function putSeat(one) {
    const { login, stack } = signOf(one);
    set(`worker:${one.seat}`, {
        worker: one.seat,
        role: one.role,
        login,
        stack,
        kind: "tmux",
        status: one.status,
        model: one.model,
        act: one.act,
        task: one.task,
        id: one.id,
        steps: one.steps,
        window: one.window,
        since: one.since,
        cli: "claude",
        last: one.last ?? 0,
        stopped: one.stopped ?? null,
        answered: one.answered ?? 0,
        pid: one.pid,
    });
}
function putTokens() {
    const by = {};
    for (const [path, log] of logs) {
        const name = log.seat || liveOf(path)?.seat || (nameIs.get(log.name) ?? log.name);
        const { sum } = log;
        // Every worker is counted, by its name (owner 12-24: "the whole ... Keel app is for the active build"): a log
        // that was a worker's is that worker's; a seat of the older config keeps its role; another log is no worker's.
        const role = roleOf.get(name) ?? "";
        if (!role && !(log.seat || liveOf(path)))
            continue;
        const own = (by[name] ??= { role, cli: "claude", fresh: 0, reread: 0, out: 0, today: 0, login: known[name]?.login ?? "", stack: known[name]?.stack ?? "" });
        own.fresh += sum.fresh;
        own.reread += sum.reread;
        own.out += sum.out;
        own.today += log.days.get(dayOf(Date.now())) ?? 0;
    }
    const midnight = new Date().setHours(0, 0, 0, 0);
    for (const { seat, role, cli } of otherSeats) {
        if (!clis[cli]?.read) {
            if (others.has(seat)) by[seat] = { role, cli, fresh: null, reread: null, out: null, today: null };
            continue;
        }
        const events = (owned[seat] ?? []).flatMap((path) => [...(otherLogs.get(path)?.events.values() ?? [])]);
        if (events.length === 0 && !others.has(seat)) continue;
        const sum = (key) => events.reduce((n, one) => n + one[key], 0);
        by[seat] = { role, cli, fresh: sum("fresh"), reread: sum("reread"), out: sum("out"), today: sumOf(events, midnight).today };
    }
    for (const [name, { state }] of headless) {
        by[name] = {
            role: String(state.role),
            cli: typeof state.cli === "string" ? state.cli : "claude",
            today: Number.isFinite(state.today) ? state.today : null,
            fresh: Number(state.fresh),
            reread: Number(state.reread),
            out: Number(state.out),
        };
    }
    set("tokens", { since: config.since, by });
}
let tokensDue = false;
function tokensSoon() {
    if (tokensDue)
        return;
    tokensDue = true;
    setTimeout(() => {
        tokensDue = false;
        putTokens();
    }, 1000);
}
// The workers that live: the status files Claude Code keeps, one for each process, where the process is that of a tmux
// window. Every one is a worker (owner 12-24: "an agentic app to build any arch stack that it's served"): no list of
// seats is asked for. A seat the config of before names keeps the role it gives it; another has none here, and gets
// its level from its login on the stack.
const logPathOf = (session) => {
    try {
        for (const folder of readdirSync(transcripts)) if (existsSync(join(transcripts, folder, `${session}.jsonl`))) return join(transcripts, folder, `${session}.jsonl`);
    } catch {}
    return "";
};
const sessions = join(homedir(), ".claude", "sessions");
async function readSessions() {
    const found = new Set();
    const panes = new Map();
    try {
        const all = await tmux("list-panes", "-a", "-F", "#{pane_pid} #S");
        for (const line of all.trim().split("\n")) {
            const at = line.indexOf(" ");
            panes.set(Number(line.slice(0, at)), line.slice(at + 1));
        }
    }
    catch {
        // no tmux runs: no seat lives
    }
    for (const name of readdirSync(sessions)) {
        if (!name.endsWith(".json"))
            continue;
        try {
            const one = JSON.parse(readFileSync(join(sessions, name), "utf8"));
            const stat = readFileSync(`/proc/${one.pid}/stat`, "utf8");
            const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
            if (one.procStart && one.procStart !== fields[19])
                continue;
            // The window of the seat runs the session, or a shell that runs it.
            const seat = panes.get(one.pid) ?? panes.get(Number(fields[1])) ?? "";
            if (!seat)
                continue;
            const role = roleOf.get(seat) ?? "";
            found.add(seat);
            let seen = seats.get(seat);
            if (!seen || seen.session !== one.sessionId) {
                seen = {
                    seat,
                    role,
                    session: one.sessionId,
                    status: "",
                    model: "",
                    act: "",
                    task: "",
                    id: "",
                    steps: 0,
                    window: 0,
                    since: "",
                    last: 0,
                    stopped: null,
                    answered: 0,
                    pid: one.pid,
                };
                seats.set(seat, seen);
                // Its log is read again from the start, now as the log of a live seat. Over a copy of the keys: a log
                // read again goes to the end of the map, and a walk of the map itself would meet it again for ever.
                let had = false;
                for (const path of [...logs.keys()]) {
                    if (basename(path, ".jsonl") === one.sessionId) {
                        had = true;
                        logs.delete(path);
                        readLog(path);
                    }
                }
                // A session not read yet (it is no seat of a config, and wrote nothing since this half started).
                const path = had ? "" : logPathOf(one.sessionId);
                if (path) readLog(path);
            }
            seen.status = one.status ?? "idle";
            putSeat(seen);
        }
        catch {
            // a file half written, or a process that is gone
        }
    }
    for (const seat of seats.keys()) {
        if (found.has(seat))
            continue;
        seats.delete(seat);
        set(`worker:${seat}`, null);
    }
}
const headless = new Map();
const sockets = join(process.env.XDG_RUNTIME_DIR || tmpdir(), "keel-wire");
mkdirSync(sockets, { recursive: true, mode: 0o700 });
function readSockets() {
    for (const name of readdirSync(sockets)) {
        const worker = basename(name, ".sock");
        if (!name.endsWith(".sock") || headless.has(worker))
            continue;
        const socket = dial(join(sockets, name));
        const own = { socket, state: {}, lines: [], asked: new Map() };
        headless.set(worker, own);
        createInterface({ input: socket }).on("line", (line) => {
            const got = JSON.parse(line);
            if (got.ask !== undefined)
                own.asked.get(got.ask)?.(got);
            if (got.add) {
                own.lines.push(...got.add);
                own.lines.splice(0, own.lines.length - 4000);
                trip(worker);
            }
            if (got.state) {
                own.state = got.state;
                const { act, id, steps, window, model, role, since } = got.state;
                set(`worker:${worker}`, {
                    worker,
                    role,
                    kind: "headless",
                    status: "busy",
                    model,
                    act,
                    task: "",
                    id,
                    steps,
                    window,
                    since,
                });
                tokensSoon();
            }
        });
        socket.on("error", () => undefined);
        socket.on("close", () => {
            putTokens();
            headless.delete(worker);
            set(`worker:${worker}`, null);
        });
    }
}
// ---- the workers of other CLIs than Claude Code (owner 12-23: "for any users llm"). A seat of the config names its
// CLI; its worker is the process of that CLI in the seat's tmux window, looked for on a clock. Its light comes from its
// own log when the CLI writes one that says so (Codex: a turn begun, a turn done), else from its screen: it moved in the
// last few seconds, working. Its tokens come from its own log: the newest log of that CLI begun in the folder the
// process runs in. A log read while the seat runs is the seat's for good (kept in others.json, for "in all").
const clis = clisOf(config);
const otherSeats = config.seats.filter(({ cli }) => cli && cli !== "claude");
const others = new Map(); // a seat -> { pid, cwd, log, busy, model, last }
const otherLogs = new Map(); // a path -> { at, rest, mtime, events: key -> { at, fresh, reread, out } }
const owned = kept("others.json", {});
const SCREEN_MOVES = 3000;
function processes() {
    const table = new Map();
    for (const name of readdirSync("/proc")) {
        if (!/^\d+$/.test(name)) continue;
        try {
            const stat = readFileSync(`/proc/${name}/stat`, "utf8");
            const comm = stat.slice(stat.indexOf("(") + 1, stat.lastIndexOf(")"));
            const ppid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
            const argv = readFileSync(`/proc/${name}/cmdline`, "utf8").split("\0").filter(Boolean);
            table.set(Number(name), { comm, ppid, argv });
        } catch {
            // a process that ended meanwhile
        }
    }
    return table;
}
// The process of a CLI in a window: the window's own process, or one under it.
function cliIn(top, cli, table) {
    const under = new Map();
    for (const [pid, { ppid }] of table) under.set(ppid, [...(under.get(ppid) ?? []), pid]);
    const queue = [top];
    for (let i = 0; i < queue.length && i < 200; i += 1) {
        const own = table.get(queue[i]);
        if (own && cliOfProcess(own.comm, own.argv, clis) === cli) return queue[i];
        queue.push(...(under.get(queue[i]) ?? []));
    }
    return 0;
}
const filesUnder = (folder, end, depth = 5) => {
    const found = [];
    try {
        for (const one of readdirSync(folder, { withFileTypes: true })) {
            const path = join(folder, one.name);
            if (one.isDirectory() && depth > 0) found.push(...filesUnder(path, end, depth - 1));
            else if (one.isFile() && path.endsWith(end)) found.push(path);
        }
    } catch {
        // no such folder yet
    }
    return found;
};
const newest = (paths) => paths.map((path) => [path, statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0]).sort((a, b) => b[1] - a[1]).map(([path]) => path);
// The log of a CLI begun in a folder: Codex names the folder in its first line; Gemini CLI and Qwen Code keep a folder of
// chats for each project folder, by its hash; opencode names it in each message, one folder a session.
function logOf(cli, cwd) {
    const kind = clis[cli], root = join(homedir(), kind.logs ?? "");
    if (kind.read === "codex") {
        return newest(filesUnder(root, ".jsonl")).slice(0, 30).find((path) => {
            const first = readFileSync(path, "utf8").split("\n", 1)[0];
            return readLine(cli, first).some((fact) => fact.cwd === cwd);
        }) ?? null;
    }
    if (kind.read === "gemini") return newest(filesUnder(join(root, createHash("sha256").update(cwd).digest("hex"), "chats"), ".json", 0))[0] ?? null;
    if (kind.read === "opencode") {
        return newest(filesUnder(root, ".json", 1)).slice(0, 60).map(dirname).find((dir) => {
            return filesUnder(dir, ".json", 0).some((path) => readWhole(cli, readFileSync(path, "utf8")).some((fact) => fact.cwd === cwd));
        }) ?? null;
    }
    return null;
}
// What was added to a log since it was last read: its turns, each once; and, for the log the worker writes now, whether
// it is in a turn and its model.
function feedLog(cli, path, live) {
    const log = otherLogs.get(path) ?? { at: 0, rest: "", mtime: new Map(), events: new Map() };
    otherLogs.set(path, log);
    const take = (facts) => {
        for (const fact of facts) {
            if (fact.key !== undefined && live && !log.events.has(fact.key)) live.answered = Math.max(live.answered ?? 0, fact.at || 0);
            if (fact.key !== undefined) log.events.set(fact.key, fact);
            if (!live) continue;
            if (fact.busy !== undefined) live.busy = fact.busy;
            // Stopped by a limit, a lost line or an error; a new turn ends it.
            if (fact.stopped !== undefined) live.stopped = fact.stopped;
            if (fact.busy === true) live.stopped = null;
            if (fact.model) live.model = fact.model;
            if (Number.isFinite(fact.at) && fact.at > (live.last ?? 0)) live.last = fact.at;
        }
    };
    try {
        if (!clis[cli].whole) {
            const text = readFileSync(path).subarray(log.at).toString("utf8");
            const end = text.lastIndexOf("\n") + 1;
            log.at += Buffer.byteLength(text.slice(0, end));
            for (const line of text.slice(0, end).split("\n")) if (line) take(readLine(cli, line));
            return;
        }
        // A file read whole when it changed; for opencode a session folder, a file a message.
        for (const file of statSync(path).isDirectory() ? filesUnder(path, ".json", 0) : [path]) {
            const at = statSync(file).mtimeMs;
            if (log.mtime.get(file) === at) continue;
            log.mtime.set(file, at);
            take(readWhole(cli, readFileSync(file, "utf8")));
        }
    } catch {
        // a log moved or half written: read again on the next round
    }
}
let readingOthers = false;
async function readOthers() {
    if (readingOthers || otherSeats.length === 0) return;
    readingOthers = true;
    try {
        const panes = new Map();
        try {
            for (const line of (await tmux("list-panes", "-a", "-F", "#{pane_pid} #{window_activity} #S")).trim().split("\n")) {
                const [pid, moved, ...name] = line.split(" ");
                if (!panes.has(name.join(" "))) panes.set(name.join(" "), { pid: Number(pid), moved: Number(moved) * 1000 });
            }
        } catch {
            // no tmux runs: no seat lives
        }
        const table = processes();
        for (const { seat, role, cli } of otherSeats) {
            const pane = panes.get(seat);
            const pid = pane ? cliIn(pane.pid, cli, table) : 0;
            if (!pid) {
                if (others.delete(seat)) set(`worker:${seat}`, null);
                continue;
            }
            let live = others.get(seat);
            if (!live || live.pid !== pid) {
                let cwd = "";
                try {
                    cwd = readlinkSync(`/proc/${pid}/cwd`);
                } catch {}
                live = { pid, cwd, log: null, busy: null, model: "", last: 0, stopped: null, answered: 0 };
                others.set(seat, live);
            }
            if (clis[cli]?.read) {
                live.log ??= logOf(cli, live.cwd);
                if (live.log && !(owned[seat] ??= []).includes(live.log)) {
                    owned[seat].push(live.log);
                    keep("others.json", owned);
                }
                for (const path of owned[seat] ?? []) feedLog(cli, path, path === live.log ? live : null);
            }
            const moving = Date.now() - pane.moved < SCREEN_MOVES;
            const busy = live.busy ?? moving;
            set(`worker:${seat}`, { worker: seat, role, kind: "tmux", status: busy ? "busy" : "idle", model: live.model, act: "", task: "", id: "", steps: 0, window: 0, since: "", cli, last: Math.max(live.last ?? 0, pane.moved), stopped: live.stopped, answered: live.answered, pid });
        }
        putTokens();
    } finally {
        readingOthers = false;
    }
}
// ---- screens
// The window of a worker is sent only while somebody has it open.
const watching = new Map();
const tmux = (...args) => new Promise((done, failed) => {
    execFile("tmux", args, { maxBuffer: 1 << 26 }, (error, out) => error ? failed(error) : done(out));
});
// Something moved in a window: its screen is read a moment later, once for
// all that moved in that moment, and only the lines from the first that
// differs are sent.
function trip(worker) {
    const own = watching.get(worker);
    if (!own || own.due)
        return;
    own.due = true;
    setTimeout(() => {
        own.due = false;
        void sendScreen(worker);
    }, 120);
}
async function sendScreen(worker) {
    const own = watching.get(worker);
    if (!own)
        return;
    let now;
    const open = headless.get(worker);
    if (open)
        now = open.lines.slice(-400);
    else {
        try {
            const out = await tmux("capture-pane", "-p", "-e", "-t", `=${worker}:`);
            now = out.replace(/\n+$/, "").split("\n");
        }
        catch {
            now = ["This worker has no window."];
        }
    }
    let from = 0;
    while (from < now.length &&
        from < own.sent.length &&
        now[from] === own.sent[from]) {
        from += 1;
    }
    if (from === now.length && now.length === own.sent.length)
        return;
    own.sent = now;
    for (const { res, worker: open } of open_) {
      if (open === worker) res.write(`event: screen\ndata: ${JSON.stringify(now)}\n\n`);
    }
}
// A worker in a tmux window: a seat of Claude Code, or a seat of another CLI.
const inWindow = (worker) => seats.has(worker) || others.has(worker);
function watchWorker(worker) {
    if (!inWindow(worker) && !headless.has(worker))
        return;
    const had = watching.get(worker);
    if (had) {
        had.sent = [];
        trip(worker);
        return;
    }
    let control = null;
    if (inWindow(worker)) {
        // A client of tmux in control mode: it reads, takes no size and no keys.
        control = spawn("tmux", [
            "-C",
            "attach-session",
            "-f",
            "read-only,ignore-size",
            "-t",
            `=${worker}`,
        ], { stdio: ["pipe", "pipe", "ignore"] });
        control.stdout?.on("data", () => trip(worker));
        control.on("error", () => undefined);
    }
    watching.set(worker, { control, sent: [], due: false });
    trip(worker);
}
function unwatch(worker) {
    watching.get(worker)?.control?.stdin?.end();
    watching.get(worker)?.control?.kill();
    watching.delete(worker);
}
// A prompt or a key, put in as if the user typed it at the machine.
const keys = [
    "Escape",
    "Enter",
    "Up",
    "Down",
    "Tab",
    "1",
    "2",
    "3",
    "4",
    "y",
    "n",
];
async function type(worker, text, key, ask) {
    if (!config.type)
        return { error: "Prompts are turned off in the config of Direct Connection on this PC." };
    const open = headless.get(worker);
    if (open) {
        if (typeof text !== "string") {
            return { error: "A headless worker takes prompts, not keys." };
        }
        return new Promise((done) => {
            open.asked.set(ask, (reply) => {
                open.asked.delete(ask);
                done(reply);
            });
            open.socket.once("close", () => done({ error: "The worker has ended." }));
            open.socket.write(`${JSON.stringify({ say: text, ask })}\n`);
        });
    }
    if (!inWindow(worker))
        return { error: `No living worker named ${worker}.` };
    const to = `=${worker}:`;
    if (typeof key === "string") {
        if (!keys.includes(key))
            return { error: "That key is not sent." };
        await tmux("send-keys", "-t", to, key);
        return { ok: true };
    }
    const buffer = `keel-${ask}`;
    await tmux("set-buffer", "-b", buffer, "--", String(text));
    await tmux("paste-buffer", "-p", "-d", "-b", buffer, "-t", to);
    // The program takes in a paste before it takes the key that sends it.
    await new Promise((done) => setTimeout(done, 250));
    await tmux("send-keys", "-t", to, "Enter");
    return { ok: true };
}
// ---- the build
// Whether a file is on a Windows drive, whose changes trip nothing in WSL.
const windows = (path) => path.startsWith("/mnt/");
const waits = new Map();
function onChange(path, run) {
    const soon = () => {
        clearTimeout(waits.get(path));
        waits.set(path, setTimeout(run, 150));
    };
    if (windows(path))
        watchFile(path, { interval: 5000 }, soon);
    else {
        // The folder is watched: a file that is written anew keeps its name only.
        watch(dirname(path), (_event, name) => {
            if (name === basename(path))
                soon();
        });
    }
    run();
}
const seen = kept("seen.json", {});
function saw(key, n) {
  seen[key] = n;
  keep("seen.json", seen);
}
function readSignal(key, log) {
    const entries = [];
    if (log.path && existsSync(log.path)) {
        const all = readFileSync(log.path, "utf8").split("\n");
        const entry = log.entry ? new RegExp(log.entry) : null;
        const only = log.only ? new RegExp(log.only, "i") : null;
        const not = log.not ? new RegExp(log.not, "i") : null;
        let last = null;
        for (const line of all) {
            if (log.json) {
                try {
                    const one = JSON.parse(line);
                    entries.push({
                        text: log.json
                            .map((name) => String(one[name] ?? ""))
                            .filter((part) => part !== "")
                            .join(" · "),
                        at: typeof one.time === "string" ? one.time : undefined,
                    });
                }
                catch {
                    // an empty line
                }
                continue;
            }
            const fits = entry?.exec(line);
            if (fits) {
                last = null;
                if ((only && !only.test(line)) || not?.test(line))
                    continue;
                last = { text: fits[1] ?? line };
                entries.push(last);
            }
            else if (/^#/.test(line))
                last = null;
            else if (last && (last.more ?? "").length < 700) {
                last.more = `${last.more ?? ""}${line}\n`.trimStart();
            }
        }
    }
    if (seen[key] === undefined && key !== "requests") saw(key, entries.length);
    set(`signal:${key}`, {
        label: log.label,
        n: entries.length,
        fresh: Math.max(0, entries.length - (seen[key] ?? 0)),
        from: log.path ? nameOf(log.path) : "",
        entries: entries.slice(-40),
    });
}
const git = (...args) => {
    try {
        return execFileSync("git", ["-C", config.repo, ...args], {
            encoding: "utf8",
            maxBuffer: 1 << 26,
            stdio: ["ignore", "pipe", "ignore"],
        });
    }
    catch {
        return "";
    }
};
function readGit() {
    const remote = git("remote", "get-url", "origin").trim();
    // github.com, or an ssh host alias of it (git@github.com-<alias>:Owner/Repo.git, from ~/.ssh/config)
    const web = /github\.com(?:-[\w.-]+)?[:/](.+?)(\.git)?\/?$/.exec(remote);
    set("git", {
        repo: basename(config.repo),
        web: web ? `https://github.com/${web[1]}` : "",
        branch: git("rev-parse", "--abbrev-ref", "HEAD").trim(),
        ahead: Number(git("rev-list", "--count", "@{u}..HEAD").trim() || 0),
        newest: git("log", "-1", "--format=%s").trim(),
    });
}
let revision = 0;
let archIn = null;
async function archPost(verb, body) {
    const { url } = config.arch;
    const answer = await fetch(new URL(`/api/${verb}`, url), {
        method: "POST",
        headers: {
            "content-type": "application/json",
            "x-arch": "1",
            ...(archIn ? { authorization: `Bearer ${archIn.token}` } : {}),
        },
        body: JSON.stringify(body),
    });
    if (answer.status === 401)
        archIn = null;
    if (answer.status !== 200)
        throw new Error(`Arch answered ${answer.status}.`);
    return (await answer.json());
}
async function readArch() {
    try {
        const { stack, user, passFile } = config.arch;
        if (archIn === null) {
            const signed = await archPost("login", {
                name: user,
                password: passOf(passFile),
                cli: true,
            });
            const own = signed.stacks.find(({ title }) => title === stack);
            if (!own)
                throw new Error(`No stack ${stack}.`);
            archIn = { token: String(signed.token), id: own.id };
        }
        const at = await archPost("revision", { stack: archIn.id });
        if (at.rev === revision)
            return;
        const state = await archPost("state", { stack: archIn.id });
        const all = state.rows.filter(({ id }) => /^E\d/.test(id));
        revision = Number(state.rev);
        // Only counts are kept: the verdicts stay in Arch. Section 0 is rules, and
        // nothing of it is judged.
        const parts = new Map();
        let last = "", judged = 0;
        for (const { id, verdict } of all) {
            if (verdict) {
                judged += 1;
                if ((verdict.stamp ?? "") > last) last = verdict.stamp;
            }
            const name = id.slice(1).split(".")[0];
            if (name === "0") continue;
            const part = parts.get(name) ?? [0, 0];
            part[1] += 1;
            if (verdict?.v === "pass" && !verdict.stale) part[0] += 1;
            parts.set(name, part);
        }
        set("stack", {
            name: stack,
            revision,
            sections: [...parts].map(([name, [pass, of]]) => [name, pass, of]),
            verdicts: [judged, last],
        });
        // Owner, 12-23: "a log of the verdicts like everything else". Read here, shown in the window of this PC like
        // the other logs, each with the way to its stack in Arch; the tick carries the count only.
        const judgedRows = all.filter(({ verdict }) => verdict).sort((a, b) => String(a.verdict.stamp ?? "").localeCompare(String(b.verdict.stamp ?? "")));
        const entries = judgedRows.map(({ id, verdict: v }) => ({
            text: `${id} · ${v.v}${v.of !== undefined ? ` ${v.met}/${v.of}` : ""}${v.stale ? " · stale" : ""}${v.disputed ? " · disputed" : ""}`,
            at: /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v.stamp ?? "") ? `${v.stamp.replace(" ", "T")}Z` : undefined,
            more: [`by ${v.by ?? "?"} on r${v.rev ?? "?"}`, v.word ? `${v.word} taken on the builder's word` : "", v.marked?.why ? `marked stale by ${v.marked.by}: ${v.marked.why}` : ""].filter(Boolean).join(" · "),
            link: `${String(config.arch.url).replace(/\/+$/, "")}/arch/#stack=${encodeURIComponent(archIn.id)}`,
        }));
        if (seen.verdicts === undefined) saw("verdicts", entries.length);
        set("signal:verdicts", {
            label: "Verdicts",
            n: entries.length,
            fresh: Math.max(0, entries.length - (seen.verdicts ?? 0)),
            from: `Arch · ${stack}`,
            entries: entries.slice(-200),
        });
    }
    catch {
        // Arch did not answer: the last that was read stays, with its time.
    }
}
// ---- renewing. A page of the account was loaded, and the site hands out another version than runs here. Run from
// the package, the half takes the package of the site, checked against that version; run from git, it is never written
// over and starts again on its own files. It starts again only when its files are not the code that runs.
const running = versionOf(codeOf(import.meta.dirname));
function fromGit() {
  try {
    execFileSync("git", ["-C", import.meta.dirname, "ls-files", "--error-unmatch", basename(import.meta.filename)], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
let renewing = false;
async function renew(version) {
  if (renewing || version === running || !/^[0-9a-f]{16}$/.test(version)) return;
  renewing = true;
  const here = import.meta.dirname;
  try {
    if (!fromGit() && versionOf(codeOf(here)) !== version) {
      const answer = await fetch(`${site}/direct/direct-connection.tgz`);
      if (answer.status !== 200) throw new Error(`the site answered ${answer.status}`);
      const code = unpack(Buffer.from(await answer.arrayBuffer()));
      if (versionOf(code) !== version) throw new Error("the package of the site is not the version it named");
      for (const [name, text] of code) {
        writeFileSync(join(here, `${name}.next`), text, { mode: 0o644 });
        renameSync(join(here, `${name}.next`), join(here, name));
      }
      for (const name of codeOf(here).keys()) if (!code.has(name)) rmSync(join(here, name));
    }
    const now = versionOf(codeOf(here));
    if (now !== running) {
      if (!process.connected) throw new Error(`its files are now ${now}: start it again to run them`);
      console.log(`Renewed: Direct Connection starts again as ${now}.`);
      process.exit(RENEW);
    }
  } catch (error) {
    console.error(`Not renewed: ${error.message}.`);
  }
  renewing = false;
}
// ---- the tick: the one thing that goes to the site
let key = kept("key.json", null);
let sent = "", due = null, lastTick = 0;
const isOn = ({ status }) => status === "busy" || status === "shell";
const isAsking = ({ status }) => !["busy", "idle", "shell", ""].includes(status);
// Stopped by a limit, a lost line or an error, and not working again since.
const isStopped = (one) => !!one.stopped && !isOn(one) && !isAsking(one);
const of = (prefix) => [...things].filter(([name]) => name.startsWith(prefix)).map(([, value]) => value);
function tick() {
  const workers = of("worker:").sort((a, b) => a.worker.localeCompare(b.worker));
  const stack = things.get("stack"), repo = things.get("git"), counted = things.get("tokens")?.by ?? {};
  // "Working on", still of the one build of the config (per stack: step 2 of the design): its seats, in its own order.
  const at = config.seats.map(({ seat }) => workers.find((one) => one.worker === seat && isOn(one) && one.id)).find(Boolean);
  const tokens = {};
  let reread = 0;
  for (const one of Object.values(counted).filter(({ fresh }) => fresh !== null)) {
    tokens[one.role || "worker"] = (tokens[one.role || "worker"] ?? 0) + one.fresh + one.out;
    reread += one.reread;
  }
  return {
    build: config.build,
    version: running,
    port,
    workers: workers.map((one) => ({
      worker: one.worker, role: one.role, kind: one.kind, id: one.id, step: one.steps, window: one.window,
      // The Arch login it signs in with, the name only: the page files the worker under the stack of that login.
      login: one.login ?? "",
      // The stack that sign-in names, the name only: a login of two stacks shows its worker on the one it signed in to.
      stack: one.stack ?? "",
      state: isAsking(one) ? "ask" : isOn(one) ? "on" : isStopped(one) ? "stopped" : "idle",
      // Its CLI, and how long nothing has moved in its log, by the minute (so the tick does not change each second).
      cli: one.cli ?? "claude",
      quiet: one.last ? 60 * Math.floor(Math.max(0, Date.now() - one.last) / 60_000) : null,
      // Why it stopped, in a word ("limit", "lost the line", "error"; never the text), and when the PC starts it again.
      ...(isStopped(one) ? { why: one.stopped.why, again: againOf(one) } : {}),
    })),
    working: at ? [at.id, at.worker] : null,
    // The token watch: every session of the last 5 hours on this PC, numbers and names only.
    watch: things.get("watch") ?? null,
    tokens, reread,
    // The tokens of each worker (new input and output), in all and today: [role, CLI, in all, today]. null: not logged.
    since: config.since,
    spent: Object.fromEntries(Object.entries(counted).map(([name, one]) => [name, [one.role, one.cli ?? "claude", one.fresh === null ? null : one.fresh + one.out, one.today ?? null, one.login ?? "", one.stack ?? ""]])),
    // The loaded stacks' own logs (owner 12-24: "diff , contra, drift are my logs that are normally part of my builds"):
    // the id of a stack -> a log -> [how many entries, the time of the newest]. Numbers, ids and times only.
    logs: things.get("logs") ?? {},
    signals: Object.fromEntries([...things].filter(([name]) => name.startsWith("signal:")).map(([name, { n, fresh }]) => [name.slice(7), [n, fresh]])),
    stack: stack ?? null,
    git: repo ? { web: repo.web, branch: repo.branch, ahead: repo.ahead } : null,
  };
}
// ---- a worker started again after a limit or a lost line (OWNER WORDS, his list 12-23: "auto restart/ manual
// restart"). By hand: Restart in its window. On its own, when the config says "restart": "auto" (BOT WORDS): a limit, a
// minute after it resets (30 minutes after the stop when its log says no time); a lost line, a minute after, then 2, 4
// ... up to 32 minutes while it fails, from 1 again after an answer; another error never, as starting again does not
// mend it. Each stop is tried once; a try refused (a question open, words in its box) is tried again a minute later.
const restarts = new Map(); // a seat -> { n: tries since its last answer, at: the stop last tried, last: when, next }
function againOf(one) {
  if (config.restart !== "auto" || !isStopped(one)) return null;
  const { why, at, resets } = one.stopped, tried = restarts.get(one.worker);
  const n = tried && !(one.answered > tried.last) ? tried.n : 0;
  if (why === "limit") return resets ? resets + 60_000 : at + 30 * 60_000;
  if (why === "lost the line") return at + Math.min(32, 2 ** n) * 60_000;
  return null;
}
const isClaude = (own) => !own.cli || own.cli === "claude";
async function restartSoon() {
  for (const one of of("worker:")) {
    const own = config.seats.find(({ seat }) => seat === one.worker), again = againOf(one), tried = restarts.get(one.worker);
    if (!own || again === null || Date.now() < Math.max(again, tried?.next ?? 0) || tried?.at === one.stopped.at) continue;
    const n = tried && !(one.answered > tried.last) ? tried.n : 0;
    restarts.set(one.worker, { n: n + 1, at: one.stopped.at, last: Date.now(), next: 0 });
    try {
      console.log(`Restarted: ${(await restart(one.worker, { claude: isClaude(own), busy: one.status === "busy" })).said} (${one.stopped.why}).`);
    } catch (error) {
      restarts.set(one.worker, { n, at: null, last: tried?.last ?? 0, next: Date.now() + 60_000 });
      console.error(`Not restarted: ${one.worker}: ${error.message}`);
    }
  }
}
if (config.restart === "auto") setInterval(() => void restartSoon(), 5_000);
// Sent when it changes, once a second at most, and every 25 seconds as a sign
// of life.
function tickSoon() {
  if (due || !key) return;
  due = setTimeout(async () => {
    due = null;
    const now = JSON.stringify(tick());
    if (now === sent && Date.now() - lastTick < 24_000) return;
    lastTick = Date.now();
    try {
      const answer = await fetch(`${site}/direct/ping`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key.key}` },
        body: now,
      });
      if (answer.status === 401) {
        console.error("The site no longer knows this PC. Connect it again from the page of Keel.");
        key = null;
        keep("key.json", null);
      }
      sent = answer.status === 200 ? now : "";
      const told = answer.status === 200 ? await answer.json().catch(() => ({})) : {};
      if (typeof told.renew === "string") void renew(told.renew);
      if (Array.isArray(told.stacks)) toldStacks(told.stacks);
    } catch {
      sent = "";
    }
    set("site", { on: sent !== "", account: key?.account ?? null });
  }, 1000);
}
setInterval(tickSoon, 25_000);

// ---- the token watch (owner 12-23 20:34: "all the features of my token watch there"): every session of the last 5 hours
// on this PC, read every 5 s; a seat is named by its seat. Numbers and names only (pc/watch.mjs). The limits are read
// with the Claude login of this PC, unless the config says "limits": false.
const watcher = createWatch({ home: homedir(), named: (sid) => [...seats.values()].find((one) => one.session === sid)?.seat ?? "" });
const limitsNow = { rows: [], at: 0, note: config.limits === false ? "turned off in the config of this PC" : "not read yet", hist: [] };
let watchSteps = 0, ledgerSlot = Math.floor(Date.now() / 300_000);
function watchStep() {
    const now = Date.now();
    if (watchSteps++ % 3 === 0) watcher.scan(now);
    watcher.read();
    const snap = watcher.snap(now, readProcs(homedir()));
    set("watch", { ...snap, limits: { rows: limitsNow.rows.filter((x) => !x.reset || x.reset > now / 1000), at: limitsNow.at, note: limitsNow.note } });
    // The ledger of the one-click docs (pc/ledger.mjs): once each 5 minutes, a row for each session that moved. On the PC only.
    if (Math.floor(now / 300_000) !== ledgerSlot) {
      ledgerSlot = Math.floor(now / 300_000);
      try { keepLedger(home, ledgerRows(snap, of("worker:"))); } catch (error) { console.log("The ledger was not kept: " + error.message); }
    }
    if (config.limits !== false) void askLimits(limitsNow, homedir(), now / 1000);
}

// ---- the server on localhost
const ui = readFileSync(join(import.meta.dirname, "window.html"));
const docsPage = readFileSync(join(import.meta.dirname, "docs.html"));
const here = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
const bodyOf = async (req, most = 1 << 20) => {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > most) throw new Error("Too long.");
  }
  return JSON.parse(text || "{}");
};
const ask = async (path, body) => {
  const answer = await fetch(`${site}/direct/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const got = await answer.json();
  if (answer.status !== 200) throw new Error(got.error);
  return got;
};
let asks = 0;
function keepHandler(name, text) {
  if (typeof text !== "string" || /[\x00\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) throw new Error("A handler must be plain text.");
  const plain = String(name ?? "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+|[.-]+$/g, "").slice(0, 80);
  if (!plain) throw new Error("A handed handler has no name.");
  const dir = join(home, "handlers");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, `${plain}.md`);
  writeFileSync(`${file}.next`, text, { mode: 0o600 });
  renameSync(`${file}.next`, file);
  return file;
}
function seatOf(worker, living = true) {
  if (!config.type) throw new Error("Prompts are turned off in the config of Direct Connection on this PC.");
  // A seat of the config, or any worker living in a window of this PC.
  const own = config.seats.find(({ seat }) => seat === String(worker)) ?? (living && seats.has(String(worker)) ? { seat: String(worker), role: "" } : null);
  if (!own) throw new Error(`${worker} is not a seat of this build.`);
  return own;
}
const posts = {
  type: async ({ worker, text, key: one }) => {
    const got = await type(String(worker), text, one, (asks += 1));
    if (!got.ok) throw new Error(got.error);
    return got;
  },
  earlier: async ({ worker }) => {
    if (headless.has(worker)) return { lines: headless.get(worker).lines };
    if (!inWindow(worker)) throw new Error(`No living worker named ${worker}.`);
    const out = await tmux("capture-pane", "-p", "-e", "-S", "-1500", "-E", "-1", "-t", `=${worker}:`);
    return { lines: out.replace(/\n+$/, "").split("\n") };
  },
  seen: ({ signal }) => {
    const own = things.get(`signal:${signal}`);
    if (own) {
      saw(signal, own.n);
      set(`signal:${signal}`, { ...own, fresh: 0 });
    }
    return {};
  },
  // Clearing a seat and starting one type at the machine: the switch of the
  // prompts holds them too, and only a seat of this build is reached.
  // A handler handed as text (by the Helm, read from Arch in the user's browser) is kept in a file here, for the user
  // alone, and that file is handed with the same one line.
  clear: async ({ worker, handler, name, text }) => {
    const own = seatOf(worker);
    if (text !== undefined) handler = keepHandler(name, text);
    if (!own.cli || own.cli === "claude") return clear(String(worker), handler, homedir());
    return clearOther(own.seat, handler, { from: homedir(), words: clis[own.cli]?.clear ?? "/clear", busy: things.get(`worker:${own.seat}`)?.status === "busy" });
  },
  // Restart by hand: "continue", to a worker stopped by a limit, a lost line or an error.
  restart: async ({ worker }) => {
    const own = seatOf(worker), one = things.get(`worker:${own.seat}`);
    if (!one || !isStopped(one)) throw new Error(`${own.seat} is not stopped.`);
    return restart(own.seat, { claude: isClaude(own), busy: one.status === "busy" });
  },
  // Stop: its turn ended and its CLI's process ended, in the seat's own window; Start opens it again.
  stop: async ({ worker }) => {
    const own = seatOf(worker), one = things.get(`worker:${own.seat}`);
    if (!one?.pid) throw new Error(`${own.seat} is not running.`);
    const done = await stop(own.seat, one.pid);
    await readSessions();
    await readOthers();
    return done;
  },
  // A seat of another CLI starts with its own command: the seat's, else its CLI's ("{model}" is the seat's model).
  start: async ({ worker }) => {
    // Start is still for a seat of the config, which says how it starts (for any stack: step 3 of the design).
    const { model, effort, cli, start: command } = seatOf(worker, false);
    if (!cli || cli === "claude") return start(String(worker), { command: config.start, model, effort });
    return start(String(worker), { command: command ?? clis[cli]?.start ?? [clis[cli]?.run?.[0] ?? cli], model, claude: false });
  },
  // <docs> The one-click docs (e2) are the LOADED stack's (owner 12-25 11:07: "the same with docs ... all the docs,
  // workers, handlers displayed and served should be for that build stack"). BOT WORDS: the docs window asks with the
  // stack it was opened with; every log is built here from what the Helm handed for THAT stack (its records in Arch, read
  // with the visitor's own sign-in; the repository Arch names for it; the workers filed under it), from the checkout of
  // that repository on this PC, and from the ledger rows of that stack's workers. Nothing of it goes to the site, and
  // nothing here reads a build, a repository or an Arch login named in the PC's config. A stack never handed here has
  // no docs yet, and is shown no other stack's.
  docs: async ({ stack } = {}) => (await docsOf(stack)).docs,
  // What the Helm hands to the docs window (e4), kept here a stack apart; a hand that names no stack is kept nowhere.
  docshanded: (body) => {
    const clean = cleanStack(body);
    if (clean) keep(`docs-${clean.stack.id}.json`, clean);
    if (clean) void countLogs();
    return {};
  },
  // The Audit pack of a run (e3) of that stack: made and sealed here with this PC's seal key, saved by the docs window.
  pack: async ({ stack, run }) => {
    const { docs, dir, commits } = await docsOf(stack);
    const r = docs.runs.find((x) => x.id === String(run));
    if (!r) throw new Error(`No run ${run} in the docs of this PC.`);
    return seal(packOf(docs, r.id, dir ? readDiffs(dir, commits, r) : [], new Date().toISOString()), sealKey(home));
  },
  // </docs>
  who: ({ code }) => ask("who", { code }),
  pair: async ({ code }) => {
    key = await ask("pair", { code, pc: hostname() });
    keep("key.json", key);
    sent = "";
    tickSoon();
    return { account: key.account };
  },
};
// <docs> The docs of one stack: what was handed for it, its checkout on this PC, its own workers' rows of the ledger.
// A stack the site loadedStacks in the answer to a tick (a page of the account loaded it: id, title, the repository's name) and
// that no window handed yet is known by that much: its repository's logs and its workers' rows, no Arch record.
const looked = new Map(); // a stack and its repository -> the checkout found among the sessions' folders, and when
let ran = { at: 0, list: [] }; // the folders the sessions of this PC ran in and the checkouts beside them, read once in half a minute
const loadedStacks = new Map(); // the id of a stack the site loadedStacks -> { stack: { id, title }, code: { repo, root: "" } }
const STACK_ID = /^[A-Za-z0-9_-]{1,80}$/;
function whereOf(stack) {
  const now = Date.now(), id = STACK_ID.test(String(stack ?? "")) ? String(stack) : "";
  const handed = id ? kept(`docs-${id}.json`, null) ?? (loadedStacks.has(id) ? { ...loadedStacks.get(id), arch: null, workers: [], turns: [], said: null } : null) : null;
  const titles = new Set(handed ? [handed.stack.title, handed.stack.id] : []), names = new Set(handed?.workers ?? []);
  // The folders its workers run in now (a worker signed in to it, or one the page files under it).
  const folders = handed ? of("worker:").filter((w) => w.pid && (titles.has(w.stack) || names.has(w.worker))).map((w) => { try { return readlinkSync(`/proc/${w.pid}/cwd`); } catch { return ""; } }) : [];
  // Arch's folder and the workers' first; then, looked for at most once a minute a stack, every folder a session of
  // this PC ran in and the checkouts beside those (a stack with a connected repository and no worker running: B92).
  let dir = handed ? checkoutOf(handed.code, folders) : null;
  if (handed && !dir && handed.code?.repo && handed.code.repo !== handed.code.root) {
    const key = `${id} ${handed.code.repo}`, was = looked.get(key);
    if (was && (was.dir ? existsSync(was.dir) : now - was.at < 60_000)) dir = was.dir;
    else {
      if (now - ran.at > 30_000) {
        const list = sessionFolders(homedir());
        ran = { at: now, list: [...list, ...besideOf(list)] };
      }
      looked.set(key, { dir: (dir = checkoutOf({ repo: handed.code.repo, root: "" }, ran.list)), at: now });
    }
  }
  return { id, handed, titles, names, dir };
}
async function docsOf(stack) {
  const now = new Date(), { id, handed, titles, names, dir } = whereOf(stack);
  const repo = dir ? readRepo(dir) : { sheets: [], contra: [], commits: [] };
  // Keel's live turns of this stack, handed by the Helm, stand over the ones committed to its repository.
  const sheets = [...new Map([...repo.sheets, ...(handed?.turns ?? [])].map((s) => [s.turn, s])).values()];
  const first = sheets.flatMap((s) => s.tasks.map((t) => t.ticked)).filter(Boolean).sort()[0];
  const back = new Date(now - 31 * 86_400_000).toISOString();
  // A row kept since 12-25 names the stack its worker was signed in to; an older one is of the workers the page files here.
  const ledger = handed ? readLedger(home, first && first < back ? first : back, "9999-12-31T00:00:00Z").filter((r) => (r.stack ? titles.has(r.stack) : names.has(r.worker))) : [];
  const link = handed ? `${site}/arch/#stack=${encodeURIComponent(id)}` : "";
  const logs = logsOf({ ...repo, sheets, ledger, arch: handed?.arch ? { ...handed.arch, stack: handed.stack.title, link } : null, said: handed?.said ?? null, checkout: dir ? basename(dir) : "" }, now.toISOString());
  return { docs: { ...logs, link, stack: handed ? { id, name: handed.stack.title, rev: handed.arch?.rev ?? null, link } : null, checkout: dir ? basename(dir) : "", site }, dir, commits: repo.commits };
}
// The stacks the pages of the account loaded, as the site names them in the answer to this PC's own tick (the PC calls
// the site; nothing comes here unasked): each one's own logs are counted for the tick, now and once a minute.
function toldStacks(list) {
  const before = JSON.stringify([...loadedStacks]);
  for (const one of list.slice(-12)) {
    if (!one || !STACK_ID.test(String(one.id ?? "")) || typeof one.title !== "string" || !one.title || one.title.length > 200) continue;
    const repo = typeof one.repo === "string" && /^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(one.repo) ? one.repo : "";
    loadedStacks.delete(one.id);
    loadedStacks.set(one.id, { stack: { id: one.id, title: one.title }, code: { repo, root: "" } });
  }
  for (const id of [...loadedStacks.keys()].slice(0, -12)) loadedStacks.delete(id);
  if (JSON.stringify([...loadedStacks]) !== before || !things.has("logs")) countLogs();
}
function countLogs() {
  const out = {};
  for (const id of loadedStacks.keys()) {
    try {
      const { handed, dir } = whereOf(id);
      out[id] = countsOf(logsOf({ contra: dir ? readRepo(dir, {}, true).contra : [], said: handed?.said ?? null, checkout: dir ? basename(dir) : "" }));
    } catch {
      out[id] = {};
    }
  }
  set("logs", out);
}
setInterval(countLogs, 60_000).unref();
// </docs>
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const answer = (status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  // Only this machine, by its own name, and a call that changes something only
  // from a page that was served here: no page of the web can type to a worker.
  if (!here.has(req.headers.host)) return answer(403, { error: "Not here." });
  if (req.method === "POST") {
    if (req.headers.origin !== `http://${req.headers.host}`) return answer(403, { error: "Not from there." });
    const run = Object.hasOwn(posts, url.pathname.slice(5)) && url.pathname.startsWith("/api/") ? posts[url.pathname.slice(5)] : null;
    if (!run) return answer(404, { error: "Not found." });
    try {
      return answer(200, await run(await bodyOf(req, url.pathname === "/api/docshanded" ? 64 << 20 : 1 << 20)));
    } catch (error) {
      return answer(409, { error: error.message });
    }
  }
  if (url.pathname === "/api/stream") {
    if (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin") return answer(403, { error: "Not from there." });
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
    const worker = url.searchParams.get("worker");
    const one = { res, worker };
    open_.add(one);
    res.write(`event: set\ndata: ${JSON.stringify([...things])}\n\n`);
    if (worker) watchWorker(worker);
    res.on("close", () => {
      open_.delete(one);
      if (worker && ![...open_].some((other) => other.worker === worker)) unwatch(worker);
    });
    return;
  }
  res.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'",
  });
  res.end(url.pathname === "/docs" ? docsPage : ui);
});

// ---- the start
async function main() {
    // The site of this PC: the one origin a window here takes a handed handler from.
    set("build", { name: config.build, since: config.since, type: config.type, site });
    watchStep();
    setInterval(watchStep, 5000);
    set("seats", config.seats.map(({ seat, role }) => ({ seat, role })));
    for (const [key, log] of Object.entries(config.logs)) {
        if (log.path && existsSync(dirname(log.path))) {
            onChange(log.path, () => readSignal(key, log));
        }
        else
            readSignal(key, log);
    }
    if (config.repo) onChange(join(config.repo, ".git", "logs", "HEAD"), readGit);
    mkdirSync(sessions, { recursive: true });
    await readSessions();
    let soon;
    watch(sessions, () => {
        clearTimeout(soon);
        soon = setTimeout(() => void readSessions(), 60);
    });
    readSockets();
    // The logs a seat of another CLI owned before, for its tokens in all; then its worker, on a clock.
    for (const { seat, cli } of otherSeats) for (const path of owned[seat] ?? []) if (clis[cli]?.read) feedLog(cli, path, null);
    void readOthers();
    if (otherSeats.length) setInterval(() => void readOthers(), 1000);
    watch(sockets, () => setTimeout(readSockets, 100));
    if (config.arch) {
        void readArch();
        setInterval(() => void readArch(), 30_000);
    }
    server.listen(port, "127.0.0.1", () => {
        console.log(`Direct Connection is on: http://localhost:${port}/`);
        console.log(key ? `Connected to ${key.account} on ${site}.` : `Not connected yet: sign in on ${site}/keel/ and press Connect this PC.`);
    });
    tickSoon();
    // The logs of the build so far, for the tokens of each worker, a file at a
    // time so that the rest goes on; and then each as it grows. Every folder is
    // watched, also one with no log yet, and one Claude Code makes later (at the
    // first prompt of a seat begun in a new folder).
    mkdirSync(transcripts, { recursive: true });
    watch(transcripts, (_event, name) => {
        const at = join(transcripts, name ?? "");
        if (name && statSync(at, { throwIfNoEntry: false })?.isDirectory())
            void readFolder(at);
    });
    for (const folder of readdirSync(transcripts)) {
        if (statSync(join(transcripts, folder), { throwIfNoEntry: false })?.isDirectory())
            await readFolder(join(transcripts, folder));
    }
    putTokens();
}
const folders = new Set();
async function readFolder(at) {
    if (folders.has(at))
        return;
    folders.add(at);
    try {
        watch(at, (_event, name) => {
            if (!name?.endsWith(".jsonl"))
                return;
            const path = join(at, name);
            const live = liveOf(path);
            if (!live && !logs.has(path))
                return;
            readLog(path);
            if (live)
                putSeat(live);
            tokensSoon();
        });
    }
    catch {
        folders.delete(at); // gone meanwhile
        return;
    }
    const since = Date.parse(config.since);
    for (const name of readdirSync(at).filter((name) => name.endsWith(".jsonl") && (statSync(join(at, name), { throwIfNoEntry: false })?.mtimeMs ?? 0) >= since)) {
        if (!liveOf(join(at, name)) && !(await named(join(at, name))))
            continue;
        readLog(join(at, name));
        const live = liveOf(join(at, name));
        if (live)
            putSeat(live);
        tokensSoon();
        await new Promise((done) => setImmediate(done));
    }
}
// Whether a log is of a seat of the build, by the name near its start.
async function named(path) {
    const lines = createInterface({ input: createReadStream(path) });
    let n = 0;
    let found = false;
    for await (const line of lines) {
        const title = /"type":"custom-title","customTitle":"([^"]+)"/.exec(line);
        if (title && (roleOf.has(title[1]) || nameIs.has(title[1])))
            found = true;
        n += 1;
        if (title || n > 200)
            break;
    }
    lines.close();
    return found;
}
void main();
