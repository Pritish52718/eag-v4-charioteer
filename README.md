# Charioteer

A Chrome extension that gives you a short story from the Ramayana or the Mahabharata, in a small window
that drops down from the toolbar. It opens by itself whenever you open a new tab, and floats over the page
without changing it.

You see one line on a palm leaf. If you want more, **Read the story** unfolds two
more leaves underneath:

1. **The story**, in plain English, in under a minute's read.
2. **For you today**: what it means for an ordinary busy day.

Even the gods and heroes in these epics had flaws and doubts. The stories pick those moments on purpose.

Built for the Session 1 assignment of EAG v4 at The School of AI.

## Install it (2 minutes)

1. Get the code: at the top of this page click **Code → Download ZIP**, then unzip it.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `charioteer` folder (the one with `manifest.json` in it).
5. Click the puzzle-piece icon in the toolbar and pin the wheel, so it's always one click away.
6. Open a new tab.

## Using it

| Do this | What happens |
|---|---|
| Open a new tab, click the wheel, or press **Alt+K** | A new line. All 30 stories appear once before any repeats. |
| **Read the story**, or `R` | The story and its lesson unfold below the line |
| **What's weighing on you?** | Nine feelings. Pick one for a story that fits; pick it again for another. |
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

## How it works, file by file

```
charioteer/                 ← the extension itself (this is the folder Chrome loads)
  manifest.json             tells Chrome the extension's name, icon, window and Alt+K shortcut
  js/background.js          opens the window whenever a new tab opens
  popup.html                the small window: the leaves, the button, the feelings
  css/style.css             the look: indigo cloth, palm leaves, the red cord through them
  js/stories.js             the 30 stories and the list of feelings
  js/app.js                 picks the story, folds and unfolds it, handles the feelings
  fonts/                    Alegreya and Alegreya Sans, bundled so nothing loads from the internet
  icons/                    the chariot-wheel icon in four sizes
tools/
  check_stories.js          checks the stories and writes STORIES.md
  make_icons.py             redraws the icons
STORIES.md                  all 30 stories in one readable page, for review
```

**Privacy.** It asks for two permissions. `storage` remembers which stories you've already seen. `tabs`
lets it tell when a tab is Chrome's new tab page, so it can open the window there. Chrome describes `tabs` as
"Read your browsing history" because it could see the address of any tab. Charioteer only compares that address
with the new tab page, then forgets it: it never saves or sends any address, and makes no network requests at all.

**Fonts.** Alegreya and Alegreya Sans by Juan Pablo del Peral (Huerta Tipográfica), used under the
[SIL Open Font License 1.1](https://openfontlicense.org).

**Accuracy.** Every story was checked against the original texts: the Valmiki Ramayana and the Mahabharata.
Where a famous TV or folk version differs, the card says so in a small note. Two examples: Arjuna saw the bird's
*head*, not its eye. Draupadi never mocks Duryodhana in the original. The line on each card is a takeaway written
for this extension. It is never presented as a quote from the epics.

## Demo video plan (about 60 seconds)

1. **Hook, 0:00.** "We open dozens of new tabs a day. What if each one gave you twenty seconds of clarity?" Open a new tab: the line is already there.
2. **The line, 0:10.** Let it sit for a second. Click outside the window: it's gone, and your work is untouched.
3. **The story, 0:20.** Press Alt+K, then *Read the story*. Read the Arjuna card: story, *for you today*, the line.
4. **Feelings, 0:40.** Close it, open *What's weighing on you?*, pick *Overwhelmed*, and get "See only the bird".
5. **Trust, 0:50.** Show a note where TV differs from the text. Say that nothing leaves the browser.

## Ideas for version 2

- More stories, and more voices from the epics: Vidura, Kumbhakarna, Shabari, Mandodari.
- Hindi and Odia translations of each card.
