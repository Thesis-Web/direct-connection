// A stand-in for "ollama run" in a terminal: it writes no log of its tokens. A line typed to it is answered for a
// second and a half, a line every 100 ms, so its screen moves; then it waits. Named ollama.mjs so that it is known as Ollama.
import { createInterface } from "node:readline";

process.stdout.write("SECRET-SCREEN-OF-OLLAMA\n>>> ");
createInterface({ input: process.stdin }).on("line", () => {
  let n = 0;
  const clock = setInterval(() => {
    process.stdout.write(`thinking ${(n += 1)}\n`);
    if (n === 15) {
      clearInterval(clock);
      process.stdout.write(">>> ");
    }
  }, 100);
});
