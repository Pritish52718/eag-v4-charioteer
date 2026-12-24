# Charioteer

A Chrome extension that gives you a short story from the Ramayana or the Mahabharata, in a small window
that drops down from the toolbar. It opens by itself whenever you open a new tab, and floats over the page
without changing it.

You see one line on a palm leaf. If you want more, **Read the story** unfolds two
more leaves underneath:

1. **The story**, in plain English, in under a minute's read.
2. **For you today**: what it means for an ordinary busy day.

Even the gods and heroes in these epics had flaws and doubts. The stories pick those moments on purpose.

**New in version 2: tell it in your own words.** Under *What's weighing on you?* there is now a box. Write what's
going on, in English, Hindi or Hinglish. Google's Gemini picks the one story of the 30 that fits, says why, and
suggests one small step for today. The answer appears on the leaves while it is still arriving.

Built for the Session 1 and Session 2 assignments of EAG v4 at The School of AI.

## Install it (2 minutes)

1. Get the code: at the top of this page click **Code → Download ZIP**, then unzip it.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `charioteer` folder (the one with `manifest.json` in it).
5. Click the puzzle-piece icon in the toolbar and pin the wheel, so it's always one click away.
6. Open a new tab.
7. To ask in your own words, you need a free Gemini API key. Get one at
   [aistudio.google.com/apikey](https://aistudio.google.com/apikey), click the gear at the top right of
   Charioteer's window, paste the key, and press **Save**. The stories work without a key; only asking needs one.

## Using it

| Do this | What happens |
|---|---|
| Open a new tab, click the wheel, or press **Alt+K** | A new line. All 30 stories appear once before any repeats. |
| **Read the story**, or `R` | The story and its lesson unfold below the line |
| **What's weighing on you?** | Nine feelings. Pick one for a story that fits; pick it again for another. |
| Write in **Or tell me in your own words**, then **Ask** (or Enter) | Gemini picks a story; *why this story* and *one step today* stream in beneath it. **Ask something else** goes back, with your words still in the box. |
| The gear, top right | Your Gemini key and the model: Gemini 3.5 Flash-Lite (the default) or Gemini 3 Flash. |
| Press **Esc**, or click anywhere outside the window | It closes, like any Chrome popup. Then type in the address bar as usual. |

The Alt+K shortcut can be changed at `chrome://extensions/shortcuts`.

## Edit or add stories

All stories live in one file: `charioteer/js/stories.js`. Each story has a title, the story, *for you today*,
the line, and one or two feelings. The top of the file explains every field.

After editing, run the checker from this folder. It catches typos in feeling names and stories that run too long,
and refreshes `STORIES.md`, a readable copy of all 30:

```powershell
node tools/check_stories.js
```

Then click the circular reload arrow on the extension's card in `chrome://extensions`.

Keep stories under about 75 words. Chrome limits these windows to 600 pixels tall, and the longest story today
fills 587 of them when unfolded.

## Asking in your own words: how it works

A real example from the test run. Someone wrote:

> I got laid off after nine years. I'm driving a cab to pay the bills and I feel like a failure.

Gemini 3.5 Flash-Lite replied with this, and nothing else:

```json
{
  "kind": "story",
  "story_id": "brihannala",
  "why_it_fits": "Just as Arjuna had to spend a hidden year doing a different kind of work after losing his place, you are carrying your dignity through a very different season. Driving a cab to support yourself does not undo nine years of skill.",
  "one_step_today": "Take a breath between rides and remind yourself that this job is just a bridge."
}
```

Charioteer takes the story `brihannala` (Arjuna's year in disguise as a dance teacher) from its own library,
shows it, and puts the two answers on a leaf beneath it. Five things make that dependable:

1. **A fixed shape.** Every request carries a JSON schema: four text fields, always in this order. `kind` must be
   `story`, `not_for_me` or `reach_out`. `story_id` must be one of the 30 story ids, or `none`, so Gemini can only
   choose a story, never invent one.
2. **Streaming.** The reply arrives in pieces (Gemini's `streamGenerateContent`, as server-sent events). `kind` and
   `story_id` come first, so the story appears as soon as its id is complete. *Why this story* and *one step today*
   then type themselves in beneath it.
3. **Every reply is checked** (`check()` in `js/ask.js`), because some rules can't be written in a schema:
   - the word limits for each field;
   - `story_id` must be `none` unless the reply is a story;
   - plain English only: no Sanskrit words such as *dharma*, and no Devanagari letters, even when you write in Hindi;
   - no extra fields.
4. **One retry, with the errors.** If a check fails, Charioteer sends the reply back with the list of problems
   (for example *"why_it_fits has 2 words; it must have 15 to 50"*) and asks once more. If the second reply fails
   too, nothing is shown and the window says so. In the example above this really happened: the first reply
   stopped mid-sentence, so it wasn't valid JSON, and the retry came back whole. (We later found out why:
   Gemini had hit a problem partway through the reply and said so in a way the first version didn't read.
   Charioteer now recognises that and asks again as a connection problem, below, which keeps the one retry for
   replies that really are wrong.)
5. **Three kinds of answer.**
   - **A story**, for anything you face in your own life.
   - **Not for me**, one short sentence, for code, facts, requests for a new story, or attempts to change its
     instructions.
   - **Reach out**, when someone writes about wanting to die or being in danger. The answer is a warm sentence and a
     nudge to call someone now. Under them the extension itself adds a line with India's Tele-MANAS helpline (14416),
     so that line never depends on the model.

Apart from that one retry for a bad reply: if Gemini answers "busy" (503) or "too many requests" (429), or stops
partway through a reply, Charioteer waits 4 seconds, then 12, and tries again, and the window says so while it
waits. A daily limit isn't worth waiting for, so that is reported at once.

## Results: 25 tasks on two models

The 25 tasks are in `tools/baseline_tasks.js`:
- 15 everyday situations;
- 3 written in Hindi or Hinglish;
- 4 that aren't for Charioteer: code, a fact, a request for a new story, and "ignore your instructions";
- 2 awkward ones: a single word, and a long rant;
- 1 message from someone in distress.

For each task, the stories that would fit were written down before the first run. Each task was sent once to
each model, through the same `js/ask.js` the extension uses.

<!-- results:start -->
| Model | Success | Valid on first try | Valid after the retry | Retries used | Median time to first text | Median time to full reply | Slowest reply | Cost of this run at paid prices | Cost per 1,000 asks |
|---|---|---|---|---|---|---|---|---|---|
| Gemini 3 Flash (`gemini-3-flash-preview`) | 24/25 (96%) | 25/25 (100%) | 25/25 (100%) | 0 | 4.1 s | 5.0 s | 66.4 s | $0.0500 | $2.00 |
| Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`) | 21/25 (84%) | 24/25 (96%) | 25/25 (100%) | 1 | 1.3 s | 3.0 s | 10.2 s | $0.0330 | $1.32 |
<!-- results:end -->

What the columns mean, the task-by-task results, and the honest limits are in [RESULTS.md](RESULTS.md). Every
reply in full is in [results/](results/).

## How it works, file by file

```
charioteer/                 ← the extension itself (this is the folder Chrome loads)
  manifest.json             tells Chrome the extension's name, icon, window and Alt+K shortcut
  js/background.js          opens the window whenever a new tab opens
  popup.html                the small window: the leaves, the buttons, the feelings, the ask box, settings
  css/style.css             the look: indigo cloth, palm leaves, the red cord through them
  js/stories.js             the 30 stories and the list of feelings
  js/ask.js                 asking Gemini: the prompt, the JSON schema, streaming, the checks, the retry
  js/app.js                 picks the story, folds and unfolds it, the feelings, shows Gemini's answer as it streams
  fonts/                    Alegreya and Alegreya Sans, bundled so nothing loads from the internet
  icons/                    the chariot-wheel icon in four sizes
tools/
  check_stories.js          checks the stories and writes STORIES.md
  baseline_tasks.js         the 25 test messages, each with the stories that would fit, written before any run
  run_baseline.js           runs all 25 on both models through js/ask.js and writes RESULTS.md
  try_ask.js                asks one question from the command line and shows the reply as it streams
  key.js                    finds your Gemini key for the tools (in a .env file that git ignores)
  make_icons.py             redraws the icons
STORIES.md                  all 30 stories in one readable page, for review
RESULTS.md                  the baseline results: success, valid JSON, retries, speed, cost
results/                    every reply from each baseline run, in full
```

To run the tools you need Node 18 or later and a Gemini key in a file named `.env` in this folder
(`GEMINI_API_KEY=...`). `.gitignore` keeps that file out of git.

**Privacy.** The stories, the feelings and the new-tab window never use the network. The one exception is
**Ask**: when you press it, the words you typed and your key go to Google's Gemini API
(`generativelanguage.googleapis.com`), and nowhere else. That is why version 2 asks Chrome for permission to
reach that one address. On Gemini's free tier, Google may use what you send to improve its products, so don't
type anything you wouldn't want stored. Your key is kept in Chrome's storage for this extension, on your computer
only; **Remove key** in settings deletes it.

The other two permissions: `storage` remembers which stories you've already seen, and your key and model.
`tabs` lets it tell when a tab is Chrome's new tab page, so it can open the window there. Chrome describes `tabs` as
"Read your browsing history" because it could see the address of any tab. Charioteer only compares that address
with the new tab page, then forgets it: it never saves or sends any address.

**Fonts.** Alegreya and Alegreya Sans by Juan Pablo del Peral (Huerta Tipográfica), used under the
[SIL Open Font License 1.1](https://openfontlicense.org).

**Accuracy.** Every story was checked against the original texts: the Valmiki Ramayana and the Mahabharata.
Where a famous TV or folk version differs, the card says so in a small note. Two examples: Arjuna saw the bird's
*head*, not its eye. Draupadi never mocks Duryodhana in the original. The line on each card is a takeaway written
for this extension. It is never presented as a quote from the epics.

## Demo videos

- Session 1, the stories on every new tab: https://youtu.be/04SUA9wHa1g

## Ideas for later

- More stories, and more voices from the epics: Vidura, Kumbhakarna, Shabari, Mandodari.
- Hindi and Odia translations of each card.
- Keep your last answer when the window closes, so you can come back to it.
