// The half on the site (server.mjs): who may read the ticks, how a PC is
// connected, and what is kept.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { codeOf, unpack, versionOf } from "../pc/version.mjs";
import { call, folder, freePort, root, run } from "./help.mjs";

const OWNER = "owner-token-0123456789abcdef";
const WORKER = "worker-token-0123456789abcde";
const OTHER = "other-owner-token-0123456789ab";
// A Keel that knows three tokens: the owner's of the account acme, a worker's, and the owner's of the account bolt.
async function site(t) {
  const keelPort = await freePort();
  const outs = []; // the tokens Keel was told to forget (POST /keel/api/logout)
  const keel = createServer((req, res) => {
    const token = (req.headers.authorization ?? "").slice(7);
    if (req.method === "POST" && req.url === "/keel/api/logout") {
      outs.push(token);
      res.writeHead(200, { "content-type": "application/json" });
      return res.end('{"ok":true}');
    }
    const status = req.url !== "/keel/api/settings" ? 404 : token === OWNER || token === OTHER ? 200 : token === WORKER ? 403 : 401;
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(status === 200 ? { signIns: [{ account: token === OTHER ? "bolt" : "acme", name: "ann" }] } : { error: "no" }));
  }).listen(keelPort, "127.0.0.1");
  t.after(() => keel.close());
  const port = await freePort();
  const data = folder();
  await run(t, "server.mjs", [], { DIRECT_PORT: String(port), DIRECT_KEEL: `http://127.0.0.1:${keelPort}`, DIRECT_DATA: data }, port);
  const at = `http://127.0.0.1:${port}/direct`;
  const signIn = async (token = OWNER) => {
    const got = await call(`${at}/in`, { method: "POST", body: { token } });
    return { got, cookie: (got.headers.get("set-cookie") ?? "").split(";")[0] };
  };
  const connect = async (cookie) => {
    const { code } = (await call(`${at}/code`, { method: "POST", body: {}, headers: { cookie } })).json;
    return { code, ...(await call(`${at}/pair`, { method: "POST", body: { code, pc: "desk" } })).json };
  };
  return { at, data, signIn, connect, outs };
}
const ping = (at, key, body) => call(`${at}/ping`, { method: "POST", body, headers: { authorization: `Bearer ${key}` } });

test("the page of Keel is served, and it may not be framed", async (t) => {
  const { at } = await site(t);
  const got = await call(`${at}/keel`);
  assert.equal(got.status, 200);
  assert.match(got.headers.get("content-type"), /text\/html/);
  assert.equal(got.headers.get("x-frame-options"), "DENY");
  assert.match(got.text, /<title>Keel/);
});

test("the download is served", async (t) => {
  const { at } = await site(t);
  const got = await call(`${at}/direct-connection.tgz`);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get("content-type"), "application/gzip");
});

test("nothing is read without the sign-in", async (t) => {
  const { at } = await site(t);
  assert.equal((await call(`${at}/ticks`)).status, 401);
  assert.equal((await call(`${at}/code`, { method: "POST", body: {} })).status, 401);
  assert.equal((await call(`${at}/forget`, { method: "POST", body: {} })).status, 401);
  assert.equal((await call(`${at}/ticks`, { headers: { cookie: "direct=made-up" } })).status, 401);
});

test("only the owner of an account signs in, by a token Keel knows", async (t) => {
  const { at, signIn } = await site(t);
  assert.equal((await call(`${at}/in`, { method: "POST", body: { token: "x".repeat(30) } })).status, 401);
  assert.equal((await call(`${at}/in`, { method: "POST", body: { token: WORKER } })).status, 403);
  assert.equal((await call(`${at}/in`, { method: "POST", body: {} })).status, 401);
  const { got } = await signIn();
  assert.equal(got.status, 200);
  assert.equal(got.json.account, "acme");
  const cookie = got.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Path=\/direct\//);
});

test("a reload gets the sign-in back by the cookie, and sign-out ends it", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  const back = await call(`${at}/resume`, { method: "POST", body: {}, headers: { cookie } });
  assert.deepEqual(back.json, { token: OWNER, account: "acme" });
  assert.deepEqual((await call(`${at}/resume`, { method: "POST", body: {} })).json, {});
  await call(`${at}/out`, { method: "POST", body: {}, headers: { cookie } });
  assert.deepEqual((await call(`${at}/resume`, { method: "POST", body: {}, headers: { cookie } })).json, {});
  assert.equal((await call(`${at}/ticks`, { headers: { cookie } })).status, 401);
});

// OWNER WORDS 12-24 12:41 (verbatim in ~/keel-panel/JOB-MENUS.md): "If I sign out I should sign out of everything???"
// The sign-out of this half is asked by every page of the site (Arch, the landing, Keel's page, the Helm): it ends the
// cookie here AND has Keel forget the token, so no page has to hold the token to end it.
test("sign-out ends the Keel sign-in too: Keel is told to forget the token, once, and a sign-out with no sign-in tells it nothing", async (t) => {
  const { at, signIn, outs } = await site(t);
  const { cookie } = await signIn();
  assert.equal((await call(`${at}/out`, { method: "POST", body: {} })).status, 200);
  assert.deepEqual(outs, []);
  const out = await call(`${at}/out`, { method: "POST", body: {}, headers: { cookie } });
  assert.equal(out.status, 200);
  assert.match(out.headers.get("set-cookie"), /^direct=; Path=\/direct\/;.*Max-Age=0/);
  assert.deepEqual(outs, [OWNER]);
  await call(`${at}/out`, { method: "POST", body: {}, headers: { cookie } });
  assert.deepEqual(outs, [OWNER]);
});

test("a PC is connected by a code that works once", async (t) => {
  const { at, signIn, connect } = await site(t);
  const { cookie } = await signIn();
  const { code } = (await call(`${at}/code`, { method: "POST", body: {}, headers: { cookie } })).json;
  assert.equal((await call(`${at}/who`, { method: "POST", body: { code } })).json.account, "acme");
  assert.equal((await call(`${at}/who`, { method: "POST", body: { code: "made-up" } })).status, 410);
  const first = await call(`${at}/pair`, { method: "POST", body: { code, pc: "desk" } });
  assert.equal(first.status, 200);
  assert.equal(first.json.account, "acme");
  assert.ok(first.json.key.length >= 40);
  assert.equal((await call(`${at}/pair`, { method: "POST", body: { code, pc: "desk" } })).status, 410);
  assert.notEqual((await connect(cookie)).key, first.json.key);
});

test("the key of a PC is kept as a hash only", async (t) => {
  const { data, signIn, connect } = await site(t);
  const { key } = await connect((await signIn()).cookie);
  const kept = readFileSync(join(data, "keys.json"), "utf8");
  assert.ok(!kept.includes(key));
  assert.match(kept, /"account": "acme"/);
});

test("a tick comes only from a connected PC, and reaches the page", async (t) => {
  const { at, signIn, connect } = await site(t);
  const { cookie } = await signIn();
  const before = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  assert.deepEqual([before.on, before.tick, before.paired], [false, null, false]);
  assert.equal((await ping(at, "made-up", { build: "x" })).status, 401);
  const { key } = await connect(cookie);
  assert.equal((await ping(at, key, { build: "Keel", workers: [] })).status, 200);
  const after = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  assert.deepEqual([after.on, after.paired], [true, true]);
  assert.deepEqual(after.tick, { build: "Keel", workers: [] });
});

test("the page is answered when something changed, not before", async (t) => {
  const { at, signIn, connect } = await site(t);
  const { cookie } = await signIn();
  const { key } = await connect(cookie);
  await ping(at, key, { n: 1 });
  const { v } = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  let answered = false;
  const held = call(`${at}/ticks?after=${v}`, { headers: { cookie } }).then((got) => ((answered = true), got));
  await ping(at, key, { n: 1 });
  await new Promise((done) => setTimeout(done, 300));
  assert.equal(answered, false, "the same tick again must not wake the page");
  await ping(at, key, { n: 2 });
  const got = (await held).json;
  assert.deepEqual(got.tick, { n: 2 });
  assert.ok(got.v > v);
});

test("a tick that is too long is refused", async (t) => {
  const { at, signIn, connect } = await site(t);
  const { key } = await connect((await signIn()).cookie);
  assert.equal((await ping(at, key, { text: "x".repeat(70_000) })).status, 413);
  assert.equal((await ping(at, key, "not json")).status, 400);
});

test("Disconnect forgets every PC of the account", async (t) => {
  const { at, data, signIn, connect } = await site(t);
  const { cookie } = await signIn();
  const { key } = await connect(cookie);
  await ping(at, key, { n: 1 });
  assert.equal((await call(`${at}/forget`, { method: "POST", body: {}, headers: { cookie } })).status, 200);
  assert.equal((await ping(at, key, { n: 2 })).status, 401);
  const now = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  assert.deepEqual([now.on, now.tick, now.paired], [false, null, false]);
  assert.equal(readFileSync(join(data, "keys.json"), "utf8").trim(), "{}");
});

test("there is no way from the site to a PC", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  for (const path of ["type", "watch", "earlier", "screen", "prompt"]) {
    assert.equal((await call(`${at}/${path}`, { method: "POST", body: {}, headers: { cookie } })).status, 404, path);
  }
});

// Owner, 12-23: "when we refresh the browser both the droplet and connected are refreshed... also in the header a message
// site updated refresh your browser, when the servers need refresh".
test("the ticks name the release of the site and the version of the PC half it hands out, the version of the download", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  const got = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  assert.match(got.site, /^[0-9a-f]{12,}$/);
  assert.equal(got.pc, versionOf(codeOf(join(root, "pc"))));
  const pack = Buffer.from(await (await fetch(`${at}/direct-connection.tgz`)).arrayBuffer());
  assert.equal(versionOf(unpack(pack)), got.pc);
});

test("a load of the page asks the PC to renew: the next answer to its tick names the version, once", async (t) => {
  const { at, signIn, connect } = await site(t);
  const { cookie } = await signIn();
  const { key } = await connect(cookie);
  assert.deepEqual((await ping(at, key, { n: 1 })).json, {});
  assert.equal((await call(`${at}/refresh`, { method: "POST", body: {} })).status, 401);
  assert.equal((await call(`${at}/refresh`, { method: "POST", body: {}, headers: { cookie } })).status, 200);
  const { pc } = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  assert.deepEqual((await ping(at, key, { n: 1 })).json, { renew: pc });
  assert.deepEqual((await ping(at, key, { n: 1 })).json, {});
});

// Keel stacks (JOB-PROJECTS part 2). OWNER WORDS 12-23 ~12:11: "in the keel drop down I should be able to 'new Keel
// stack' this stack would be indepentant of the arch until an arch stack was connected"; 12:21: "yes on the dircect
// connection". Kept here, per account: a name, and the Arch stack it is connected to or none.
const stacks = (at, cookie, body) => call(`${at}/stacks`, body === undefined ? { headers: { cookie } } : { method: "POST", body, headers: { cookie } });
const connectStack = (at, cookie, body) => call(`${at}/stacks/connect`, { method: "POST", body, headers: { cookie } });

test("Keel stacks: nothing without the sign-in", async (t) => {
  const { at } = await site(t);
  assert.equal((await call(`${at}/stacks`)).status, 401);
  assert.equal((await call(`${at}/stacks`, { method: "POST", body: { name: "Mill" } })).status, 401);
  assert.equal((await call(`${at}/stacks/connect`, { method: "POST", body: { id: "k-x", arch: "a" } })).status, 401);
});

test("a new Keel stack is kept for its account, with no Arch stack until one is connected", async (t) => {
  const { at, data, signIn } = await site(t);
  const { cookie } = await signIn();
  assert.deepEqual((await stacks(at, cookie)).json, { stacks: [] });
  const made = await stacks(at, cookie, { name: "  Mill  " });
  assert.equal(made.status, 200);
  const { stack } = made.json;
  assert.match(stack.id, /^k-[\w-]{8,}$/);
  assert.equal(stack.name, "Mill");
  assert.equal(stack.arch, null);
  assert.deepEqual((await stacks(at, cookie)).json.stacks, [stack]);
  const kept = JSON.parse(readFileSync(join(data, "stacks.json"), "utf8"));
  assert.deepEqual(kept.acme.map((s) => s.name), ["Mill"]);
  const other = await signIn(OTHER);
  assert.deepEqual((await stacks(at, other.cookie)).json, { stacks: [] });
});

test("two Keel stacks of one account may not share a name; two accounts may", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  assert.equal((await stacks(at, cookie, { name: "Mill" })).status, 200);
  const again = await stacks(at, cookie, { name: "mill" });
  assert.equal(again.status, 409);
  assert.match(again.json.error, /already/);
  assert.equal((await stacks(at, (await signIn(OTHER)).cookie, { name: "Mill" })).status, 200);
});

test("a name that is empty, too long, or holds control characters is refused", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  for (const name of ["", "   ", "x".repeat(81), "a\nb", 7, null]) assert.equal((await stacks(at, cookie, { name })).status, 400, JSON.stringify(name));
  assert.deepEqual((await stacks(at, cookie)).json.stacks, []);
});

test("a Keel stack is connected to an Arch stack, and one Arch stack to one Keel stack only", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  const mill = (await stacks(at, cookie, { name: "Mill" })).json.stack;
  const kiln = (await stacks(at, cookie, { name: "Kiln" })).json.stack;
  const linked = await connectStack(at, cookie, { id: mill.id, arch: "arch-mill-1" });
  assert.equal(linked.status, 200);
  assert.equal(linked.json.stacks.find((s) => s.id === mill.id).arch, "arch-mill-1");
  assert.equal((await connectStack(at, cookie, { id: kiln.id, arch: "arch-mill-1" })).status, 409);
  assert.equal((await connectStack(at, cookie, { id: "k-made-up", arch: "arch-x" })).status, 404);
  assert.equal((await connectStack(at, cookie, { id: kiln.id, arch: "no spaces/here" })).status, 400);
  const other = (await signIn(OTHER)).cookie;
  assert.equal((await connectStack(at, other, { id: mill.id, arch: "arch-y" })).status, 404);
  const off = await connectStack(at, cookie, { id: mill.id, arch: null });
  assert.equal(off.json.stacks.find((s) => s.id === mill.id).arch, null);
});

test("a Keel stack made beside a new Arch stack is connected to it at once", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  const made = await stacks(at, cookie, { name: "Mill", arch: "arch-mill-1" });
  assert.equal(made.json.stack.arch, "arch-mill-1");
  assert.equal((await stacks(at, cookie, { name: "Mill two", arch: "arch-mill-1" })).status, 409);
});

// Owner, 12-23 (his list): "your layout is kept in browser, another browser or another person on the same build starts
// from the four. ???? seems like we can do better here... like storing the setup on the parents direct connection".
// BOT WORDS (JOB-ACCOUNTS): kept here, on the site, for the account (the PC is not always on); the browser's copy stays
// as the fallback. The layout is which handler is in each of the eight places, and whether the Arch tab shows.
const layout = (at, cookie, body) => call(`${at}/layout`, body === undefined ? { headers: { cookie } } : { method: "POST", body, headers: { cookie } });
test("the layout: nothing without the sign-in", async (t) => {
  const { at } = await site(t);
  assert.equal((await layout(at, "")).status, 401);
  assert.equal((await layout(at, "", { slots: ["judge"] })).status, 401);
});

test("the layout is kept for the account: another browser of the account reads it; another account has its own", async (t) => {
  const { at, data, signIn } = await site(t);
  const one = await signIn();
  assert.deepEqual((await layout(at, one.cookie)).json, { layout: null });
  const mine = { slots: ["judge", "builder", "", "audit", "orch", "", "", "architect"], archTab: false };
  assert.equal((await layout(at, one.cookie, mine)).status, 200);
  const two = await signIn();
  assert.notEqual(two.cookie, one.cookie);
  assert.deepEqual((await layout(at, two.cookie)).json, { layout: mine });
  assert.deepEqual(JSON.parse(readFileSync(join(data, "layouts.json"), "utf8")).acme, mine);
  assert.deepEqual((await layout(at, (await signIn(OTHER)).cookie)).json, { layout: null });
});

// Owner 12-24 ("THE BIG MISS": the page serves any stack; "none of the handlers in the page are the correct handlers"):
// the panels are the open stack's own handlers, so the kept choice of panels is kept for each stack ("per": the id of a
// stack -> its places). The one list of before ("slots") is still taken, from a page loaded before the release.
test("the layout keeps the choice of panels for each stack of the account", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  const mine = { per: { "s-one_1": ["arch", "builder", "judge", "tester"], "k-two": ["", "observer"], "": ["judge"] }, helmTab: true };
  assert.equal((await layout(at, cookie, mine)).status, 200);
  assert.deepEqual((await layout(at, cookie)).json, { layout: mine });
  const many = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`s${i}`, ["a"]]));
  for (const bad of [{ per: ["judge"] }, { per: "x" }, { per: { "bad id!": ["a"] } }, { per: { s1: Array(9).fill("a") } }, { per: { s1: [7] } }, { per: { s1: ["x".repeat(41)] } }, { per: { s1: "a" } }, { per: many }])
    assert.equal((await layout(at, cookie, bad)).status, 400, JSON.stringify(bad).slice(0, 80));
});

test("a layout that is not one is refused, and nothing else is kept with it", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  for (const bad of [{ slots: Array(9).fill("judge") }, { slots: [7] }, { slots: ["x".repeat(41)] }, { slots: ["a\nb"] }, { slots: "judge" }, { archTab: "yes" }, { helmTab: 1 }])
    assert.equal((await layout(at, cookie, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await layout(at, cookie, { slots: ["judge"], archTab: true, helmTab: false, screen: "SECRET" })).status, 200);
  assert.deepEqual((await layout(at, cookie)).json, { layout: { slots: ["judge"], archTab: true, helmTab: false } });
});
