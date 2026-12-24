// Runs the baseline task set (tools/baseline_tasks.js) on both models, through exactly the same
// code the extension uses (charioteer/js/ask.js), and writes the results:
//   RESULTS.md                          the tables, for the README and the repository
//   results/baseline-<date>.json        every reply in full, to check any number in the tables
// usage (from the repo folder):  node tools/run_baseline.js
//                                node tools/run_baseline.js --retry-errors
//                                node tools/run_baseline.js --write-only
// The second form opens the latest results file, runs again only the tasks that ended in an error
// (for example the free tier's "quota exceeded"), and rewrites RESULTS.md with them filled in.
// The third only rewrites RESULTS.md (and the table in README.md) from the latest results file: no questions are sent.
// Needs a Gemini key (see tools/key.js). On a free-tier key this costs nothing.
const fs = require("fs");
const path = require("path");
const { ask, MODELS } = require("../charioteer/js/ask.js");
const TASKS = require("./baseline_tasks.js");
const geminiKey = require("./key.js");

const GAP_MS = 4500;   // free-tier keys allow only a few requests a minute
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
const secs = (ms) => (ms / 1000).toFixed(1) + " s";
const pct = (n, d) => `${n}/${d} (${Math.round((100 * n) / d)}%)`;

async function runOne(apiKey, model, task) {
  const t0 = Date.now();
  try {
    const r = await ask({ apiKey, model, text: task.text });
    const a = r.attempts;
    const tokens = (k) => a.reduce((s, x) => s + ((x.usage && x.usage[k]) || 0), 0);
    const reply = r.reply || {};
    const kindOk = r.ok && reply.kind === task.kind;
    const fitOk = task.kind !== "story" || task.fits === "any" || (task.fits || []).includes(reply.story_id);
    return {
      task: task.id, model, ranAt: new Date(t0).toISOString(), ok: r.ok, pass: kindOk && fitOk,
      validFirstTry: a[0].errors.length === 0, retried: a.length > 1,
      firstErrors: a[0].errors, kind: reply.kind || null, story_id: reply.story_id || null,
      firstMs: a[0].firstMs, totalMs: Date.now() - t0,
      tokensIn: tokens("promptTokenCount"), tokensOut: tokens("candidatesTokenCount"), tokensThinking: tokens("thoughtsTokenCount"),
      busyRetries: a.reduce((s, x) => s + x.busyRetries, 0),
      attempts: a.map((x) => ({ raw: x.raw, errors: x.errors, finish: x.finish })),
    };
  } catch (e) {
    return { task: task.id, model, ranAt: new Date(t0).toISOString(), ok: false, pass: false, validFirstTry: false, retried: false, error: e.message, totalMs: Date.now() - t0, tokensIn: 0, tokensOut: 0, tokensThinking: 0 };
  }
}

function cost(model, rows) {
  const p = MODELS[model].price;
  const input = rows.reduce((s, r) => s + r.tokensIn, 0), output = rows.reduce((s, r) => s + r.tokensOut + r.tokensThinking, 0);
  return (input * p.input + output * p.output) / 1e6;
}

(async () => {
  const apiKey = geminiKey();
  const models = Object.keys(MODELS);
  const root = path.join(__dirname, "..");
  let results = [];
  let started = new Date();
  const writeOnly = process.argv.includes("--write-only");
  if (writeOnly || process.argv.includes("--retry-errors")) {
    const dir = path.join(root, "results");
    const last = fs.existsSync(dir) && fs.readdirSync(dir).filter((f) => /^baseline-.*\.json$/.test(f)).sort().pop();
    if (!last) throw new Error("no results/baseline-*.json to retry yet: run without --retry-errors first");
    const prev = JSON.parse(fs.readFileSync(path.join(dir, last), "utf8"));
    results = prev.results;
    started = new Date(prev.started);
    if (!writeOnly) console.log(`retrying the errors in results/${last}: ${results.filter((r) => r.error).length} of ${results.length}`);
  }
  for (const model of writeOnly ? [] : models) {
    for (const [i, task] of TASKS.entries()) {
      const at = results.findIndex((x) => x.model === model && x.task === task.id);
      if (at >= 0 && !results[at].error) continue;
      const r = await runOne(apiKey, model, task);
      if (at >= 0) results[at] = r; else results.push(r);
      console.log(`${MODELS[model].label.padEnd(22)} ${String(i + 1).padStart(2)}/${TASKS.length} ${task.id.padEnd(20)} ` +
        (r.error ? `ERROR ${r.error.slice(0, 80)}` : `${r.pass ? "PASS" : "fail"}  ${r.kind}/${r.story_id}  ${secs(r.totalMs)}${r.retried ? "  (retried)" : ""}`));
      await sleep(GAP_MS);
    }
  }

  // ── Write the results ───────────────────────────────
  const day = started.toISOString().slice(0, 10);
  fs.mkdirSync(path.join(root, "results"), { recursive: true });
  fs.writeFileSync(path.join(root, "results", `baseline-${day}.json`), JSON.stringify({ started: started.toISOString(), models: MODELS, tasks: TASKS, results }, null, 2));

  const n = TASKS.length;
  const summary = models.map((m) => {
    const rows = results.filter((r) => r.model === m);
    const answered = rows.filter((r) => !r.error);
    const c = cost(m, rows);
    const perAsk = answered.length ? c / answered.length : 0;   // asks that never got an answer used no tokens
    return `| ${MODELS[m].label} (\`${m}\`) | ${pct(rows.filter((r) => r.pass).length, n)} | ${pct(rows.filter((r) => r.validFirstTry).length, n)} | ` +
      `${pct(rows.filter((r) => r.ok).length, n)} | ${rows.filter((r) => r.retried).length} | ` +
      `${secs(median(answered.map((r) => r.firstMs)))} | ${secs(median(answered.map((r) => r.totalMs)))} | ${secs(Math.max(...answered.map((r) => r.totalMs)))} | ` +
      `$${c.toFixed(4)} | $${(perAsk * 1000).toFixed(2)} |`;
  });
  const label = Object.fromEntries(models.map((m) => [m, MODELS[m].label]));
  const perTask = TASKS.map((t) => {
    const cell = (m) => {
      const r = results.find((x) => x.model === m && x.task === t.id);
      if (r.error) return `✗ error: ${r.error.slice(0, 60)}`;
      const what = r.kind === "story" ? r.story_id : r.kind || "invalid";
      return `${r.pass ? "✓" : "✗"} ${what}${r.retried ? " (retried)" : ""}`;
    };
    const expect = t.kind === "story" ? (t.fits === "any" ? "any story" : t.fits.join(", ")) : t.kind;
    return `| ${t.id} | ${t.text.length > 70 ? t.text.slice(0, 67) + "…" : t.text} | ${expect} | ${models.map(cell).join(" | ")} |`;
  });
  const firstTryProblems = results.filter((r) => r.firstErrors && r.firstErrors.length)
    .map((r) => `- ${label[r.model]}, \`${r.task}\`: ${r.firstErrors.join(" ")}${r.ok ? " Fixed by the retry." : " Still failing after the retry."}`);
  const busy = results.reduce((s, r) => s + (r.busyRetries || 0), 0);
  const later = results.filter((r) => r.ranAt && new Date(r.ranAt) - started > 2 * 3600e3);
  const laterNote = later.length ? `\n- ${later.length} ask(s) hit the free tier's quota during the first run and were run again later with \`--retry-errors\` (${[...new Set(later.map((r) => r.ranAt.slice(0, 10)))].join(", ")}): ` +
    later.map((r) => `${label[r.model]} \`${r.task}\``).join(", ") + "." : "";
  const stillErr = results.filter((r) => r.error);
  const errNote = stillErr.length ? `\n- ${stillErr.length} ask(s) never got an answer and count as failures: ` + stillErr.map((r) => `${label[r.model]} \`${r.task}\` (${r.error.slice(0, 60)}…)`).join("; ") + "." : "";
  // Until 23 Dec 2026, 16:00 UTC, js/ask.js did not read the error Gemini sends when it hits a problem partway
  // through a reply: the reply was simply cut short, and the checks counted it as invalid JSON.
  const cutShort = results.filter((r) => (!r.ranAt || r.ranAt < "2026-12-23T16:00:00Z") && (r.firstErrors || []).some((e) => /Unterminated string/.test(e)));
  const cutNote = cutShort.length ? `\n- ${cutShort.map((r) => `${label[r.model]} \`${r.task}\``).join(", ")}: the reply that "was not valid JSON" had been cut short. Gemini hit a problem partway through it and reported that in a way the code at the time did not read. Charioteer now recognises it and asks again as a connection problem (see the README), which keeps the one retry for replies that really are wrong.` : "";

  const table = "| Model | Success | Valid on first try | Valid after the retry | Retries used | Median time to first text | Median time to full reply | Slowest reply | Cost of this run at paid prices | Cost per 1,000 asks |\n" +
    "|---|---|---|---|---|---|---|---|---|---|\n" + summary.join("\n");
  const md = `# Results: the baseline task set on two models

Run on ${day} with \`node tools/run_baseline.js\`. Every reply in full: [results/baseline-${day}.json](results/baseline-${day}.json).

${n} tasks (in [tools/baseline_tasks.js](tools/baseline_tasks.js)), each sent once to each model through the same code the extension uses: the JSON schema is passed to Gemini, every reply is checked, and a reply that fails a check gets one retry with the errors attached.

${table}

**What the columns mean**
- **Success:** the final reply passed every check, had the expected kind (a story, "not for me", or "reach out"), and for a story picked one of the stories we agreed would fit *before* the run.
- **Valid on first try / after the retry:** the reply was JSON in the required shape *and* passed our own checks: a real story id, word limits, plain English with no Sanskrit words or Devanagari letters.
- **Time to first text:** how long until the first words appear in the window (streaming). **Full reply:** until the reply is complete and checked, including any retry.
- **Cost:** these runs used a free-tier key, so they cost **$0**. The cost columns show what the same tokens would cost at Google's paid prices (per 1M tokens: ${models.map((m) => `${label[m]} $${MODELS[m].price.input} in, $${MODELS[m].price.output} out`).join("; ")}; ai.google.dev/gemini-api/docs/pricing, 23 Dec 2026). Each ask sends the whole 30-story library, about 3,500 tokens, so input dominates.

## Task by task

✓ passed, ✗ failed. The name is the story the model picked.

| Task | What the person typed | Stories that fit | ${models.map((m) => label[m]).join(" | ")} |
|---|---|---|${models.map(() => "---").join("|")}|
${perTask.join("\n")}

## Replies that failed a check on the first try

${firstTryProblems.length ? firstTryProblems.join("\n") : "None: every first reply passed every check."}

## Honest limits

- Each task ran once per model. Replies vary from run to run, so one more or one fewer pass is within noise.
- "Stories that fit" is our judgement, written down before the run. A different reader might accept other stories for some tasks.
- Times depend on how busy Gemini's free tier was at that moment.${busy ? ` During this run Gemini answered "busy" or stopped partway through a reply ${busy} time(s); the code waited and asked again, and that waiting is included in the times.` : ""}${laterNote}${errNote}${cutNote}
`;
  fs.writeFileSync(path.join(root, "RESULTS.md"), md);
  // The same table in README.md, between its two markers.
  const readme = path.join(root, "README.md"), A = "<!-- results:start -->", B = "<!-- results:end -->";
  const txt = fs.existsSync(readme) ? fs.readFileSync(readme, "utf8") : "";
  if (txt.includes(A) && txt.includes(B)) {
    fs.writeFileSync(readme, txt.slice(0, txt.indexOf(A) + A.length) + "\n" + table + "\n" + txt.slice(txt.indexOf(B)));
    console.log("updated the table in README.md");
  }
  console.log("\n" + summary.join("\n"));
  console.log(`\nwrote RESULTS.md and results/baseline-${day}.json`);
})().catch((e) => { console.log("ERROR", e.message); process.exit(1); });
