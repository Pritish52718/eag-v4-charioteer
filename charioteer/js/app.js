// Charioteer: the small window that opens from the wheel icon in Chrome's toolbar.
// It opens on one line. "Read the story" unfolds the story and its lesson underneath.
// Nothing leaves the browser: the only thing stored is which stories you've already seen.

(() => {
  "use strict";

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

  // Stories are typed with straight quotes; show them as curly ones.
  const smart = (s) => s
    .replace(/(^|[\s(\[—])"/g, "$1“").replace(/"/g, "”")
    .replace(/(^|[\s(\[—])'/g, "$1‘").replace(/'/g, "’");
  const setText = (id, text) => { $(id).textContent = smart(text); };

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

  // ── Read the story ──────────────────────────────────
  function setView(view) {
    document.body.dataset.view = view;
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
    $("feelings-q").setAttribute("aria-expanded", String(feelingsOpen));
  }

  async function chooseFeeling(f) {
    feeling = f;
    renderChips();
    await show(drawForFeeling(f));
  }

  // ── Start ───────────────────────────────────────────
  async function start() {
    recent = await store.get("recent", []);
    renderChips();
    $("toggle-story").addEventListener("click", toggleView);
    $("feelings-q").addEventListener("click", () => { feelingsOpen = !feelingsOpen; renderChips(); });
    document.addEventListener("keydown", (e) => {
      if (e.key.toLowerCase() === "r" && !e.metaKey && !e.ctrlKey && !e.altKey) toggleView();
    });
    await show(await drawFromBag());
  }

  start();
})();
