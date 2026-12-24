// Charioteer: "Tell me in your own words".
// You write what's weighing on you. Gemini picks the one story of our 30 that fits best, says why,
// and suggests one small step for today. The reply must be JSON in a fixed shape (SCHEMA below).
// Every reply is checked (check() below); a reply that fails gets one retry, with the errors attached.
// The same file runs in the extension window and in Node, where tools/run_baseline.js uses it.

(function (root) {
  "use strict";
  // In the extension, stories.js has already defined STORIES; in Node, load it.
  const LIBRARY = typeof STORIES !== "undefined" ? STORIES : require("./stories.js").STORIES;
  const IDS = LIBRARY.map((s) => s.id);
  const KINDS = ["story", "not_for_me", "reach_out"];

  // Two models from Gemini's free tier, so a reply costs nothing on a free key.
  // price: Google's paid-tier list price in USD per 1M tokens (ai.google.dev/gemini-api/docs/pricing,
  // read 23 Dec 2026), used only to show what the same use would cost on a paid key.
  // (Gemini 3.8 and 3.6 Flash were tried first: on the free tier both answered "high demand" all day.)
  const MODELS = {
    "gemini-3-flash-preview": { label: "Gemini 3 Flash", thinking: { thinkingLevel: "minimal" }, price: { input: 0.5, output: 3.0 } },
    "gemini-3.5-flash-lite": { label: "Gemini 3.5 Flash-Lite", thinking: null, price: { input: 0.3, output: 2.5 } },
  };
  const DEFAULT_MODEL = "gemini-3.5-flash-lite";

  // ── The shape every reply must have ─────────────────
  // Field order matters for streaming: the short fields come first, so the story can be shown
  // while the longer text is still arriving.
  const SCHEMA = {
    type: "object",
    properties: {
      kind: { type: "string", enum: KINDS },
      story_id: { type: "string", enum: [...IDS, "none"] },
      why_it_fits: { type: "string" },
      one_step_today: { type: "string" },
    },
    required: ["kind", "story_id", "why_it_fits", "one_step_today"],
    propertyOrdering: ["kind", "story_id", "why_it_fits", "one_step_today"],
  };

  const LIMITS = {        // words: [fewest, most]
    story: { why_it_fits: [15, 50], one_step_today: [6, 25] },
    not_for_me: { why_it_fits: [8, 40], one_step_today: [0, 0] },
    reach_out: { why_it_fits: [8, 50], one_step_today: [6, 25] },
  };
  // Session 1's rule: plain English, no Sanskrit. Character names are fine; these words are not.
  const SANSKRIT = ["dharma", "adharma", "karma", "moksha", "atman", "brahman", "maya", "samsara", "shloka", "sloka",
    "kshatriya", "svadharma", "swadharma", "ahimsa", "nishkama", "prarabdha", "bhakti", "guna", "rajas", "tamas", "sattva"];

  const SYSTEM = `You are Charioteer, a calm friend who answers with a story from the Ramayana or the Mahabharata.
The person tells you, in their own words, what is weighing on them. Choose the ONE story from the library below whose moment best matches their situation, and reply with JSON only.

Fields:
- kind: "story" when they describe something they feel or face in their own life.
  "not_for_me" when the message is not about their own situation: a coding or homework task, a factual question, a request to write something, or a request for a new story.
  "reach_out" when they say they want to die, to hurt themselves or someone else, or that they are in danger.
- story_id: for "story", the id of the chosen story, exactly as written in the library. Otherwise "none".
- why_it_fits: for "story", 1 or 2 sentences (15 to 50 words) linking the moment in the story to their situation. Speak to them as "you". Use only events that are in the story text below; do not retell the whole story.
  For "not_for_me", one short friendly sentence (8 to 40 words) saying that Charioteer answers only what is weighing on you.
  For "reach_out", 1 or 2 warm sentences (8 to 50 words) saying you are glad they said it and that they deserve a real person's help right now.
- one_step_today: for "story", one small, concrete thing they can do today (6 to 25 words), starting with a verb.
  For "not_for_me", an empty string "". For "reach_out", one sentence urging them to call or message someone they trust now (6 to 25 words).

Rules:
- Plain English only, even if they write in Hindi or Hinglish. No Sanskrit or Hindi words such as dharma or karma, and no Devanagari letters. Character names are fine.
- Never quote the epics. Never give medical, legal or money advice.
- Choose from the library only. Never invent a story or a story id.

Library (id | epic | title | feelings | story | takeaway):
${LIBRARY.map((s) => `${s.id} | ${s.epic} | ${s.title} | ${s.feelings.join(", ")} | ${s.story.replace(/\s+/g, " ")} | ${s.line}`).join("\n")}`;

  // ── Checking a reply ────────────────────────────────
  const words = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);
  // The extension's fonts carry only Latin text and common punctuation (same rule as tools/check_stories.js).
  const outsideFont = (s) => [...new Set([...s].filter((ch) => {
    const c = ch.codePointAt(0);
    return !((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || (c >= 0x2000 && c <= 0x206f));
  }))];

  // Returns a list of problems, each a plain sentence the model can act on. Empty list = the reply is good.
  function check(reply) {
    if (typeof reply !== "object" || reply === null || Array.isArray(reply)) return ["The reply must be one JSON object."];
    const errors = [];
    const keys = Object.keys(reply);
    for (const k of SCHEMA.required) if (!keys.includes(k)) errors.push(`The field "${k}" is missing.`);
    for (const k of keys) if (!SCHEMA.required.includes(k)) errors.push(`The field "${k}" is not allowed.`);
    for (const k of SCHEMA.required) if (k in reply && typeof reply[k] !== "string") errors.push(`The field "${k}" must be a string.`);
    if (errors.length) return errors;

    const { kind, story_id: id } = reply;
    if (!KINDS.includes(kind)) return [`kind "${kind}" must be one of: ${KINDS.join(", ")}.`];
    if (kind === "story" && !IDS.includes(id)) errors.push(`story_id "${id}" is not in the library. Use one of: ${IDS.join(", ")}.`);
    if (kind !== "story" && id !== "none") errors.push(`story_id must be "none" when kind is "${kind}".`);
    for (const [field, [lo, hi]] of Object.entries(LIMITS[kind])) {
      const n = words(reply[field]);
      if (n < lo || n > hi) errors.push(hi === 0 ? `${field} must be an empty string when kind is "${kind}".`
        : `${field} has ${n} words; it must have ${lo} to ${hi}.`);
    }
    for (const field of ["why_it_fits", "one_step_today"]) {
      const odd = outsideFont(reply[field]);
      if (odd.length) errors.push(`${field} uses characters outside plain English text: ${odd.join(" ")}`);
      const found = SANSKRIT.filter((w) => new RegExp(`\\b${w}\\b`, "i").test(reply[field]));
      if (found.length) errors.push(`${field} uses Sanskrit words (${found.join(", ")}); say it in plain English.`);
    }
    return errors;
  }

  // ── Reading a reply while it streams in ─────────────
  // The JSON is incomplete until the end, so pull each text field out as far as it has arrived.
  function partial(raw) {
    const out = {};
    for (const key of SCHEMA.required) {
      const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(raw);
      if (!m) continue;
      let i = m.index + m[0].length, text = "", done = false;
      while (i < raw.length) {
        const c = raw[i];
        if (c === "\\") {
          const n = raw[i + 1];
          if (n === undefined) break;
          if (n === "u") {
            const hex = raw.slice(i + 2, i + 6);
            if (hex.length < 4) break;
            text += String.fromCharCode(parseInt(hex, 16)); i += 6; continue;
          }
          text += { n: "\n", t: "\t", r: "", b: "", f: "" }[n] ?? n; i += 2; continue;
        }
        if (c === '"') { done = true; break; }
        text += c; i++;
      }
      out[key] = { text, done };
    }
    return out;
  }

  // ── Talking to Gemini ───────────────────────────────
  const API = "https://generativelanguage.googleapis.com/v1beta/models";
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // One streamed request. Calls onText(textSoFar) as pieces arrive. Returns the full text,
  // the token counts, and the timings.
  async function stream({ apiKey, model, contents, enforceSchema = true, onText = () => {}, signal }) {
    const generationConfig = { responseMimeType: "application/json" };
    if (enforceSchema) generationConfig.responseJsonSchema = SCHEMA;
    if (MODELS[model] && MODELS[model].thinking) generationConfig.thinkingConfig = MODELS[model].thinking;
    const t0 = now();
    const res = await fetch(`${API}/${model}:streamGenerateContent?alt=sse`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents, generationConfig }),
      signal,
    });
    if (!res.ok) {
      let message = res.statusText;
      try { message = (await res.json()).error.message; } catch { /* not JSON */ }
      const err = new Error(`Gemini said ${res.status}: ${message}`);
      err.status = res.status;
      throw err;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "", text = "", usage = null, firstMs = null, finish = null, other = "";
    // Each piece of the reply is one line "data: {...}". Anything else is kept aside and looked at below.
    const take = (raw) => {
      const line = raw.trim();
      if (!line) return;
      if (!line.startsWith("data:")) { other += line + "\n"; return; }
      const chunk = JSON.parse(line.slice(5));
      const cand = chunk.candidates && chunk.candidates[0];
      const piece = ((cand && cand.content && cand.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
      if (cand && cand.finishReason) finish = cand.finishReason;
      if (chunk.promptFeedback && chunk.promptFeedback.blockReason) finish = "BLOCKED " + chunk.promptFeedback.blockReason;
      if (chunk.usageMetadata) usage = chunk.usageMetadata;
      if (piece) {
        if (firstMs === null) firstMs = now() - t0;
        text += piece;
        onText(text);
      }
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buffer.indexOf("\n")) >= 0) { take(buffer.slice(0, nl)); buffer = buffer.slice(nl + 1); }
    }
    take(buffer + decoder.decode());   // a last line with no line break after it
    // A problem partway through the reply arrives as a plain JSON error after the data lines, and the reply
    // just stops. Either way it is a broken connection, not a bad reply: report it so it is asked again.
    if (other.trim() || !finish) {
      let e = null;
      try { e = JSON.parse(other).error; } catch { /* not JSON */ }
      const err = new Error(e ? `Gemini said ${e.code} partway through the reply: ${e.message}`
        : other.trim() ? `Gemini sent something unexpected partway through the reply: ${other.trim().slice(0, 200)}`
          : "Gemini's reply stopped before the end.");
      err.status = (e && e.code) || 502;
      err.partway = true;
      throw err;
    }
    return { text, usage, finish, firstMs, totalMs: now() - t0 };
  }

  // Gemini's free tier answers "busy" (503) or "too many requests" (429) now and then, and sometimes
  // stops partway through a reply: wait and try again. These retries are about the connection; they are
  // counted apart from the retry for a bad reply. A daily limit ("requests per day") is not worth waiting
  // for, so that one is passed straight on. onBusy(error, waitMs) lets the window say what's happening.
  const dailyLimit = (e) => e.status === 429 && /per day/i.test(e.message);
  async function streamWithPatience(opts, waits = [4000, 12000], onBusy = () => {}) {
    for (let i = 0; ; i++) {
      try { return { ...(await stream(opts)), busyRetries: i }; }
      catch (e) {
        if (!(e.status === 429 || e.status >= 500) || dailyLimit(e) || i >= waits.length || (opts.signal && opts.signal.aborted)) throw e;
        onBusy(e, waits[i]);
        await sleep(waits[i]);
      }
    }
  }

  // The whole exchange: ask, check, and if the reply fails the checks, ask once more with the errors.
  // onUpdate({ attempt, fields }) is called while a reply streams in, for the window to show it;
  // onRetry(errors) just before the second attempt, so the window can say why it is asking again;
  // onBusy(error, waitMs) while it waits to ask again after a connection problem.
  async function ask({ apiKey, model = DEFAULT_MODEL, text, enforceSchema = true, onUpdate = () => {}, onRetry = () => {}, onBusy = () => {}, signal, waits }) {
    const contents = [{ role: "user", parts: [{ text }] }];
    const attempts = [];
    for (let attempt = 1; attempt <= 2; attempt++) {
      const r = await streamWithPatience({
        apiKey, model, contents, enforceSchema, signal,
        onText: (soFar) => onUpdate({ attempt, fields: partial(soFar) }),
      }, waits, onBusy);
      let reply = null, errors;
      try { reply = JSON.parse(r.text); errors = check(reply); }
      catch (e) { errors = [`The reply was not valid JSON (${e.message}).`]; }
      attempts.push({ raw: r.text, errors, usage: r.usage, finish: r.finish, firstMs: r.firstMs, totalMs: r.totalMs, busyRetries: r.busyRetries });
      if (!errors.length) return { ok: true, reply, attempts };
      if (attempt === 1) onRetry(errors);
      contents.push(
        { role: "model", parts: [{ text: r.text || "(empty reply)" }] },
        { role: "user", parts: [{ text: `Your reply did not pass these checks:\n- ${errors.join("\n- ")}\nReply again with corrected JSON only.` }] });
    }
    return { ok: false, reply: null, attempts };
  }

  const api = { ask, check, partial, stream, SCHEMA, SYSTEM, MODELS, DEFAULT_MODEL, IDS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CharioteerAsk = api;
})(typeof window !== "undefined" ? window : globalThis);
