// The page of Keel (web/keel.html), read as text: it is light, it holds no
// stream, it keeps no sign-in, it shows its keys, and it looks as Arch looks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { root } from "./help.mjs";

const page = readFileSync(join(root, "web/keel.html"), "utf8");
const local = readFileSync(join(root, "pc/window.html"), "utf8");
const script = page.slice(page.indexOf("<script>"));

test("the page is light: one file, under 60 kB, nothing fetched from elsewhere", () => {
  assert.ok(Buffer.byteLength(page) < 60_000);
  assert.doesNotMatch(page, /<script[^>]+src=|<link[^>]+href=|@import|https?:\/\/(?!localhost|github\.com)/);
});

test("the page holds no stream: it asks for the tick and is answered", () => {
  assert.doesNotMatch(script, /EventSource|WebSocket|setInterval/);
  assert.match(script, /\/direct\/ticks\?after=/);
});

test("no screen, prompt or log passes through the site: they open on the PC", () => {
  assert.match(script, /'http:\/\/localhost:'/);
  assert.doesNotMatch(script, /api\/panel|\/type'|\/earlier'/);
});

test("the verdicts are not held: the button goes to Arch", () => {
  assert.match(script, /key === 'verdicts'[\s\S]{0,200}openArch\(\)/);
});

test("no sign-in is kept in the browser", () => {
  const kept = [...script.matchAll(/mem\.set\('([^']+)'/g)].map(([, name]) => name);
  assert.deepEqual([...new Set(kept)].sort(), ["archTab", "slots", "verdicts"]);
  assert.doesNotMatch(script, /sessionStorage|document\.cookie|localStorage\.setItem\((?!'keel-' \+ k)/);
});

test("every key is shown on its button, or in the list of keys", () => {
  for (const key of ["S", "X", "⇧X", ",", "?", "W", "H"]) assert.ok(page.includes(`'data-key': '${key}'`) || page.includes(`data-key="${key}"`), key);
  for (const tab of ["Alt<br>⇧A", "Alt<br>⇧G", "<kbd>M</kbd>"]) assert.ok(page.includes(tab), tab);
  const signals = [...script.matchAll(/\['(\w+)', '(\w+)', '([A-Z])'\]/g)];
  assert.deepEqual(signals.map(([, key]) => key), ["friction", "diff", "contra", "drift", "judgements", "verdicts", "requests", "questions"]);
  const letters = signals.map(([, , , letter]) => letter);
  assert.equal(new Set([...letters, "S", "X", "W", "H", "M", "J", "K"]).size, letters.length + 7, "two things on one key");
  assert.match(page, /\[data-key\]::after \{ content: attr\(data-key\)/);
});

test("it looks as Arch looks: its colours, its brand, four panes abreast", () => {
  for (const mark of ["--bg: #101518", "--a: #a2e9cf", "<b>⌁</b>", "grid-template-columns: repeat(4, minmax(0, 1fr))", "Jump to section"]) {
    assert.ok(page.includes(mark), mark);
  }
  assert.ok(local.includes("--bg: #101518") && local.includes("<b>⌁</b>"));
});

test("the three ghost tabs are there, and the one to Arch can be turned off", () => {
  for (const id of ["archTab", "gitTab", "moreTab"]) assert.match(page, new RegExp(`class="gtab" id="${id}"`));
  assert.match(script, /\$\('#archTab'\)\.hidden = mem\.get\('archTab', true\) === false/);
});

test("on a phone the header keeps its buttons: the revision, the words of the PC and the brand's name give way", () => {
  const at = page.indexOf("@media (max-width: 600px)");
  assert.ok(at > 0, "a rule for a phone");
  const phone = page.slice(at, page.indexOf("\n}", at));
  assert.match(phone, /#rev, \.brand span \{ display: none; \}/);
  assert.match(phone, /#pc \{ font-size: 0; \}/);
  assert.match(phone, /#project \{[^}]*text-overflow: ellipsis/);
});

test("the window of a worker clears it and hands it a handler, by a button and its key", () => {
  assert.match(local, /'data-key': 'Alt⇧C'[^\n]*'Clear and hand over'/);
  assert.match(local, /post\('clear', \{ worker: arg, handler/);
  assert.match(local, /e\.altKey && e\.shiftKey && e\.code === 'KeyC'/);
  assert.match(local, /post\('start', \{ worker/);
});

test("the window on the PC talks to the PC only", () => {
  assert.doesNotMatch(local, /https?:\/\/|\/direct\//);
});

test("the ways out: ExNulla to the landing page, Arch at /arch/ with its stack, the Menu to the ExNulla site", () => {
  assert.match(page, /<a id="home" href="\/">ExNulla<\/a>/);
  assert.match(script, /const openArch = \(\) => \{ location\.href = '\/arch\/' \+ \(archStack \? '#stack='/);
  assert.match(script, /el\('a', \{ class: 'btn', href: '\/' \}, 'ExNulla'\)/);
  assert.match(script, /el\('a', \{ class: 'btn', href: '\/about\/' \}, 'ExNulla site'\)/);
  assert.match(script, /KeyE: \(\) => \(location\.href = '\/'\)/);
  assert.match(script, /KeyS: \(\) => \(location\.href = '\/about\/'\)/);
  for (const key of ["'Alt ⇧E', 'ExNulla'", "'Alt ⇧S', 'The ExNulla site'"]) assert.ok(script.includes(`[${key}]`), key);
});

// Owner, 12-23: "the site tab change the name to lab and point there".
test("the left tab under Arch is Lab, to the ExNulla Lab at /lab/ (Alt Shift L), and the Menu has it too", () => {
  assert.match(page, /<a class="gtab" id="labTab" href="\/lab\/" title="The ExNulla Lab · Alt Shift L" aria-label="The ExNulla Lab"><span>Lab<\/span><kbd>Alt<br>⇧L<\/kbd><\/a>/);
  assert.doesNotMatch(page, /id="siteTab"|<span>Site<\/span>/);
  assert.match(script, /KeyL: \(\) => \(location\.href = '\/lab\/'\)/);
  assert.match(script, /el\('a', \{ class: 'btn', href: '\/lab\/' \}, 'Lab'\)/);
  assert.ok(script.includes("['Alt ⇧L', 'The ExNulla Lab']"));
  assert.match(page, /#labTab \{ top: calc\(50% \+ 112px\);/);
});

// Owner, 12-23: "tie it to the browser refresh button so when we refresh the browser both the droplet and connected are
// refreshed. also in the header a message site updated refresh your browser, when the servers need refresh".
test("a load of the page renews the PC: when it runs another version than the site hands out, the page asks once", () => {
  assert.match(script, /tick\.version !== got\.pc[\s\S]{0,300}send\('\/direct\/refresh', \{\}\)/);
  assert.equal(script.match(/\/direct\/refresh/g).length, 1);
  assert.ok(script.includes("'Your PC is updating…'"));
  assert.match(script, /cannot renew itself/);
});

test("when the site was renewed after the page loaded, the header says so, and a press reloads", () => {
  assert.match(page, /<button id="news" type="button" hidden>Site updated · refresh your browser<\/button>/);
  assert.match(script, /got\.site !== siteAt/);
  assert.match(script, /\$\('#news'\)\.onclick = \(\) => location\.reload\(\)/);
});

test("a restart of the site does not send the page to the door: it signs in to the site again with the sign-in it holds", () => {
  assert.match(script, /error\.status === 401[\s\S]{0,160}send\('\/direct\/in', \{ token \}\)/);
});

test("on a phone the line of the update is short, so the header keeps its buttons", () => {
  const at = page.indexOf("@media (max-width: 600px)");
  const phone = page.slice(at, page.indexOf("\n}", at));
  assert.match(phone, /#news \{ font-size: 0;[^}]*\}/);
  assert.match(phone, /#news::before \{ content: 'Site updated ↻';[^}]*\}/);
  assert.match(phone, /header:has\(#news:not\(\[hidden\]\)\) #project \{ display: none; \}/, "the name of the stack gives way while the line shows");
});

// Owner, 12-23 12:11: "clicking that tab should open Keel but retain the project that was open in arch... likewise in
// Keel (the web app product) if I select a different project from the dropdown top left the project should switch to
// that project... right now ... onclick the page blinks and sends you back to arch".
test("the project is the one in the address (#stack=), as Arch keeps it, else the one the PC runs", () => {
  assert.match(script, /let want = new URLSearchParams\(location\.hash\.slice\(1\)\)\.get\('stack'\)/);
  assert.match(script, /stacks\.find\(\(s\) => s\.id === want\) \?\? stacks\.find\(\(s\) => s\.title === \(tick\?\.build \?\? 'Keel'\)\)/);
});

test("the dropdown top left switches the project in place, and does not go to Arch", () => {
  assert.match(page, /<button id="project" type="button" title="Projects" aria-haspopup="dialog"><\/button>/);
  assert.match(script, /\$\('#project'\)\.onclick = projectBox;/);
  assert.doesNotMatch(script, /\$\('#project'\)\.onclick = [^;]*openArch/);
  assert.match(script, /function pickProject\(id\) \{[\s\S]{0,200}history\.replaceState\(null, '', '#stack=' \+ encodeURIComponent\(id\)\)/);
  assert.match(script, /\$\('#archTab'\)\.onclick = openArch;/);
});

test("the numbers of the PC show only on the project the PC runs", () => {
  assert.match(script, /const ours = \(\) => !tick \|\| !archStack \|\| tick\.build === archStack\.title;/);
  assert.ok(script.includes("'Your PC runs '"));
});
