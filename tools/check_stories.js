// Checks the story library and writes STORIES.md, a readable copy for review.
// Run from the s1-assignment folder:   node tools/check_stories.js

const fs = require("fs");
const path = require("path");
const { STORIES, FEELINGS } = require("../charioteer/js/stories.js");

const LIMITS = { story: [35, 80], forYou: [10, 40], line: [3, 12] };
const EPICS = ["Mahabharata", "Ramayana"];
const feelingIds = new Set(FEELINGS.map((f) => f.id));
const words = (s) => s.trim().split(/\s+/).length;
// The bundled fonts only carry the Latin subset; anything outside it would fall back to another font.
const outsideFont = (s) => [...s].filter((ch) => {
  const c = ch.codePointAt(0);
  return !((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || (c >= 0x2000 && c <= 0x206f));
});

const problems = [];
const seen = new Set();
for (const s of STORIES) {
  const where = s.id || "(story with no id)";
  for (const key of ["id", "epic", "book", "title", "feelings", "story", "forYou", "line"]) {
    if (!s[key] || (Array.isArray(s[key]) && !s[key].length)) problems.push(`${where}: missing ${key}`);
  }
  if (seen.has(s.id)) problems.push(`${where}: id used twice`);
  seen.add(s.id);
  if (!EPICS.includes(s.epic)) problems.push(`${where}: epic must be ${EPICS.join(" or ")}`);
  for (const f of s.feelings || []) if (!feelingIds.has(f)) problems.push(`${where}: unknown feeling "${f}"`);
  for (const [key, [lo, hi]] of Object.entries(LIMITS)) {
    if (!s[key]) continue;
    const n = words(s[key]);
    if (n < lo || n > hi) problems.push(`${where}: ${key} is ${n} words (aim for ${lo}-${hi})`);
  }
  for (const key of ["title", "story", "forYou", "line", "note", "book"]) {
    const bad = s[key] ? outsideFont(s[key]) : [];
    if (bad.length) problems.push(`${where}: ${key} has characters the font can't draw: ${bad.join(" ")}`);
  }
}

console.log(`${STORIES.length} stories: ` +
  EPICS.map((e) => `${STORIES.filter((s) => s.epic === e).length} ${e}`).join(", "));
console.log("Stories per feeling:");
for (const f of FEELINGS) {
  const n = STORIES.filter((s) => s.feelings.includes(f.id)).length;
  console.log(`  ${f.label.padEnd(16)} ${n}${n < 3 ? "   <- fewer than 3" : ""}`);
  if (n < 3) problems.push(`feeling "${f.id}" has only ${n} stories`);
}
const longest = [...STORIES].sort((a, b) => words(b.story) - words(a.story))[0];
console.log(`Longest story: ${longest.id} (${words(longest.story)} words)`);

// Readable review copy
const label = Object.fromEntries(FEELINGS.map((f) => [f.id, f.label]));
let md = "# Charioteer: the 30 stories\n\n" +
  "Generated from `charioteer/js/stories.js` by `tools/check_stories.js`. Edit the .js file, not this one.\n\n" +
  "The line at the end of each card is our own takeaway, not a quote from the epics.\n";
for (const epic of EPICS) {
  md += `\n## ${epic}\n`;
  for (const s of STORIES.filter((x) => x.epic === epic)) {
    md += `\n### ${s.title}\n\n*${s.book}. Feelings: ${s.feelings.map((f) => label[f]).join(", ")}. id: \`${s.id}\`*\n\n` +
      `${s.story}\n\n**For you today.** ${s.forYou}\n\n> ${s.line}\n` +
      (s.note ? `\nNote: ${s.note}\n` : "");
  }
}
fs.writeFileSync(path.join(__dirname, "..", "STORIES.md"), md);
console.log("Wrote STORIES.md");

if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  problems.forEach((p) => console.log("  - " + p));
  process.exit(1);
}
console.log("\nAll checks passed.");
