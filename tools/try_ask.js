// Ask Charioteer one thing from the command line and watch the reply stream in.
// usage:  node tools/try_ask.js "my manager took credit for my work" [model]
const { ask, MODELS, DEFAULT_MODEL } = require("../charioteer/js/ask.js");
const geminiKey = require("./key.js");

const [text, model = DEFAULT_MODEL] = process.argv.slice(2);
if (!text) { console.log(`usage: node tools/try_ask.js "what's weighing on you" [${Object.keys(MODELS).join(" | ")}]`); process.exit(1); }

(async () => {
  let shown = "";
  const result = await ask({
    apiKey: geminiKey(), model, text,
    onUpdate: ({ attempt, fields }) => {
      const line = `[try ${attempt}] ` + Object.entries(fields).map(([k, v]) => `${k}=${v.text}${v.done ? "" : "…"}`).join(" | ");
      if (line !== shown) { process.stdout.write("\r" + line.slice(0, 200).padEnd(200)); shown = line; }
    },
  });
  console.log("\n");
  for (const [i, a] of result.attempts.entries()) {
    console.log(`try ${i + 1}: first text ${Math.round(a.firstMs)} ms, done ${Math.round(a.totalMs)} ms, finish ${a.finish}, busy retries ${a.busyRetries}`);
    console.log(`  tokens: in ${a.usage?.promptTokenCount}, out ${a.usage?.candidatesTokenCount}, thinking ${a.usage?.thoughtsTokenCount ?? 0}`);
    console.log(`  problems: ${a.errors.length ? a.errors.join(" / ") : "none"}`);
  }
  console.log(result.ok ? JSON.stringify(result.reply, null, 2) : "FAILED after the retry");
})().catch((e) => { console.log("ERROR", e.message); process.exit(1); });
