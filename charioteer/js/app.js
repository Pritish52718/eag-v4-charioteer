// Charioteer: the small window that opens from the wheel icon in Chrome's toolbar.
// It opens on one line. "Read the story" unfolds the story and its lesson underneath.
// "What's weighing on you?" offers feelings to pick from, or a box to say it in your own words:
// Gemini then picks the story that fits (js/ask.js), and its answer streams in as it arrives.
// Stored in this browser only: the stories you've seen, and your Gemini key and model if you add one.
// What you type leaves the browser only when you press Ask, and goes only to Google's Gemini API.

(() => {
  "use strict";

  const { ask, MODELS, DEFAULT_MODEL } = CharioteerAsk;
  const byId = new Map(STORIES.map((s) => [s.id, s]));
  const $ = (id) => document.getElementById(id);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── Storage ─────────────────────────────────────────
  // chrome.storage when running as the extension; localStorage when the page is opened as a plain file
  // (handy for previewing the design without installing anything).
  const hasChrome = typeof chrome !== "undefined" && chrome.storage;
  const store = {
    async get(key, fallback) {
      if (hasChrome) return (await chrome.storage.local.get(key))[key] ?? fallback;
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch { return fallback; }
    },
    async set(key, value) {
      if (hasChrome) return chrome.storage.local.set({ [key]: value });
      try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ }
    },
  };

  // ── State ───────────────────────────────────────────
  let currentId = null;
  let recent = [];            // last stories shown, so a feeling doesn't repeat itself
  let feeling = null;         // the feeling the current story was picked for, if any
  let feelingsOpen = false;   // is the row of feelings showing?
  let gemini = { key: "", model: DEFAULT_MODEL };
  let asking = null;          // the AbortController of the question in flight, if any
  let askAfterSave = false;   // Ask was pressed before a key was added: ask once it's saved

  // Stories are typed with straight quotes; show them as curly ones.
  const smart = (s) => s
    .replace(/(^|[\s(\[—])"/g, "$1“").replace(/"/g, "”")
    .replace(/(^|[\s(\[—])'/g, "$1‘").replace(/'/g, "’");
  const setText = (id, text) => { $(id).textContent = smart(text); };
  const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;

  const shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  // ── Choosing a story ────────────────────────────────
  // Each time the window opens, deal the next story from a shuffled "bag",
  // so all 30 appear once before any repeats.
  async function drawFromBag() {
    let bag = (await store.get("bag", [])).filter((id) => byId.has(id));
    if (!bag.length) {
      bag = shuffle([...byId.keys()]);
      const last = recent[0];
      if (bag[0] === last && bag.length > 1) bag.push(bag.shift());  // no repeat across rounds
    }
    const id = bag.shift();
    await store.set("bag", bag);
    return id;
  }

  // For a feeling: pick among its stories, preferring ones not seen lately, never the one on screen.
  function drawForFeeling(f) {
    const pool = STORIES.filter((s) => s.feelings.includes(f) && s.id !== currentId);
    const fresh = pool.filter((s) => !recent.includes(s.id));
    const from = fresh.length ? fresh : pool;
    return from[Math.floor(Math.random() * from.length)].id;
  }

  async function show(id) {
    const first = currentId === null;
    currentId = id;
    recent = [id, ...recent.filter((r) => r !== id)].slice(0, 12);
    store.set("recent", recent);
    if (!first && !reduceMotion) {
      await Promise.all([...document.querySelectorAll(".leaf")].map((el) =>
        el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "ease-in", fill: "forwards" }).finished));
    }
    render(byId.get(id));
    settle(document.querySelectorAll(".leaf"));
  }

  function render(s) {
    setText("line", s.line);
    setText("caption", `${s.title}, from the ${s.epic}`);
    setText("source", `From the ${s.epic}, ${s.book}`);
    setText("title", s.title);
    setText("story", s.story);
    setText("for-you", s.forYou);
    const note = $("note");
    note.hidden = !s.note;
    note.textContent = s.note ? smart(s.note) : "";
    $("announce").textContent = `${smart(s.line)} ${s.title}, from the ${s.epic}.`;
  }

  // Leaves settle in one after another.
  function settle(leaves) {
    leaves.forEach((el, i) => {
      el.getAnimations().forEach((a) => a.cancel());
      if (reduceMotion) return;
      el.animate(
        [{ opacity: 0, translate: "0 10px" }, { opacity: 1, translate: "0 0" }],
        { duration: 380, delay: i * 70, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" });
    });
  }

  // ── Views: glance (one line), full (the story), asked (Gemini's answer) ──
  function setView(view) {
    document.body.dataset.view = view;
    if (view === "asked") return;
    const btn = $("toggle-story");
    btn.textContent = view === "full" ? "Close the story" : "Read the story";
    btn.setAttribute("aria-expanded", String(view === "full"));
    if (view === "full") settle(document.querySelectorAll(".leaf-story, .leaf-lesson"));
  }
  const toggleView = () => setView(document.body.dataset.view === "full" ? "glance" : "full");

  // ── Feelings ────────────────────────────────────────
  // Picking a feeling shows a story for it. Picking the same one again shows another.
  function renderChips() {
    const wrap = $("chips");
    wrap.replaceChildren();
    for (const f of FEELINGS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = f.label;
      b.setAttribute("aria-pressed", String(feeling === f.id));
      b.addEventListener("click", () => chooseFeeling(f.id));
      wrap.append(b);
    }
    wrap.hidden = !feelingsOpen;
    $("own-words").hidden = !feelingsOpen;
    $("feelings-q").setAttribute("aria-expanded", String(feelingsOpen));
  }

  async function chooseFeeling(f) {
    feeling = f;
    renderChips();
    await show(drawForFeeling(f));
  }

  // ── In your own words ───────────────────────────────
  // The reply's fields arrive in order: kind, story_id, why_it_fits, one_step_today.
  // As soon as the story id is complete the story appears; the two answers then stream in beneath it.
  const LABELS = {                       // the bold words that start each answer
    story: ["Why this story.", "One step today."],
    reach_out: ["", "Right now."],
    not_for_me: ["", ""],
  };
  let shown = { kind: null, story: null };

  function resetAnswer(status) {
    shown = { kind: null, story: null };
    $("leaf-story").hidden = true;
    $("answer-status").textContent = status;
    $("answer-status").hidden = !status;
    for (const id of ["why-p", "step-p", "help"]) $(id).hidden = true;
    for (const id of ["why", "step"]) { $(id).textContent = ""; $(id).classList.remove("streaming"); }
  }

  // fields: { kind: {text, done}, story_id: {...}, why_it_fits: {...}, one_step_today: {...} }, any of them missing
  function showFields(f) {
    const kind = f.kind && f.kind.done ? f.kind.text : null;
    if (!LABELS[kind]) return;
    if (kind !== shown.kind) {
      shown.kind = kind;
      const [whyLabel, stepLabel] = LABELS[kind];
      $("why-label").textContent = whyLabel;
      $("step-label").textContent = stepLabel;
      $("help").hidden = kind !== "reach_out";
      if (kind !== "story") $("answer-status").hidden = true;
    }
    const id = f.story_id && f.story_id.done ? f.story_id.text : null;
    if (kind === "story" && byId.has(id) && id !== shown.story) {
      shown.story = id;
      render(byId.get(id));
      $("leaf-story").hidden = false;
      $("answer-status").hidden = true;
      settle([$("leaf-story")]);
    }
    const put = (el, field) => {
      if (!field) return;
      $(`${el}-p`).hidden = false;
      $(el).textContent = smart(field.text);
      $(el).classList.toggle("streaming", !field.done);
    };
    put("why", f.why_it_fits);
    if (kind !== "not_for_me") put("step", f.one_step_today);
  }

  const asFields = (reply) => Object.fromEntries(Object.entries(reply).map(([k, v]) => [k, { text: v, done: true }]));

  // A plain sentence for whatever went wrong on the way to Gemini.
  function problem(err) {
    const s = err.status;
    if (s === 400 && /key/i.test(err.message)) return "Gemini didn't accept the key. Check it in settings (the gear, top right).";
    if (s === 401 || s === 403) return "This key isn't allowed to use that model. Check the key or the model in settings.";
    if (s === 404) return "Gemini doesn't offer that model to this key. Pick the other one in settings.";
    if (s === 429 && /per day/i.test(err.message)) return "That's all of today's free questions for this model. Pick the other model in settings, or ask again tomorrow.";
    if (s === 429) return "Gemini's free tier says too many questions for now. Wait a minute and ask again.";
    if (err.partway) return "Gemini kept stopping partway through its reply. Please ask again in a minute.";
    if (s >= 500) return "Gemini is busy right now. Ask again in a minute, or pick the other model in settings.";
    if (err.name === "TypeError") return "Couldn't reach Gemini. Check your internet connection.";
    return err.message;
  }

  async function onAsk(e) {
    e.preventDefault();
    const text = $("ask-text").value.trim();
    if (!text) { $("ask-text").focus(); return; }
    if (!gemini.key) { askAfterSave = true; openSettings("Add a free Gemini API key to ask in your own words."); return; }

    if (asking) asking.abort();
    const ctrl = (asking = new AbortController());
    const model = gemini.model;
    const label = MODELS[model].label;
    const t0 = performance.now();
    let lastKind = null;

    setView("asked");
    resetAnswer("Choosing a story for you…");
    settle([$("leaf-answer")]);
    $("leaf-answer").setAttribute("aria-busy", "true");
    $("ask-meta").textContent = `Asking ${label}…`;
    $("ask").disabled = true;

    try {
      const r = await ask({
        apiKey: gemini.key, model, text, signal: ctrl.signal,
        onUpdate: ({ fields }) => {
          if (ctrl !== asking) return;
          if (fields.kind && fields.kind.done) lastKind = fields.kind.text;
          showFields(fields);
        },
        onBusy: (err, waitMs) => {
          if (ctrl !== asking) return;
          resetAnswer(`${err.partway ? "Gemini stopped partway through its reply" : "Gemini is busy"}, so Charioteer will ask again in ${Math.round(waitMs / 1000)} seconds…`);
        },
        onRetry: (errors) => {
          if (ctrl !== asking) return;
          resetAnswer("That reply didn't pass Charioteer's checks, so it is asking again…");
          $("ask-meta").textContent = `First reply failed a check: ${errors[0]} Asking again…`;
        },
      });
      if (ctrl !== asking) return;
      const a = r.attempts;
      const timing = `first words in ${secs(a[0].firstMs ?? a[0].totalMs)}, whole reply in ${secs(performance.now() - t0)}`;
      if (r.ok) {
        showFields(asFields(r.reply));
        const checks = a.length > 1 ? `first reply failed a check (${a[0].errors[0]}), so it asked once more: passed` : "passed every check";
        $("ask-meta").textContent = `${label} · ${timing} · ${checks}`;
        const said = [r.reply.kind === "story" ? $("title").textContent + "." : "", $("why").textContent, $("step").textContent];
        $("announce").textContent = said.filter(Boolean).join(" ");
      } else {
        resetAnswer("Gemini's replies failed Charioteer's checks twice, so they aren't shown. Please ask again, perhaps in other words.");
        $("help").hidden = lastKind !== "reach_out";
        $("ask-meta").textContent = `${label} · ${timing} · still failing: ${a[a.length - 1].errors.join(" ")}`;
      }
    } catch (err) {
      if (ctrl.signal.aborted) return;
      resetAnswer(problem(err));
      $("help").hidden = lastKind !== "reach_out";
      $("ask-meta").textContent = label;
    } finally {
      if (ctrl === asking) {
        asking = null;
        $("ask").disabled = false;
        $("leaf-answer").setAttribute("aria-busy", "false");
      }
    }
  }

  // Back to the story of the day, with the box open and your words still in it.
  function askBack() {
    if (asking) { asking.abort(); asking = null; }
    $("ask").disabled = false;
    $("leaf-story").hidden = false;
    render(byId.get(currentId));
    setView("glance");
    feelingsOpen = true;
    renderChips();
    settle(document.querySelectorAll(".leaf-line"));
    $("ask-text").focus();
  }

  function updateHint() {
    $("ask-hint").textContent = gemini.key
      ? `Sent to Google's ${MODELS[gemini.model].label} when you press Ask.`
      : "To ask, first add a free Gemini key: the gear, top right.";
  }

  // ── Settings: your Gemini key and model ─────────────
  function openSettings(message = "") {
    $("key").value = gemini.key;
    $("model").value = gemini.model;
    $("settings-msg").textContent = message;
    $("remove-key").hidden = !gemini.key;
    $("stage").hidden = true;
    $("settings").hidden = false;
    $("open-settings").setAttribute("aria-expanded", "true");
    $("key").focus();
  }
  function closeSettings() {
    askAfterSave = false;
    $("settings").hidden = true;
    $("stage").hidden = false;
    $("open-settings").setAttribute("aria-expanded", "false");
  }
  async function saveSettings(e) {
    e.preventDefault();
    const key = $("key").value.trim();
    if (!key) { $("settings-msg").textContent = "Paste a key first, or press Close."; $("key").focus(); return; }
    gemini = { key, model: $("model").value };
    await store.set("gemini", gemini);
    const again = askAfterSave;
    closeSettings();
    updateHint();
    if (again) $("own-words").requestSubmit();
  }
  async function removeKey() {
    gemini = { key: "", model: gemini.model };
    await store.set("gemini", gemini);
    $("key").value = "";
    $("remove-key").hidden = true;
    $("settings-msg").textContent = "Key removed from this browser.";
    updateHint();
  }

  // ── Start ───────────────────────────────────────────
  async function start() {
    recent = await store.get("recent", []);
    const saved = await store.get("gemini", null);
    if (saved && typeof saved.key === "string") gemini = { key: saved.key, model: MODELS[saved.model] ? saved.model : DEFAULT_MODEL };
    for (const [id, m] of Object.entries(MODELS)) $("model").append(new Option(m.label, id));
    updateHint();
    renderChips();

    $("toggle-story").addEventListener("click", toggleView);
    $("feelings-q").addEventListener("click", () => { feelingsOpen = !feelingsOpen; renderChips(); });
    $("own-words").addEventListener("submit", onAsk);
    $("ask-text").addEventListener("keydown", (e) => {   // Enter asks; Shift+Enter starts a new line
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("own-words").requestSubmit(); }
    });
    $("ask-back").addEventListener("click", askBack);
    $("open-settings").addEventListener("click", () => ($("settings").hidden ? openSettings() : closeSettings()));
    $("settings-form").addEventListener("submit", saveSettings);
    $("settings-close").addEventListener("click", closeSettings);
    $("remove-key").addEventListener("click", removeKey);
    document.addEventListener("keydown", (e) => {
      if (e.target.closest("input, textarea, select")) return;   // typing, not a shortcut
      if (document.body.dataset.view === "asked" || !$("settings").hidden) return;
      if (e.key.toLowerCase() === "r" && !e.metaKey && !e.ctrlKey && !e.altKey) toggleView();
    });
    await show(await drawFromBag());
  }

  start();
})();
