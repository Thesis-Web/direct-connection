# Direct Connection

The page of a product on the site stays light, and what should not leave the
user's PC stays on it.

- **`server.mjs`**, on the site: serves the page of Keel (`web/keel.html`) and
  the download, takes the tick of a user's PC and hands it to that user's open
  pages. It keeps the hash of the key of each connected PC and nothing else.
- **`pc/`**, on the user's PC (`direct-connection.tgz`): watches the build there
  (tmux windows, Claude Code's own logs, headless workers, the logs of the
  build, git) and serves it on `localhost` only: the window of each worker with
  a box for a prompt, and the logs. To the site it sends the tick: which lights
  are on, on which line, and counts.

The site can send a PC nothing. Screens, prompts and log texts never reach it.
Verdicts and handlers are read by the page from Arch; they are not held here.

    npm test                         # the tests, as the CI runs them
    node pc/direct-connection.mjs    # on the PC; config in ~/.config/direct-connection/config.json
    node dev.mjs                     # one door on localhost that does what nginx does on the site

The seats of a build are Claude Code in tmux sessions of their names.
`pc/seat.mjs` starts one, clears one and hands it a handler file (refused while
it is busy, has a question open, holds words not sent, or is not a Claude
terminal), reads a screen and answers a question; the worker's window has
"Clear and hand over" (Alt Shift C) and the list of workers a Start button.
From a shell, with no bash needed:

    node pc/seat.mjs start "builder"                    # command, model, effort: "start" and "seats" in the config
    node pc/seat.mjs clear "builder" ~/HANDLER.md       # /clear, then: Read the file … whole and do what it says.
    node pc/seat.mjs screen --all | screen "builder" [lines] | answer "builder" --choose 1

A headless worker is started through `pc/run.mjs` so that its window can be
opened and a prompt put to it while it runs (see the head of that file).
