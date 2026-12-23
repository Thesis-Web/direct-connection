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

A headless worker is started through `pc/run.mjs` so that its window can be
opened and a prompt put to it while it runs (see the head of that file).
