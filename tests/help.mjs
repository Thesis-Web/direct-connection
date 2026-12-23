// What the tests share: a child process that is ended with the test, a free
// port, and a call that gives the status, the body and the headers.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";

export const root = join(import.meta.dirname, "..");
export const folder = () => mkdtempSync(join(tmpdir(), "direct-test-"));
export const freePort = () =>
  new Promise((done) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => done(port));
    });
  });
export async function call(url, { method = "GET", body, headers = {} } = {}) {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text, headers: res.headers };
}
// Starts a part (a path in the repo, or a whole path) and waits until it answers on its port.
export async function run(t, file, args, env, port) {
  const child = spawn(process.execPath, [isAbsolute(file) ? file : join(root, file), ...args], { env: { ...process.env, ...env }, stdio: "pipe" });
  let said = "";
  child.stdout.on("data", (chunk) => (said += chunk));
  child.stderr.on("data", (chunk) => (said += chunk));
  t.after(() => child.kill());
  for (let i = 0; i < 100; i += 1) {
    try {
      await fetch(`http://127.0.0.1:${port}/`);
      return child;
    } catch {
      await new Promise((done) => setTimeout(done, 50));
    }
  }
  throw new Error(`${file} did not start: ${said}`);
}
