// Direct Connection, the half on the site: a small server that takes the tick
// of a user's machine and hands it to that user's open pages. It holds the last
// tick of each account in memory, and on disk nothing but the hash of the key
// of each connected PC and the Keel stacks of each account (a name, and the
// Arch stack each is connected to). No screen, prompt, log or verdict comes here. A PC is
// told one thing, in the answer to its tick: the version to renew to, when a
// page of the account was loaded and asked for it.
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { codeOf as pcCodeOf, versionOf } from "./pc/version.mjs";

const env = process.env;
const port = Number(env.DIRECT_PORT || 8798);
const keel = env.DIRECT_KEEL || "http://127.0.0.1:8795";
const data = env.DIRECT_DATA || "/home/deploy/direct/data";
mkdirSync(data, { recursive: true, mode: 0o700 });
const load = (name) => readFileSync(join(import.meta.dirname, name));
const files = {
  "/direct/keel": [load("web/keel.html"), "text/html; charset=utf-8"],
  "/direct/nebula.jpg": [load("web/nebula.jpg"), "image/jpeg"],
  "/direct/direct-connection.tgz": [load("direct-connection.tgz"), "application/gzip"],
};
const hash = (text) => createHash("sha256").update(text).digest("hex");
// The version of the half on the PC that is handed out, and the release of the site: a hash of this file and of all it
// serves. A page that sees the release change says "Site updated · refresh your browser".
const pcVersion = versionOf(pcCodeOf(join(import.meta.dirname, "pc")));
const release = hash([load("server.mjs"), ...Object.values(files).map(([body]) => body)].map(hash).join()).slice(0, 16);
const secret = () => randomBytes(32).toString("base64url");
const keysFile = join(data, "keys.json");
let keys = {};
try {
  keys = JSON.parse(readFileSync(keysFile, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
function keepKeys() {
  writeFileSync(`${keysFile}.next`, JSON.stringify(keys, null, 1), { mode: 0o600 });
  renameSync(`${keysFile}.next`, keysFile);
}
// The Keel stacks of each account (JOB-PROJECTS part 2, owner 12-23): a name, and the Arch stack it is connected to or
// none. An account -> [{ id, name, arch, at }].
const stacksFile = join(data, "stacks.json");
let keelStacks = {};
try {
  keelStacks = JSON.parse(readFileSync(stacksFile, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
function keepStacks() {
  writeFileSync(`${stacksFile}.next`, JSON.stringify(keelStacks, null, 1), { mode: 0o600 });
  renameSync(`${stacksFile}.next`, stacksFile);
}
const stacksOf = (account) => (Object.hasOwn(keelStacks, account) ? keelStacks[account] : (keelStacks[account] = []));
const shown = (list) => ({ stacks: list.map(({ id, name, arch }) => ({ id, name, arch })) });
// The layout of Keel's page for each account (owner 12-23: "storing the setup on the parents direct connection"):
// which handler is in each of the eight places, whether the Arch tab shows and whether the Helm is plugged in. Nothing
// else is kept with it.
const layoutsFile = join(data, "layouts.json");
let layouts = {};
try {
  layouts = JSON.parse(readFileSync(layoutsFile, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
function keepLayouts() {
  writeFileSync(`${layoutsFile}.next`, JSON.stringify(layouts, null, 1), { mode: 0o600 });
  renameSync(`${layoutsFile}.next`, layoutsFile);
}

class Refused extends Error {
  constructor(status, text) {
    super(text);
    this.status = status;
  }
}
const sessions = new Map(); // the cookie of a browser -> { token, account }
const codes = new Map(); // a one-time code to connect a PC -> { account, until }
const lines = new Map(); // an account -> { v, tick, on, off, waits, renew }
function lineOf(account) {
  if (!lines.has(account)) lines.set(account, { v: 1, tick: null, on: false, off: null, waits: new Set(), renew: false });
  return lines.get(account);
}
function moved(line) {
  line.v += 1;
  for (const wait of [...line.waits]) wait();
}

// Whether Keel knows a token as the owner's of an account, asked of Keel.
async function accountOf(token) {
  if (typeof token !== "string" || !/^[\w-]{20,100}$/.test(token)) throw new Refused(401, "Sign in.");
  const answer = await fetch(`${keel}/keel/api/settings`, { headers: { authorization: `Bearer ${token}` } }).catch(() => {
    throw new Refused(502, "Keel does not answer.");
  });
  if (answer.status === 403) throw new Refused(403, "This page is for the owner of the account.");
  if (answer.status !== 200) throw new Refused(401, "Sign in.");
  const account = (await answer.json()).signIns[0]?.account;
  if (!account) throw new Refused(401, "Sign in.");
  return account;
}
const cookieOf = (req) => /(?:^|;\s*)direct=([\w-]+)/.exec(req.headers.cookie ?? "")?.[1] ?? "";
function sessionOf(req) {
  const session = sessions.get(cookieOf(req));
  if (!session) throw new Refused(401, "Sign in.");
  return session;
}
function setCookie(req, res, value) {
  const here = /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host ?? "");
  res.setHeader("set-cookie", `direct=${value}; Path=/direct/; HttpOnly; SameSite=Strict${here ? "" : "; Secure"}${value ? "" : "; Max-Age=0"}`);
}
function codeOf(code) {
  const own = codes.get(String(code));
  if (!own || own.until < Date.now()) throw new Refused(410, "That code is used or too old. Press Connect this PC again.");
  return own;
}

// The Arch stack a Keel stack is to be connected to: an id as Arch makes them, or none; not one connected already.
function archOf(list, arch, self) {
  if (arch === undefined || arch === null) return null;
  if (typeof arch !== "string" || !/^[\w-]{1,100}$/.test(arch)) throw new Refused(400, "That is not the id of an Arch stack.");
  const taken = list.find((s) => s.arch === arch && s !== self);
  if (taken) throw new Refused(409, `That Arch stack is connected to your Keel stack ${taken.name} already.`);
  return arch;
}

const routes = {
  "POST /direct/in": async ({ req, res, body }) => {
    const account = await accountOf(body.token);
    const id = secret();
    sessions.set(id, { token: body.token, account });
    setCookie(req, res, id);
    return { account };
  },
  "POST /direct/resume": async ({ req }) => {
    const id = cookieOf(req);
    const own = sessions.get(id);
    if (!own) return {};
    try {
      await accountOf(own.token);
    } catch (error) {
      if (error.status !== 502) sessions.delete(id);
      return {};
    }
    return own;
  },
  // One sign-out for the whole site (owner 12-24): any page asks this; Keel is told to forget the token as well.
  "POST /direct/out": async ({ req, res }) => {
    const id = cookieOf(req);
    const own = sessions.get(id);
    sessions.delete(id);
    setCookie(req, res, "");
    if (own) await fetch(`${keel}/keel/api/logout`, { method: "POST", headers: { authorization: `Bearer ${own.token}`, "content-type": "application/json" }, body: "{}" }).catch(() => {});
    return {};
  },
  // The page: the tick, as soon as it differs from the one the page has.
  "GET /direct/ticks": ({ req, res, url }) => {
    const { account } = sessionOf(req);
    const line = lineOf(account);
    const paired = Object.values(keys).some((one) => one.account === account);
    const now = () => ({ v: line.v, on: line.on, tick: line.tick, paired, site: release, pc: pcVersion });
    if (Number(url.searchParams.get("after")) !== line.v) return now();
    return new Promise((done) => {
      const end = () => {
        line.waits.delete(end);
        clearTimeout(clock);
        done(now());
      };
      const clock = setTimeout(end, 50_000);
      line.waits.add(end);
      res.on("close", end);
    });
  },
  // A load of the page: the PC is to come to the version handed out here, told in the answer to its next tick.
  "POST /direct/refresh": ({ req }) => {
    lineOf(sessionOf(req).account).renew = true;
    return {};
  },
  // A page loaded a stack (owner 12-25: "if I switch builds the site should switch the data to the new active build
  // stack"): its id, its title and the NAME of its repository (owner/name, never a folder) are kept in memory for the
  // account, the newest twelve, and handed to its PC, which finds its own checkout of that repository and counts the
  // build's own logs there.
  "POST /direct/loaded": ({ req, body }) => {
    const line = lineOf(sessionOf(req).account), { id, title, repo } = body;
    const plain = (x, n) => typeof x === "string" && x.length <= n && !/[\p{Cc}]/u.test(x);
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(id) || !plain(title, 200) || !title || !plain(repo, 201) || !/^(?:[\w.-]{1,100}\/[\w.-]{1,100})?$/.test(repo)) throw new Refused(400, "A loaded stack is its id, its title and the name of its repository.");
    line.loaded = [...(line.loaded ?? []).filter((s) => s.id !== id), { id, title, repo }].slice(-12);
    return {};
  },
  "POST /direct/code": ({ req }) => {
    const { account } = sessionOf(req);
    for (const [code, own] of codes) if (own.until < Date.now()) codes.delete(code);
    const code = secret();
    codes.set(code, { account, until: Date.now() + 10 * 60_000 });
    return { code };
  },
  "POST /direct/who": ({ body }) => ({ account: codeOf(body.code).account }),
  "POST /direct/pair": ({ body }) => {
    const { account } = codeOf(body.code);
    codes.delete(body.code);
    const key = secret();
    keys[hash(key)] = { account, pc: String(body.pc ?? "").slice(0, 80), at: new Date().toISOString() };
    keepKeys();
    moved(lineOf(account));
    return { key, account };
  },
  // Every PC of the account is forgotten, and each must be connected again.
  "POST /direct/forget": ({ req }) => {
    const { account } = sessionOf(req);
    for (const [id, own] of Object.entries(keys)) if (own.account === account) delete keys[id];
    keepKeys();
    const line = lineOf(account);
    clearTimeout(line.off);
    Object.assign(line, { on: false, tick: null });
    moved(line);
    return {};
  },
  // Keel stacks: the account's list; a new one (connected at once when it is made beside a new Arch stack); connected
  // to an Arch stack, or no longer. One Arch stack is connected to one Keel stack of an account at most.
  "GET /direct/stacks": ({ req }) => shown(stacksOf(sessionOf(req).account)),
  "POST /direct/stacks": ({ req, body }) => {
    const list = stacksOf(sessionOf(req).account);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 80 || /[\p{Cc}]/u.test(name)) throw new Refused(400, "Give the stack a name of 1 to 80 letters, on one line.");
    if (list.some((s) => s.name.toLowerCase() === name.toLowerCase())) throw new Refused(409, `You have a Keel stack named ${name} already.`);
    const arch = archOf(list, body.arch, null);
    const stack = { id: `k-${randomBytes(9).toString("base64url")}`, name, arch, at: new Date().toISOString() };
    list.push(stack);
    keepStacks();
    return { stack: { id: stack.id, name, arch }, ...shown(list) };
  },
  "POST /direct/stacks/connect": ({ req, body }) => {
    const list = stacksOf(sessionOf(req).account);
    const stack = list.find((s) => s.id === body.id);
    if (!stack) throw new Refused(404, "No such Keel stack.");
    stack.arch = archOf(list, body.arch, stack);
    keepStacks();
    return shown(list);
  },
  "GET /direct/layout": ({ req }) => {
    const { account } = sessionOf(req);
    return { layout: Object.hasOwn(layouts, account) ? layouts[account] : null };
  },
  "POST /direct/layout": ({ req, body }) => {
    const { account } = sessionOf(req);
    const next = {};
    if (body.slots !== undefined) {
      const fine = Array.isArray(body.slots) && body.slots.length <= 8 && body.slots.every((r) => typeof r === "string" && r.length <= 40 && !/[\p{Cc}]/u.test(r));
      if (!fine) throw new Refused(400, "A layout is up to eight handler names of up to 40 letters.");
      next.slots = body.slots;
    }
    // The choice of panels for each stack (owner 12-24: the page serves any stack): the id of a stack -> its places.
    if (body.per !== undefined) {
      const places = (list) => Array.isArray(list) && list.length <= 8 && list.every((r) => typeof r === "string" && r.length <= 40 && !/[\p{Cc}]/u.test(r));
      const fine = body.per && typeof body.per === "object" && !Array.isArray(body.per) && Object.keys(body.per).length <= 200 && Object.entries(body.per).every(([id, list]) => /^[\w-]{0,100}$/.test(id) && places(list));
      if (!fine) throw new Refused(400, "The panels of each stack are up to eight handler names of up to 40 letters.");
      next.per = Object.fromEntries(Object.entries(body.per));
    }
    if (body.archTab !== undefined) {
      if (typeof body.archTab !== "boolean") throw new Refused(400, "Whether the Arch tab shows is yes or no.");
      next.archTab = body.archTab;
    }
    if (body.helmTab !== undefined) {
      if (typeof body.helmTab !== "boolean") throw new Refused(400, "Whether the Helm is plugged in is yes or no.");
      next.helmTab = body.helmTab;
    }
    layouts[account] = next;
    keepLayouts();
    return {};
  },
  // The PC: its tick.
  "POST /direct/ping": ({ req, body }) => {
    const own = keys[hash((req.headers.authorization ?? "").slice(7))];
    if (!own) throw new Refused(401, "This PC is not connected.");
    const line = lineOf(own.account);
    clearTimeout(line.off);
    line.off = setTimeout(() => {
      line.on = false;
      moved(line);
    }, 60_000);
    if (!line.on || JSON.stringify(line.tick) !== JSON.stringify(body)) {
      line.on = true;
      line.tick = body;
      moved(line);
    }
    // The stacks the pages of the account loaded go down in the answer (the PC calls the site, never the other way).
    const told = line.loaded?.length ? { stacks: line.loaded } : {};
    if (!line.renew) return told;
    line.renew = false;
    return { ...told, renew: pcVersion };
  },
};

async function bodyOf(req) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 64_000) throw new Refused(413, "Too long.");
  }
  try {
    const body = JSON.parse(text || "{}");
    return body && typeof body === "object" ? body : {};
  } catch {
    throw new Refused(400, "Send JSON.");
  }
}
createServer(async (req, res) => {
  const url = new URL(req.url, "http://direct");
  const answer = (status, body) => {
    if (res.destroyed) return;
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };
  const file = req.method === "GET" || req.method === "HEAD" ? files[url.pathname] : undefined;
  if (file) {
    res.writeHead(200, { "content-type": file[1], "cache-control": "no-cache", "x-frame-options": "DENY", "x-content-type-options": "nosniff" });
    return res.end(req.method === "HEAD" ? undefined : file[0]);
  }
  const name = `${req.method} ${url.pathname}`;
  if (!Object.hasOwn(routes, name)) return answer(404, { error: "Not found." });
  try {
    const body = req.method === "POST" ? await bodyOf(req) : {};
    answer(200, await routes[name]({ req, res, url, body }));
  } catch (error) {
    if (!(error instanceof Refused)) console.error(name, error.message);
    answer(error.status ?? 500, { error: error.status ? error.message : "Something went wrong here." });
  }
}).listen(port, "127.0.0.1", () => console.log(`Direct Connection listens on 127.0.0.1 port ${port}`));
