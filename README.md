# Direct Connection

The page of a product on the site stays light, and what should not leave the
user's PC stays on it.

- **`server.mjs`**, on the site: serves the page of Keel (`web/keel.html`) and
  the download, takes the tick of a user's PC and hands it to that user's open
  pages. It keeps the hash of the key of each connected PC, and the Keel stacks
  of each account: a name, and the Arch stack each is connected to or none.
- **`pc/`**, on the user's PC (`direct-connection.tgz`): watches the build there
  (tmux windows, Claude Code's own logs, headless workers, the logs of the
  build, git) and serves it on `localhost` only: the window of each worker with
  a box for a prompt, and the logs. To the site it sends the tick: which lights
  are on, on which line, and counts.

The token watch (`pc/watch.mjs`, for the Helm) reads every Claude Code and
Codex log of the last 5 hours on the PC, as the owner's own token watch does:
each session's calls, re-read, newly cached, fresh input and written out, its
state, the shells a session left running. It sends numbers and names only (a
name you gave: a seat, `--name`, `/rename`; never a title made from a prompt).
For the limits of your account it reads the Claude login on the PC every 5
minutes and sends it to Anthropic only (`api.anthropic.com`), never to the
site; `"limits": false` in the config turns that off.

The ledger (`pc/ledger.mjs`, for the Helm's one-click docs) is kept on the PC
only: every 5 minutes, for each session that moved, asks you or has stalled,
one row of numbers and names (when, who, its CLI, the spec line its worker was
on, its calls, re-read, newly cached, fresh, out, its state and why), in
`<home>/ledger/<day>.jsonl`. No text of a session is in it.

The docs window (`http://localhost:8797/docs`, `pc/docs.mjs` and `pc/docs.html`)
shows every log the companies ask for, built on the PC: the run ledger (the
turn check lists Keel commits to the repo, `log/turns`), the token ledger,
the verdicts, provenance, rulings, friction, versions and access log of the
stack (read from Arch with the PC's reader login; the versions and the access
log when that login may read the history, Arch build 57 or later), the contra log (`log/gap-and-contra-diff.md`),
the questions, errors and stalls of the workers, the rework, the CI's result on
each commit (git notes under `refs/notes/ci`), the commits, and the cost per
passed line in tokens. Every row is keyed on its run (Keel's turn, `T12`) and
its spec lines: a click on either shows it in every log, kept in the address
(`/docs#run=T12`, `/docs#line=E5.8`). `"docs"` in the config moves those three
places of the repo (`turns`, `contra`, `ci`). Nothing of it goes to the site.

On a run, Audit pack (P) makes one sealed file of it, saved by the browser on
the PC: the spec revision the run ended on, its verdicts and the provenance
chain of its lines, the diffs of the commits in its time, the access log and
its cost. Each part carries its SHA-256 and the list of
them is signed Ed25519 with a seal key the PC makes once (`<home>/seal-key.json`);
the public key is in the file, with how to check it. No transcript is in it.

Screens, prompts and log texts never reach the site. The site tells a PC one
thing, in the answer to its tick: the version to renew to. Verdicts and
handlers are read by the page from Arch; they are not held here.

A panel of the page is also the editor of its handler, line by line, as Arch
edits a line of a stack: each line stands with its number, ↑ ↓ (or a click)
mark one, E edits it in its place (Ctrl Enter or Ctrl S saves, Esc leaves;
Return starts a new line; emptied, the line is removed). The line is edited as
it is written in Arch and the handler is saved there by Arch's own call
(`handlersave`): a new revision of the stack. N writes a note on the marked
line (`handlernote`, Arch from its build 60): what the line means, why, a
status; an update is a new note that replaces the one before, which stays.
Edit and + Note show only for a sign-in Arch lets change handlers; a worker's
sign-in does not. With an Arch that keeps no such notes, none are offered.

A refresh of the browser refreshes the PC too. When the page loads and the PC
runs another version than the site hands out, the page asks once; the PC hears
it in the answer to its next tick (within half a minute), takes the package
from the site, checks it against that version, and starts itself again. Run
from a git checkout it is never written over: it starts again on its own files.
The process you started (in a tmux pane, a shell, or by systemd) keeps running
and starts the half anew, so nothing is needed on the PC. When the site itself
was renewed after the page loaded, the header says "Site updated · refresh your
browser". The header also says "Your PC is updating…" while the PC renews.

    npm test                         # the tests, as the CI runs them
    node pc/direct-connection.mjs    # on the PC; it needs no config (see below)
    node dev.mjs                     # one door on localhost that does what nginx does on the site

To start the PC half with the PC (Linux, or WSL with systemd on):

    node direct-connection/direct-connection.mjs --unit > ~/.config/systemd/user/direct-connection.service
    systemctl --user daemon-reload && systemctl --user enable --now direct-connection
    loginctl enable-linger "$USER"    # also before anyone signs in

`--unit` writes nothing: it prints the unit with the paths of this node and
this file and the PATH of your shell (tmux and claude must be on it), so run it
again after moving the folder. On Windows the PC half runs in WSL, where the
build runs: turn systemd on (`[boot]` `systemd=true` in `/etc/wsl.conf`, then
`wsl --shutdown`) and use the same three lines; WSL itself starts when Windows
opens a WSL window. A Mac is not served yet: the PC half reads `/proc` to know
which tmux window a Claude runs in, and a Mac has none.

The PC half names no build. Its config (`~/.config/direct-connection/config.json`,
`pc/config.example.json`) is the site and the port, and with no file it runs
on those two; the PC's own switches may stand beside them (`"type": false`
turns the prompts off, `"restart": "auto"`, `"limits": false`, `"clis"`). A key
of an older config (build, since, repo, arch, seats, logs, start) is left where
it is and is not read. A worker is any agent session in a tmux window, named by
its tmux session; the stack it is of is the one it signs in to in Arch. The PC
keeps in `workers.json` of its own folder how each worker ran (its command, its
folder, its last login and stack: never sent), so Start opens it again as it
last ran, without `--resume`.

`pc/seat.mjs` starts one, clears one and hands it a handler file (refused while
it is busy, has a question open, holds words not sent, or is not a Claude
terminal), reads a screen and answers a question; the worker's window has
"Clear and hand over" (Alt Shift C) and the list of workers a Start button.
From a shell, with no bash needed:

    node pc/seat.mjs start "builder"                    # as it last ran on this PC; else Claude Code under that name
    node pc/seat.mjs clear "builder" ~/HANDLER.md       # /clear, then: Read the file … whole and do what it says.
    node pc/seat.mjs screen --all | screen "builder" [lines] | answer "builder" --choose 1

A headless worker is started through `pc/run.mjs` so that its window can be
opened and a prompt put to it while it runs (see the head of that file).

Any LLM's CLI, not Claude Code only: the process of a known CLI in a tmux
window is a worker, with no seat typed anywhere. Known by name
(`pc/clis.mjs`): claude, codex, gemini, qwen, opencode, cursor, grok, kimi,
ollama, aider; `"clis"` in the config adds one or changes one (`run`, the
names its command goes by; `start`, its command; `clear`, its words to start
afresh). Its login is the one its own log shows a sign-in to Arch with; its light
is its own log when the CLI writes one that says so, else its screen; its
tokens are read from its own log (Codex, Gemini CLI, Qwen Code, opencode),
counted per worker for today and in all. A CLI that logs none shows "not
logged". DeepSeek and Kimi models run inside these CLIs by their APIs and are
counted there.

A worker stopped by a limit, a lost line (no internet, or no answer from the
API) or another error, as its own log says (Claude Code, Codex), shows
"stopped" and why in a word; the text of the error stays on the PC. Its window
has Restart (Alt Shift R), which types "continue". With `"restart": "auto"` in
the config the PC does it on its own: a minute after a limit resets; after a
lost line a minute later, then 2, 4 … up to 32 minutes while it fails; never
after another error, as starting again does not mend it. Stop (Alt Shift X)
ends a worker: Esc ends its turn, then its CLI's process is ended; Start opens
it again.
