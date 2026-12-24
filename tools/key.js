// Finds the Gemini API key for the tools: the GEMINI_API_KEY environment variable, or a .env file
// in this repo or the folder above it. .env is in .gitignore, so the key never reaches GitHub.
const fs = require("fs");
const path = require("path");

module.exports = function geminiKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim();
  for (const dir of [path.join(__dirname, ".."), path.join(__dirname, "..", "..")]) {
    const file = path.join(dir, ".env");
    if (!fs.existsSync(file)) continue;
    const m = fs.readFileSync(file, "utf8").match(/^\s*GEMINI_API_KEY\s*=\s*["']?([^"'\s#]+)/m);
    if (m) return m[1];
  }
  throw new Error("No Gemini key: set GEMINI_API_KEY, or put GEMINI_API_KEY=... in a .env file (never commit it).");
};
