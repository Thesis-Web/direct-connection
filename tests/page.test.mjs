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

// OWNER WORDS 12-23: "the page is light, no live stream on it". The number is BOT WORDS: 60 kB at first, 70 kB on 12-23
// (the panels edit a handler), 75 kB on 12-24 (line by line, with notes on a line: both his words), 78 kB on 12-24 about 21:30
// (the page serves any stack: the workers by their login, the panels by the stack's own handlers; his words "THE BIG
// MISS"), 83 kB on 12-24 about 22:50 (the signal buttons are the queues of the open stack, read from Arch, and a queue is
// read in a card: his words of 22:11 and 22:14, "126 frictions I need to review ... any build that gets loaded up"). The
// page holds no unused code; it stays one file, nothing fetched.
test("the page is light: one file, under 93 kB, nothing fetched from elsewhere", () => {
  // 85 kB on 12-24 about 23:05: the bar counts for the loaded stack and the verdicts are a log on the page (his 23:00 words).
  // 88 kB on 12-25 about 12:05 (BOT WORDS): Reviews, the loaded stack's own build logs and the stack told to the site
  // (his words 12-24 23:00 "diff , contra, drift are my logs ... reviews", 12-25 11:07 "the site should switch the data").
  // 90 kB on 12-25 12:22 (BOT WORDS): the open stack's own sign-ins, and Start and Stop for a stack Keel's own build is
  // not tied to (his words 12-24 23:00: "the whole ... Keel app is for the active build ... signins").
  // 91 kB on 12-25 12:53 (BOT WORDS): the not-running workers of the open stack and their tokens (his words 12-25 11:07:
  // "if I changed to Keel, or malbolge the helm and keel data served would be the data for those buildsstacks").
  // 93 kB on 12-26 about 01:20 (BOT WORDS): every signal keeps its button on every stack, and Provenance is one of them
  // (his words 12-26: "the fucking buttons should have never been 'fixed' or deleted"; "keels page has no providense").
  assert.ok(Buffer.byteLength(page) < 93_000);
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

// Mended 12-23 (owner's list: "verdict button- could it not be a log of the verdicts like everything else? I couldn't get
// to the actual verdicts"): the site still holds no verdict; the button opens their log on the PC, read there from Arch,
// like the other logs. A PC half too old to have that log still goes to Arch.
test("the verdicts are not held on the site: the button opens their log on the PC, or Arch for an older PC", () => {
  // Mended 12-24 about 22:50: the same rule, the code's new shape (a signal is opened where it is kept: the PC's log
  // when the PC has one for this build, else Arch for the verdicts of the open stack).
  // Mended 12-24 about 23:05 on OWNER WORDS 23:00: "the verdict just dumping me into arch not so much, sometimes yes I
  // will use a pin from a verdict log line to take me to the arch line". The verdicts are still held by no site of
  // ours: the browser reads them from Arch and lists them in a card, each with the way to its line in Arch.
  // Mended 12-25 about 12:05 on OWNER WORDS 12-25 11:07 ("both keel and helm were hard coded just for keel"): the log
  // of an older config of the PC ('/log/<key>', one build's files) is gone; the whole log of the verdicts of the LOADED
  // stack is in the PC's docs of that stack, one press from the card (tests/buildlogs.test.mjs).
  assert.match(script, /href: '\/arch\/#stack=' \+ encodeURIComponent\(archStack\.id\) \+ '&line='/);
  assert.match(script, /openHere\('\/docs#stack=' \+ encodeURIComponent\(archStack\.id\) \+ '&log=' \+ key/);
  assert.doesNotMatch(script, /'\/log\/'/);
});

test("the layout is kept on the site for the account, the browser's copy the fallback", () => {
  assert.match(script, /send\('\/direct\/layout'\)/);
  assert.match(script, /send\('\/direct\/layout', \{/);
});

test("no sign-in is kept in the browser", () => {
  const kept = [...script.matchAll(/mem\.set\('([^']+)'/g)].map(([, name]) => name);
  assert.deepEqual([...new Set(kept)].sort(), ["archTab", "helmTab", "seen", "slots", "stack"]);
  assert.doesNotMatch(script, /sessionStorage|document\.cookie|localStorage\.setItem\((?!'keel-' \+ k)/);
});

test("every key is shown on its button, or in the list of keys", () => {
  // Mended 12-23 23:0x: no Settings button of its own any more (owner: "I would think settings would be inside menu on keel"); , still opens them, in the Menu.
  for (const key of ["S", "X", "⇧X", "?", "W", "H"]) assert.ok(page.includes(`'data-key': '${key}'`) || page.includes(`data-key="${key}"`), key);
  for (const tab of ["Alt<br>⇧A", "Alt<br>⇧G", "<kbd>M</kbd>"]) assert.ok(page.includes(tab), tab);
  const signals = [...script.matchAll(/\['(\w+)', '(\w+)', '([A-Z])'\]/g)];
  // Mended 12-26 about 01:35 CST: Provenance is a signal too, on the key O (owner 12-26: "keels page has no providense on it at all").
  assert.deepEqual(signals.map(([, key]) => key), ["friction", "diff", "contra", "drift", "judgements", "verdicts", "provenance", "requests", "questions"]);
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

// OWNER WORDS (exnulla site todo's.txt, 12-23): "GHOST TAB FROM THE BOTTOM OF THE PAGE TO BRING UP A COMMAND CENTER";
// (12-20) the apps plug in or not, "THIS IS A USER SETTING". BOT WORDS: the tab sits on the bottom edge beside More handlers,
// Alt Shift H; the Helm's own page is shown in a frame that slides up; Esc in it (its message) or Down puts it down.
test("the Helm's ghost tab on the bottom edge: Alt Shift H brings the Helm up over the page, it goes down by its message", () => {
  assert.match(page, /<button class="gtab" id="helmTab" type="button" aria-expanded="false"><span>Helm<\/span><kbd>Alt ⇧H<\/kbd><\/button>/);
  assert.match(page, /#helmTab \{ bottom: 0;/);
  assert.match(page, /#helm \{ position: fixed;[^}]*transform: translateY\(101%\)/);
  assert.match(page, /#helm\.up \{ transform: none;/);
  assert.match(script, /src: '\/helm\/'/);
  assert.match(script, /e\.origin === location\.origin && e\.data\?\.helm === 'down'/);
  assert.match(script, /KeyH: toggleHelm/);
  assert.match(script, /\['Alt ⇧H', 'The Helm'\]/);
  assert.match(script, /\$\('#helmTab'\)\.onclick = toggleHelm;/);
});

// OWNER WORDS (JOB-HELM.md, his list 12-23): "SETUPS FOR BOTH ARCH AND KEEL ... ALL IN ONE PLACE". BOT WORDS: the Helm's
// Setups open this page's own boxes by the address, #open=setup|projects|settings|connect: once the stacks are read after
// the sign-in, and again when only the address changes (the Helm shown over this page); the Helm is put down first.
test("the Helm's Setups open a box of Keel's page by the address, #open=, once, and put the Helm down first", () => {
  assert.match(script, /const OPEN = \{ setup: \(\) => fullBox\(\), logins: \(\) => loginsBox\(\), projects: \(\) => projectBox\(\), settings: \(\) => settingsBox\(\), connect: \(\) => connectBox\(\) \};/);
  const open = script.slice(script.indexOf("function openAsked()"), script.indexOf("addEventListener('hashchange', openAsked);"));
  assert.ok(open.length > 0, "openAsked, answered on a change of the address");
  assert.match(open, /if \(!what \|\| \$\('#main'\)\.hidden\) return;/);
  assert.match(open, /q\.delete\('open'\);\s+history\.replaceState\(/);
  assert.ok(open.indexOf("helmDown();") > 0 && open.indexOf("helmDown();") < open.indexOf("OPEN[what]?.();"), "the Helm goes down, then the box opens");
  assert.match(script, /void readArch\(\)\.then\(openAsked\);/);
});

test("the Helm is plugged in or not by a setting kept for the account; on a phone it is in the Menu", () => {
  assert.match(script, /\$\('#helmTab'\)\.hidden = mem\.get\('helmTab', true\) === false/);
  assert.match(script, /'Plug in the Helm: its tab on the bottom edge'/);
  assert.match(script, /helmTab: mem\.get\('helmTab', true\) !== false/);
  assert.match(script, /typeof got\.layout\.helmTab === 'boolean'/);
  assert.match(script, /mem\.get\('helmTab', true\) !== false \? el\('button', \{ type: 'button', onclick: toggleHelm \}, 'Helm'\)/);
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

// OWNER WORDS 12-24 12:41 (verbatim in ~/keel-panel/JOB-MENUS.md): "If I sign out I should sign out of everything???
// ... The sign in is global for the beta". There are three sign-ins under the one name (Keel's token, this page's
// cookie, Arch's cookie): Sign out ends all three, and tells the other open pages of the site, which leave at once.
// BOT WORDS: the telling is a BroadcastChannel named exnulla, the word 'out'; nothing is kept in the browser for it.
test("Sign out is one for the whole site: Keel, this page's cookie and Arch; the other open pages are told and leave", () => {
  const out = script.slice(script.indexOf("async function signOut()"), script.indexOf("function enter()"));
  for (const path of ["/keel/api/logout", "/direct/out", "/api/logout"]) assert.ok(out.includes(`send('${path}', {})`), path);
  assert.match(out, /told\.postMessage\('out'\);/);
  assert.match(script, /const told = new BroadcastChannel\('exnulla'\);/);
  assert.match(script, /told\.onmessage = \(e\) => \{ if \(e\.data === 'out' && token\) leave\(''\); \};/);
});

// OWNER WORDS 12-24 about 12:00, to the payments seat: "no way to get to an accounts page anywhere in any of the menu
// cards... not on keel or arch or helm ... a link should be in each???"; 12:41 here: "the accounts page with stripe is
// ready to be added to the menu's on the pages". BOT WORDS: it stands beside who is signed in, key A.
test("the Menu has Account, to /account/, beside who is signed in", () => {
  const menu = script.slice(script.indexOf("function menuBox()"), script.indexOf("// The settings of the build stack are Keel's own page"));
  assert.ok(menu.includes("'Signed in as ' + account, keyed('A', el('a', { class: 'btn', href: '/account/' }, 'Account')), act('Sign out', 'Q', signOut)"));
});

// Owner, 12-23: "the site tab change the name to lab and point there".
test("the left tab under Arch is Lab, to the ExNulla Lab at /lab/ (Alt Shift L), and the Menu has it too", () => {
  assert.match(page, /<a class="gtab" id="labTab" href="\/lab\/" title="The ExNulla Lab · Alt Shift L" aria-label="The ExNulla Lab"><span>Lab<\/span><kbd>Alt<br>⇧L<\/kbd><\/a>/);
  assert.doesNotMatch(page, /id="siteTab"|<span>Site<\/span>/);
  assert.match(script, /KeyL: \(\) => \(location\.href = '\/lab\/'\)/);
  assert.match(script, /el\('a', \{ class: 'btn', href: '\/lab\/' \}, 'Lab'\)/);
  assert.ok(script.includes("['Alt ⇧L', 'The ExNulla Lab']"));
  assert.match(page, /#labTab \{ top: calc\(50% \+ 95px\);/);
});

// Owner, 12-24, of Arch's page: "the ghost tabs need just a smidge smaller and the padding extended so the tabs are
// seen", "you might just flip the scroll ?", "only on that one"; then, told that on this page Arch and Lab lie over the
// line numbers of the first panel: "yeah those two need fixed". The numbers are BOT WORDS, the same as Arch build 62.
test("the tabs on the side edges are a smidge smaller and stand clear of the panels: the first panel's scroll bar is on the left, both edges are padded", () => {
  assert.match(page, /#archTab, #gitTab, #labTab \{ top: 50%; transform: translateY\(-50%\); flex-direction: column; gap: 6px; padding: 12px 4px 10px; \}/);
  assert.match(page, /#archTab span, #gitTab span, #labTab span \{ writing-mode: vertical-rl; transform: rotate\(180deg\); font-size: 12px; letter-spacing: 1\.2px; \}/);
  assert.match(page, /#archTab kbd, #gitTab kbd, #labTab kbd \{ font-size: 9px; padding: 1px 2px; \}/);
  const wide = page.slice(page.indexOf("@media (min-width: 1001px) {"));
  assert.match(wide, /^@media \(min-width: 1001px\) \{\n  \.grid > \.pane:first-child > \.scroll \{ direction: rtl; padding-left: 22px; \}\n  \.grid > \.pane:first-child > \.scroll > \* \{ direction: ltr; \}\n  \.grid > \.pane:last-child > \.scroll \{ padding-right: 22px; \}\n\}/);
  // the tabs on the bottom edge are as they were
  assert.match(page, /\.gtab span \{ font: 650 13px\/1 system-ui, sans-serif; letter-spacing: 1\.5px; \}/);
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
// Mended 12-24 about 21:30 (owner, "THE BIG MISS": the page serves any stack): the page names no build of its own. With no
// stack in the address it opens the one the PC counts for, else the account's first.
// Mended 12-24 about 23:05 on OWNER WORDS 23:00 ("neither have anything to do with the Keel build because it's not active"):
// with no stack in the address the page opened the build an older config of the PC names. It opens the stack last open here.
test("the project is the one in the address (#stack=), as Arch keeps it, else the one last open here, else the first", () => {
  assert.match(script, /let want = new URLSearchParams\(location\.hash\.slice\(1\)\)\.get\('stack'\)/);
  assert.match(script, /stacks\.find\(\(s\) => s\.id === want\) \?\? stacks\.find\(\(s\) => s\.id === mem\.get\('stack', ''\)\) \?\? stacks\[0\] \?\? null/);
});

test("the dropdown top left switches the project in place, and does not go to Arch", () => {
  assert.match(page, /<button id="project" type="button" title="Projects" aria-haspopup="dialog"><\/button>/);
  assert.match(script, /\$\('#project'\)\.onclick = projectBox;/);
  assert.doesNotMatch(script, /\$\('#project'\)\.onclick = [^;]*openArch/);
  assert.match(script, /function pickProject\(id\) \{[\s\S]{0,200}history\.replaceState\(null, '', '#stack=' \+ encodeURIComponent\(id\)\)/);
  assert.match(script, /\$\('#archTab'\)\.onclick = openArch;/);
});

// Mended 12-24 about 21:30. OWNER WORDS 12-24 20:00 and 20:20 (JOB-MENUS "THE BIG MISS"): "I feel like you built an agent
// app to build keel????? instead of building an agentic app to build any arch stack that it's served??? those buttons
// have to see what ever workers are assgined to that stack ... each stack will have different workers signed in on
// different creds"; "the active stack is in the drop down and those workers are cred's into that stack,, they are tied
// to it". And 20:21: "none of the handlers in the page are the correct handlers nothing". So the two tests that stood
// here (the numbers only on "the project the PC runs"; the workers of the PC on every project under "Your PC runs
// <build>:", both bot's rules of 12-23 and 12-24) are replaced: the stack in the dropdown alone says what shows.
test("the page names no build, no seat and no level of its own: no fixed list fills the panels, sorts the bar or words a worker", () => {
  assert.doesNotMatch(script, /const ORDER|const VERB|\?\? 'Keel'|'Your PC runs '|const ours\b/);
  for (const name of ["builder", "audit", "judge", "orch", "observer"]) assert.ok(!script.includes(`'${name}'`), name);
});

test("the workers of the open stack are the ones whose login is a login of that stack in Arch, read with the visitor's own sign-in", () => {
  assert.match(fn("readLogins"), /send\('\/api\/users', \{ stack: id \}\)/);
  // MENDED 12-25 12:22 CST: this pinned `counted()`, the tie of a stack to the build an older config of the PC names; that tie is gone (hand-off item 7, tested at the end of this file).
  // 12-25: the open stack is handed too. Mended 12-25 12:55: the line also files the stack's workers that do not run now
  // (tests/filed.test.mjs), so the exact end of the line is no longer pinned; the rule (the PC's workers, filed by the
  // open stack's logins, none counted by an older config) is.
  assert.match(script, /const sorted = \(\) => [^\n]*filed\(on \? tick\?\.workers : \[\], logins, false, archStack\)/);
  assert.match(script, /const workers = \(\) => sorted\(\)\.own;/);
  const drawn = fn("draw"), bar = drawn.slice(drawn.indexOf("$('#agents')"), drawn.indexOf("drawPanes()"));
  assert.match(bar, /own\.length/);
  assert.ok(script.includes("'No worker is signed in to this stack on your PC.'"));
  // A login added in Arch while the page is open: the logins are read again when the tick names one the page has not seen.
  assert.match(fn("ticks"), /void readLogins\(true\)/);
});

test("a worker of the PC that is not of the open stack is not hidden: the bar ends with a count that opens the list, each with its login or 'not signed in to a stack'", () => {
  const drawn = fn("draw"), bar = drawn.slice(drawn.indexOf("$('#agents')"), drawn.indexOf("drawPanes()"));
  assert.match(bar, /rest\.length \? el\('button', \{[^}]*onclick: restBox/);
  assert.ok(fn("restBox").includes("'not signed in to a stack'"));
  assert.match(fn("restBox"), /openWorker\(w\)/);
});

test("the panels are the open stack's own handlers, in the stack's own order; the kept choice of panels is kept for each stack", () => {
  assert.match(script, /const names = \(\) => \(handlers \?\? \[\]\)\.map\(\(h\) => h\.key\);/);
  assert.match(fn("slots"), /all\[stackKey\(\)\]/);
  assert.match(fn("slots"), /names\(\)/);
  assert.match(fn("pickBox"), /\[stackKey\(\)\]: now/);
  assert.match(fn("pickBox"), /names\(\)/);
  // A panel's worker is the one whose level in the stack is the level its handler is written for.
  assert.match(script, /const levelOf = \(key\) => handlers\?\.find\(\(h\) => h\.key === key\)\?\.level \?\? key;/);
  assert.match(script, /w\.role === levelOf\(key\)/);
});

// BOT WORDS, until step 2 of ~/keel-panel/DESIGN-ANY-STACK.md: the tokens, the signals, "working on" and the sections
// are still counted by the PC for the one build its config names; they show on that project only, and another project
// says whose they are.
// Mended 12-24 about 23:05 on OWNER WORDS 23:00 ("the whole ... Keel app is for the active build"): this test held a
// bot's rule that the numbers of the bar are the one build of the PC's config and another project "says so". The bar is
// the loaded stack's (tests/queues.test.mjs, `standing`); what an older config counted shows as nobody else's numbers.
test("the numbers of the bar are counted for the loaded stack, never said to be another build's", () => {
  assert.match(script, /st = standing\(read, own, on \? tick\?\.spent : null\)/);
  assert.ok(!script.includes("' only, so far.'"));
});

// Part 2. OWNER WORDS 12-23 ~12:11: "in the keel drop down I should be able to "new Keel stack" this stack would be
// indepentant of the arch until an arch stack was connected. On a new Keel or New arch stack a question should be asked
// if the other doesn't have a project for that project ... "Add new arch stack also?" onclick the project is added but
// the user is not taken away from the web app they are on"; "if I switch to a project with no ARCH the keel should switch
// and arch would be a blank project (with a "No Arch project found for this project Add new?""; 12:21 and ~12:30: one
// account, one password, the server checks its permission ("global user account password and permission for 4 also").
const fn = (name) => script.slice(script.indexOf(`function ${name}(`), script.indexOf("\n}\n", script.indexOf(`function ${name}(`)));

test("the Keel stacks are read from the site; one with no Arch stack is named in the address by its own id", () => {
  assert.match(script, /send\('\/direct\/stacks'\)/);
  assert.match(script, /get\('keel'\)/);
  assert.match(fn("pickKeel"), /history\.replaceState\(null, '', '#keel=' \+ encodeURIComponent\(id\)\)/);
  assert.match(fn("pickProject"), /wantKeel = null/);
});

test("the dropdown has New Keel stack; with no Arch stack of its name it asks \"Add new Arch stack also?\", and stays in Keel", () => {
  assert.ok(script.includes("'New Keel stack'"));
  assert.match(fn("newKeel"), /send\('\/direct\/stacks', \{ name/);
  assert.match(fn("newKeel"), /'Add new Arch stack also\?'/);
  for (const name of ["newKeel", "addArch"]) assert.doesNotMatch(fn(name), /location\.href|openArch/, name);
});

test("a project with no Arch stack says so in its panes, and Add new makes one with no second password", () => {
  assert.ok(script.includes("'No Arch project found for this project.'"));
  assert.match(fn("addArch"), /send\('\/api\/new', \{ title/);
  assert.match(fn("addArch"), /send\('\/direct\/stacks\/connect', \{ id/);
  assert.doesNotMatch(fn("addArch"), /password|prompt\(/);
});

test("a pane says again why it is empty when the reason changes, not only when its handler does", () => {
  assert.match(fn("drawPanes"), /pane\.why !== why/);
});

test("the Arch tab on a Keel stack with no Arch stack opens Arch on it, by its id", () => {
  assert.match(script, /const openArch = \(\) => \{[^\n]*'#keel=' \+ encodeURIComponent\(keelStack\.id\)/);
});

test("the same handler at a new revision keeps its pane where it was: its scroll and its marked card (the 30 s refresh)", () => {
  const draw = fn("drawPanes");
  assert.match(draw, /pane\.role === role && pane\.why === why/);
  assert.match(draw, /pane\.body\.scrollTop = top/);
  assert.match(draw, /mark\(pane, was\)/);
});

test("the sign-in card fits a phone: the door is as wide as the screen, the card as wide as the door, up to 440 px", () => {
  assert.match(page, /#door \{[^}]*width: 100%; max-width: 640px; box-sizing: border-box;/);
  assert.match(page, /#login \{[^}]*width: 100%; max-width: 440px; box-sizing: border-box;/);
});

// The Helm (owner 12-23, "the command center for the user for all of it") opens the window of a worker at its hand-over
// (#hand), and the list of workers at the Start of a seat (#start=<seat>). Nothing is done until the user presses it here.
test("the window on the PC opens at the hand-over of a worker (#hand), or at the Start of a seat (#start=), and waits for the user", () => {
  assert.match(local, /location\.hash === '#hand'/);
  assert.match(local, /#start=/);
  assert.match(local, /want\.focus\(\)/);
  assert.equal((local.match(/post\('start'/g) ?? []).length, 1, "a seat is started only by its Start button");
  assert.equal((local.match(/post\('clear'/g) ?? []).length, 1, "a seat is cleared only by the hand-over form");
});

// The Helm hands a worker a handler read from Arch (owner 12-23: "THE ONE CLICK ACCESS TO THE WORKS WITH THE PROMPTS"). BOT
// WORDS: the page that opened the window posts the handler to it, browser to this PC, until the window says it got it;
// the window takes it only from the site of this PC, shows it, and clears the worker only when the user presses it. A
// window already open is told by a change of its address too (#hand, #restart, #stop), not only when it loads.
test("the window takes a handler handed by a page of the site of this PC, shows it, and hands it only when the user presses", () => {
  assert.match(local, /addEventListener\('message', \(e\) => \{/);
  assert.match(local, /e\.origin !== things\.get\('pc'\)\?\.site/); // mended 12-25 12:34 CST: the thing was named 'build' and held a build's name (tests/oldconfig.test.mjs)
  assert.match(local, /e\.source\?\.postMessage\(\{ dc: 'got' \}, e\.origin\)/);
  assert.match(local, /post\('clear', \{ worker: arg, handler, \.\.\.\(given \?\? \{\}\) \}\)/);
  assert.match(local, /addEventListener\('hashchange', /);
});

// Seen in a browser 12-23 (orch 2, the Helm's hand-over to orch 2 in the trial): a handler handed squeezed the hand panel
// into one line: the handler a thin column, "Clear and hand over" broken over four lines, Cancel cut off. The panel wraps:
// the handler above, across its whole width; the words and the buttons below, each button on one line.
test("a handler handed takes the whole width of the hand panel, above its words and its buttons", () => {
  assert.match(local, /#hand \{[^}]*flex-wrap: wrap/);
  assert.match(local, /#hand pre \{[^}]*flex: 1 1 100%/);
  assert.match(local, /#hand button \{[^}]*white-space: nowrap/);
});

// OWNER WORDS 12-23 22:35 (verbatim in ~/keel-panel/JOB-MENUS.md): "arch menu is the best we have... it has clear
// instructions , shortcut keys, buttons, how to's"; "keel menu???? a joke after though, and you have a menu and a settings
// button??"; "I would think settings would be inside menu on keel". So: one Menu, built as Arch's (a heading, what it is
// and why, its buttons with their keys, the keys last), the settings inside it, no Settings button beside it.
test("one Menu as Arch's, the settings inside it: each thing explained, keys on its buttons, no Settings button beside it", () => {
  assert.doesNotMatch(page, /id="settings"/);
  assert.match(script, /const settingsBox = \(\) => menuBox\(\);/);
  const menu = script.slice(script.indexOf("function menuBox()"), script.indexOf("// The settings of the build stack are Keel's own page"));
  for (const title of ["'Your PC · '", "'The build'", "'Projects'", "'Logins and levels'", "'Flows'", "'This page'", "'Go to'", "'Shortcuts'"]) assert.ok(menu.includes(title), title);
  for (const words of ["'Show the Arch tab on the left'", "'Plug in the Helm: its tab on the bottom edge'", "Each one is also printed on its button"]) assert.ok(menu.includes(words), words);
  assert.ok((menu.match(/act\('[^']+', '\w'/g) ?? []).length >= 8 && (menu.match(/keyed\('\d'/g) ?? []).length === 3, "the buttons of the Menu name their keys");
  assert.match(script, /querySelectorAll\('\[data-key\]'\)/, "in a box a key presses the button that names it");
});

// OWNER WORDS 12-23 late (verbatim in ~/keel-panel/JOB-MENUS.md): "in keel we call them agents which is an over used
// term IMO ... and in Arch we call them logins and levels? doesn't keel have agents that have logins and levels?";
// "shouldn't Keels loging and levels card look like archs?? just serving Keel?". And 22:35, of a form: "I have no idea
// what needs to be done what should be in this space or that? I mean yes an llm might fill it out and know, but a human
// might also, and might not know". So: one name, Logins and levels; a box of this page built as Arch's (what it is, the
// accent button, a card a login with its tags, its level and the handler it reads, Take access away), serving Keel by
// Keel's own settings calls; every space of its forms says what goes there and why. (The Menu title 'Agents, levels and
// flows' and the exact list of #open= were older bot wording: both tests above and below are mended for it.)
test("Keel's Logins and levels is a box of this page built as Arch's, serving Keel: each login with its level and its handler, and forms that say what goes in each space", () => {
  const menu = script.slice(script.indexOf("function menuBox()"), script.indexOf("// The settings of the build stack are Keel's own page"));
  assert.doesNotMatch(menu, /agents, levels and flows/i, "one name on both sides: logins and levels");
  assert.match(menu, /act\('Logins and levels', 'L', loginsBox\)/);
  const logins = script.slice(script.indexOf("// ---- Logins and levels of Keel"), script.indexOf("function menuBox()"));
  for (const path of ["'/keel/api/settings'", "'/keel/api/settings/signin'", "'/keel/api/settings/cancel'", "'/keel/api/settings/flow'"]) assert.ok(logins.includes(path), path);
  for (const words of ["'Add a person or an agent'", "'Take access away'", "'Give access back'", "'access taken away'", "'Reset password or level'", "'Add a level'", "'LLM'", "'person'"])
    assert.ok(logins.includes(words), words + " (Arch's words)");
  assert.match(logins, /reads the handler /, "each login says the handler its level reads");
  assert.match(logins, /const field = \(label, why, node\) =>/, "a space of a form: its name, what goes there and why, then the space");
  assert.ok((logins.match(/field\('/g) ?? []).length >= 6, "every space of the two forms is explained");
  assert.doesNotMatch(logins, /mem\.set|localStorage|console\./, "the password of an agent goes to Keel once and is not kept here");
  assert.match(page, /\.result \{[^}]*border: 1px solid/, "a card a login, as in Arch's box");
});

// OWNER WORDS 12-23 23:11: "the keel panels... I should be able to edit just like arch? no/yes? line by line I should be
// able to edit handles"; 23:27: "the ask was to update the reader to an editor for the handlers.. not move the handlers
// off keel"; 23:3x: "we can already edit and build new handlers in keel, I am just asking for the ability to do it like
// arch in the page line by line"; his rule: "workers cannot edit thier own handlers. only humans or orch can edit
// them. workers don't have the permission under their sign in"; and 12-24 07:26: "I am just asking for a line editor in
// the stack? it's basically the same editor that [Arch] uses but desined for keel not Arch... so I can edit a handler
// file if needed, save it, add a note or an update to that line".
// Mended 12-24: this test held "part by part" (B1, B2 ..., a heading with its lines in one box), which was my reading
// of 12-23 and short of his words: he asked for LINE by line. Each line of a handler is shown with its number, marked
// by a click or ↑ ↓, and edited in its place (E), as a line is in Arch; it is saved where the handler is kept already
// (Arch's own call, which refuses a level that may not change handlers). What is edited is the line as written, never
// the filled copy.
test("a panel edits its handler line by line, in place, and saves it where it is kept: only for a sign-in that may change handlers", () => {
  assert.match(script, /canEdit = !!got\.can/, "Arch says whether this sign-in may change handlers");
  const edit = script.slice(script.indexOf("// ---- A panel edits its handler"), script.indexOf("// ---- Notes on a line of a handler"));
  assert.ok(edit.length > 0, "the editor");
  assert.match(edit, /function editLine\(pane, ln\)/, "one line is edited");
  assert.doesNotMatch(script, /editPart/, "no longer a whole part in one box");
  assert.match(edit, /send\('\/api\/handlersave', \{ stack: archStack\.id, rev: handRev, key: pane\.role, text: /, "saved by Arch's own call, with the revision read");
  assert.match(edit, /\.text\b/, "the handler as written is edited");
  assert.doesNotMatch(edit, /\.filled/, "never the filled copy: its <places> would be lost");
  assert.match(edit, /el\('textarea'/);
  assert.match(edit, /e\.key === 'Escape'/, "Esc leaves without saving");
  assert.match(edit, /\(e\.ctrlKey \|\| e\.metaKey\) && \(e\.key === 'Enter' \|\| e\.key\.toLowerCase\(\) === 's'\)/, "Ctrl Enter saves, and Ctrl S as in Arch's line editor");
  assert.match(edit, /toast\(error\.message\)/, "what Arch refuses is said");
  assert.match(edit, /Return starts a new line/, "the box says what Return does, as Arch's does");
  const fill = script.slice(script.indexOf("function fill(pane)"), script.indexOf("// ---- A panel edits its handler"));
  assert.match(fill, /'data-ln': /, "each line is shown with its number");
  assert.match(fill, /canEdit \? el\('button', \{ type: 'button', class: 'tiny', 'data-key': 'E'/, "Edit is on the part of the marked line, with its key, only when the sign-in may");
  assert.match(page, /\[data-ln\]::before \{[^}]*content: attr\(data-ln\)/, "the number of a line stands before it");
  assert.match(script, /if \(pane\.editing\) return;/, "a panel being edited is not drawn over by the next reading");
  const handler = script.slice(script.indexOf("addEventListener('keydown'"));
  assert.match(handler, /e: \(\) => editLine\(/, "E edits the marked line");
  assert.match(handler, /ArrowDown: \(\) => stepLine\(1\), [^\n]*ArrowUp: \(\) => stepLine\(-1\)/, "↑ ↓ go line by line");
  assert.match(handler, /j: \(\) => step\(1\), k: \(\) => step\(-1\)/, "J K go part by part");
  assert.ok(script.includes("['↑ ↓', 'Next and previous line']"), "the keys of the lines are in the Menu's list");
  assert.ok(script.includes("['E', 'Edit the marked line of the handler"), "the key is in the Menu's list");
});

// OWNER WORDS 12-24 07:26: "... save it, add a note or an update to that line"; 12-23 23:11: "or even save providense..
// (as in this is correct and it doens't mean this or that) as providense or prior state or updated state". BOT WORDS: a
// note on a line of a handler is kept where the handler is kept (Arch, build 60: the calls handlernote and
// handlernotestatus) and is built as a ruling is on a line of a stack: its status, its number, its words, why, when and
// who; an update is a new note that replaces the one before, which stays. It is written by a sign-in that may change
// handlers, and read by every sign-in the handler is sent to. With an Arch that keeps no such notes yet, the page
// shows none and offers none.
test("a line of a handler carries notes, built as Arch's rulings: written from the panel, an update replaces the note before it, a status is changed, nothing is lost", () => {
  const notes = script.slice(script.indexOf("// ---- Notes on a line of a handler"), script.indexOf("function mark(pane, i)"));
  assert.ok(notes.length > 0, "the notes");
  assert.match(notes, /send\('\/api\/handlernote', \{ stack: archStack\.id, rev: handRev, key: pane\.role, ln, line: /, "written by Arch's own call, on the line as it was read");
  assert.match(notes, /send\('\/api\/handlernotestatus', \{ stack: archStack\.id, rev: handRev, key: /, "a status is changed by Arch's own call");
  for (const words of ["'The note'", "'Why", "'Status'", "'Replaces", "'Replaced by'", "'Change the status'", "never put an expected output in it"]) assert.ok(notes.includes(words), words);
  assert.match(notes, /\['current', 'proposed', 'archived', 'historical'\]/, "the statuses a note is written with, as in Arch");
  assert.match(notes, /no longer in the handler/, "a note whose line is gone is still shown, with the words the line had");
  assert.match(notes, /toast\(error\.message\)/, "what Arch refuses is said");
  const fill = script.slice(script.indexOf("function fill(pane)"), script.indexOf("// ---- A panel edits its handler"));
  assert.match(fill, /\.notes \?\? null/, "an Arch that sends no notes: none shown");
  assert.match(fill, /canNote \? el\('button', \{ type: 'button', class: 'tiny', 'data-key': 'N'/, "+ Note is on the part of the marked line, with its key, only when the sign-in may and Arch keeps notes");
  assert.match(page, /\.nstatus\.current \{[^}]*\}/, "a status looks as it does in Arch");
  assert.match(page, /\.nentry\.superseded \.ntext \{ text-decoration: line-through; \}/);
  const handler = script.slice(script.indexOf("addEventListener('keydown'"));
  assert.match(handler, /n: \(\) => noteBox\(/, "N writes a note on the marked line");
  assert.ok(script.includes("['N', 'Write a note on the marked line"), "the key is in the Menu's list");
  assert.match(fn("drawPanes"), /pane\.noted !== noted/, "a note written elsewhere is shown at the next reading");
});

// His 22:2x words: "connect this pc is everywhere... good.... but it doesn't know it's already connected bad".
test("Connect this PC knows the PC is connected: no download then; Disconnect and Connect another PC", () => {
  assert.match(script, /function connectBox\(another = false\) \{\n  if \(!another && \(on \|\| paired\)\) return pcBox\(\);/);
  const pc = script.slice(script.indexOf("const pcWords"), script.indexOf("function connectBox("));
  assert.doesNotMatch(pc, /direct-connection\.tgz/);
  for (const words of ["'Connect another PC'", "'Disconnect'", "'/direct/forget'", "--unit"]) assert.ok(pc.includes(words), words);
});

// Tried in Firefox and in WebKit (Safari's engine) 12-24, on the owner's "we need to try these ... nothing kills a build
// faster than one that won't load on a browser": the wide East Asian space (U+3000) between the keys of the foot line
// is drawn as an empty box by a browser on a machine with no East Asian font. BOT WORDS: plain spaces only.
test("the page holds no wide East Asian space: a browser with no such font draws an empty box for it", () => {
  assert.ok(!page.includes("\u3000"), "U+3000 is in the page");
  assert.match(page, /<span id="help">[^<]*\u00a0 ·\u00a0 [^<]*<\/span>/, "the keys of the foot line are parted by plain spaces and a dot");
});

// OWNER WORDS 12-24 ~19:55: "also the git stack on keel doesn't match the project ... you set it perminitly to Keel repo..
// it should be the same git tree arch has active????" Before, Git opened the repository of the PC's build whatever
// project was open. BOT WORDS: "the git tree Arch has active" is read as the repository Arch has connected to the open
// project's stack, at the branch Arch's code page shows first (Arch's own answer to `code`); it opens on its host, as
// Git did before. The PC's own repository is used only on the project the PC runs, when Arch has none connected.
test("Git opens the repository of the open project, as Arch has it connected, at the branch Arch shows; the PC's own only on the project it runs", () => {
  const read = script.slice(script.indexOf("async function readGit("), script.indexOf("\n}\n", script.indexOf("async function readGit(")));
  const open = fn("openGit");
  assert.match(read, /send\('\/api\/code', \{ stack: id \}\)/);
  assert.match(read, /'\/tree\/' \+ got\.branch\.split\('\/'\)\.map\(encodeURIComponent\)\.join\('\/'\)/);
  // Mended 12-24 about 21:30: `ours()` is gone with "the project the PC runs"; the PC's own repository is still used only on the project its numbers are of.
  // MENDED 12-25 12:22 CST: this pinned `counted()`, the tie of a stack to the build an older config of the PC names; that tie is gone (hand-off item 7, tested at the end of this file).
  assert.match(open, /const web = archStack && projGit;/);
  assert.match(open, /window\.open\(web, '_blank', 'noopener'\)/);
  assert.ok(script.includes("'No git is connected to this project in Arch yet.'"));
  assert.match(fn("readArch"), /void readGit\(\);/);
});

// OWNER WORDS 12-25 11:07: "if I switch builds the site should switch the data to the new active build stack".
test("the workers are filed by the open stack: the page hands its id and title to the lines that file them", () => {
  // MENDED 12-25 12:22 CST: this pinned `counted()`, the tie of a stack to the build an older config of the PC names; that tie is gone (hand-off item 7, tested at the end of this file).
  assert.match(page, /filed\(on \? tick\?\.workers : \[\], logins, false, archStack\)/);
});

// PART 3 OF THE 12-25 ORDER (items 6 and 7 of the hand-off, the page's half). OWNER WORDS 12-24 23:00 (JOB-MENUS): "the
// whole ... Keel app is for the active build ... not just the data, but he workers, signins, docs, runs which still
// aren't working". BOT WORDS (written 12-25 12:20 CST): the sign-ins of the open stack are its logins in Arch, each with
// its level, the handler that level reads and the worker of the PC signed in with it now. Keel's own build (its
// sign-ins, flow, turns, Start and Stop) is one an account and names no stack, so it is the open stack's only when that
// stack is the ONE Arch stack the account's Keel stacks are connected to (friction log B93), by the same lines as the
// Helm; on any other stack Start, Stop and Stop now reach the stack's own workers, each in its window on the PC, and
// never Keel's kill of every worker of another build. Nothing is tied to a stack by the build an older config names.
const partOf = (name) => page.slice(page.indexOf(`// <${name}>`), page.indexOf(`// </${name}>`));
const bodyOf = (name) => script.slice(script.indexOf(`function ${name}(`), script.indexOf("\n}\n", script.indexOf(`function ${name}(`)));
test("Keel's own build is the open stack's only when that stack is the one Arch stack the account's Keel stacks are connected to", () => {
  const { tiedTo } = new Function(`${partOf("tied")}\nreturn { tiedTo };`)();
  assert.equal(tiedTo([{ id: "k1", arch: "a" }, { id: "k2", arch: null }], "a"), true);
  assert.equal(tiedTo([{ id: "k1", arch: "a" }], "b"), false);
  assert.equal(tiedTo([{ id: "k1", arch: "a" }, { id: "k2", arch: "b" }], "a"), false, "two connected: Keel's one list is neither's");
  assert.equal(tiedTo(null, "a"), false);
  assert.equal(tiedTo([{ id: "k1", arch: null }], undefined), false);
  assert.match(script, /const keelOwn = \(\) => tiedTo\(keelStacks, archStack\?\.id\);/);
});

test("Logins and levels shows the open stack's own sign-ins: its logins in Arch, each with its level, its handler and the worker signed in with it now", () => {
  const box = bodyOf("loginsBox");
  assert.match(bodyOf("readLogins"), /users = Array\.isArray\(got\) \? got : null/);
  assert.match(box, /users\.map\(/);
  // Mended 12-25 12:55: "signed in with it now" is a worker that RUNS; one of the stack that does not run is not signed in.
  assert.match(box, /workers\(\)\.find\(\(w\) => w\.login === u\.name(?: && w\.state !== 'off')?\)/);
  assert.ok(box.includes("' · signed in: '"));
  assert.ok(box.includes("'access taken away'"));
  assert.match(box, /'\/arch\/#stack=' \+ encodeURIComponent\(archStack\.id\) \+ '&open=logins'/);
  assert.doesNotMatch(box, /\/keel\/api\//, "Keel's own list is another box, named as what it is");
  assert.match(box, /keelLogins/);
  assert.ok(script.includes("async function keelLogins()"));
});

test("Start, Stop and Stop now are Keel's own only on the stack Keel's build is tied to; on any other they reach that stack's workers on the PC", () => {
  assert.match(script, /const start = \(\) => keelOwn\(\) \? press\('start'/);
  assert.match(script, /const stop = \(\) => keelOwn\(\) \? press\('stop', \{ now: false \}/);
  assert.match(script, /const stopNow = \(\) => \{ if \(!keelOwn\(\)\) return runBox\(\);/, "never Keel's kill of every worker from another stack's page");
  const box = bodyOf("runBox");
  assert.match(box, /workers\(\)/);
  assert.match(box, /'#stop'/);
  assert.match(box, /'\/#start='/);
  assert.doesNotMatch(box, /\/keel\/api\//);
});

test("nothing on the page is tied to a stack by the build an older config of the PC names: no worker, no git", () => {
  assert.doesNotMatch(script, /pcBuild|counted\(\)|tick\?\.build|tick\?\.git|tick\.git/);
  // Mended 12-25 12:55: the end of the line is not pinned (it also files the stack's workers that do not run now).
  assert.match(script, /const sorted = \(\) => [^\n]*filed\(on \? tick\?\.workers : \[\], logins, false, archStack\)/);
  assert.doesNotMatch(/^const sorted = .*$/m.exec(script)[0], /config|build|role/);
});
