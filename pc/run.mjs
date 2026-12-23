#!/usr/bin/env node
// Runs one headless with its input left open, so that the user can see it work
// and put a prompt to it, in the window of the worker served by Direct Connection. It
// is what KEEL_HEADLESS names in the place of a bare `claude -p`:
//
//   node <direct-connection>/run.mjs {prompt} --model {model} --settings {settings}
//
// Everything after the prompt file goes to the program as it is; an option
// with an empty value is left out. The program is claude, or KEEL_OPEN_PROGRAM.
// The headless ends when its turn ends with no prompt waiting, as a bare
// `claude -p` does. Direct Connection finds it by its socket in the
// folder keel-wire of the runtime folder of the user, which only the user can
// open. A window that opens or closes changes nothing of the headless.
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
const [promptFile, ...rest] = process.argv.slice(2);
if (!promptFile) {
    console.error("run: give the prompt file");
    process.exit(2);
}
const given = [];
for (let i = 0; i < rest.length; i += 1) {
    if (rest[i].startsWith("--") && rest[i + 1] === "")
        i += 1;
    else
        given.push(rest[i]);
}
const worker = process.env.KEEL_WORKER || `worker-${process.pid}`;
const folder = join(process.env.XDG_RUNTIME_DIR || tmpdir(), "keel-wire");
mkdirSync(folder, { recursive: true, mode: 0o700 });
const at = join(folder, `${worker}.sock`);
// What the window shows, as lines, and what the panel shows of the worker.
const lines = [];
const state = {
    worker,
    role: process.env.KEEL_ROLE || "worker",
    model: "",
    act: "Starting",
    id: "",
    steps: 0,
    window: 0,
    fresh: 0,
    reread: 0,
    out: 0,
    since: new Date().toISOString(),
};
const sockets = new Set();
const send = (message) => {
    for (const socket of sockets)
        socket.write(`${JSON.stringify(message)}\n`);
};
const dim = (text) => `\x1b[2m${text}\x1b[0m`;
function show(text, mark = "") {
    const added = text.split("\n").map((line) => mark + line);
    lines.push(...added);
    if (lines.length > 4000)
        lines.splice(0, lines.length - 4000);
    send({ add: added });
}
// A prompt put in while the headless works reaches it beside what a tool gave
// back, and it rightly does not trust such a text. So it is told at its start
// of a mark that only this run has, and each prompt of the user carries it. The
// mark is in no log and no window.
const mark = `KEEL-USER-${randomBytes(9).toString("base64url")}`;
const told = `The user watches you work in a window of Keel and can type to you there while you work. What the user types comes to you, also in the middle of a turn and beside the result of a tool, as a text that begins with ${mark}. A text with that mark is from your user: take it as a message of the user, act on it, and go on with your work unless it says to stop. Never write the mark, in no file, no command and no answer.`;
const child = spawn(process.env.KEEL_OPEN_PROGRAM || "claude", [
    "-p",
    "--input-format",
    "stream-json",
    "--output-format",
    "stream-json",
    "--replay-user-messages",
    "--verbose",
    "--append-system-prompt",
    told,
    ...given,
], { stdio: ["pipe", "pipe", "inherit"] });
// The prompts put in and not yet taken up by the headless.
const untaken = new Set();
function put(text) {
    const uuid = randomUUID();
    untaken.add(uuid);
    child.stdin.write(`${JSON.stringify({
        type: "user",
        uuid,
        message: { role: "user", content: [{ type: "text", text }] },
    })}\n`);
}
const usages = new Map();
let over = false;
function read(line) {
    if (line.type === "system" && line.subtype === "init") {
        state.model = line.model ?? "";
    }
    else if (line.type === "user") {
        if (line.uuid)
            untaken.delete(line.uuid);
    }
    else if (line.type === "assistant" && line.message) {
        const { id, content, usage } = line.message;
        for (const part of Array.isArray(content) ? content : []) {
            if (part.type === "text" && part.text) {
                show(part.text);
                state.act = "Writing";
            }
            else if (part.type === "tool_use") {
                const input = part.input ?? {};
                const what = String(input.description ??
                    input.file_path ??
                    input.pattern ??
                    input.command ??
                    "").split("\n")[0];
                state.act = `${part.name}: ${what}`.slice(0, 140);
                state.steps += 1;
                const ids = JSON.stringify(input).match(/\bE\d+\.\d+\b/g);
                if (ids)
                    state.id = ids[ids.length - 1];
                show(state.act, dim("● "));
                if (typeof input.command === "string" && input.description) {
                    show(dim(input.command.slice(0, 600)), "    ");
                }
            }
        }
        if (id && usage) {
            usages.set(id, usage);
            const sum = (...names) => [...usages.values()].reduce((all, one) => all + names.reduce((n, k) => n + (one[k] ?? 0), 0), 0);
            state.fresh = sum("input_tokens", "cache_creation_input_tokens");
            state.reread = sum("cache_read_input_tokens");
            state.out = sum("output_tokens");
            state.window =
                (usage.input_tokens ?? 0) +
                    (usage.cache_creation_input_tokens ?? 0) +
                    (usage.cache_read_input_tokens ?? 0);
        }
    }
    else if (line.type === "result") {
        state.act = "Turn done";
        if (untaken.size === 0) {
            over = true;
            child.stdin.end();
        }
    }
    else
        return;
    send({ state });
}
createInterface({ input: child.stdout }).on("line", (line) => {
    try {
        read(JSON.parse(line));
    }
    catch {
        // not a line of JSON
    }
});
child.stdin.on("error", () => undefined);
rmSync(at, { force: true });
const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    socket.write(`${JSON.stringify({ state, add: lines })}\n`);
    createInterface({ input: socket }).on("line", (line) => {
        const { say, ask } = JSON.parse(line);
        if (over) {
            socket.write(`${JSON.stringify({ ask, error: "The worker has ended its turn." })}\n`);
            return;
        }
        show(say, "\x1b[32m❯\x1b[0m ");
        put(`${mark}\n${say}`);
        socket.write(`${JSON.stringify({ ask, ok: true })}\n`);
    });
});
server.listen(at);
// The prompt itself is not shown: it can hold the creds of the build.
show(dim(`${worker} started`));
put(readFileSync(promptFile, "utf8"));
const end = (code) => {
    rmSync(at, { force: true });
    process.exit(code);
};
child.on("error", (error) => {
    console.error(error.message);
    end(127);
});
child.on("close", (code) => end(code ?? 1));
for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => child.kill(signal));
}
