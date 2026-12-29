/**
 * Collects the licences of everything in the Windows app that others made, for scripts/build-desktop.mjs.
 *
 * Next.js mixes packages into its own files, so what ships can't be read off the folder. This lists every package the
 * app may use (all non-development ones in package-lock.json), which is more than needed but never too little.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const LICENCE_FILE = /^(licen[cs]e|copying|notice|third-?party)/i;
/** Development packages whose own code still ends up in the app. */
const ALSO = ["node_modules/tailwindcss"];
/** Not in the installer (see build-desktop.mjs). */
const LEFT_OUT = /^node_modules\/(sharp|@img\/.+)$/;
/** For packages that say MIT but come without the text. */
const mit = (owner) => `MIT License

Copyright (c) ${owner}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const textsIn = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && LICENCE_FILE.test(f.name) && !/\.(js|cjs|mjs|ts|map)$/i.test(f.name))
    .map((f) => readFileSync(join(dir, f.name), "utf8").replace(/\r\n/g, "\n").trim())
    .filter(Boolean);

/** Returns the text, and how many packages it covers. Throws when a package's licence can't be found. */
export function thirdPartyLicences(root) {
  /** licence text → names; many packages share one */
  const byText = new Map();
  const add = (name, texts) => {
    const text = [...new Set(texts)].join("\n\n");
    byText.set(text, (byText.get(text) ?? new Set()).add(name));
  };
  const missing = [];
  let count = 0;

  const lock = readJson(join(root, "package-lock.json")).packages;
  for (const [path, entry] of Object.entries(lock)) {
    if (!path || LEFT_OUT.test(path) || ((entry.dev || entry.devOptional) && !ALSO.includes(path))) continue;
    const dir = join(root, path);
    if (!existsSync(dir)) continue; // for another system
    const { name, version, license, author, homepage } = readJson(join(dir, "package.json"));
    const label = `${name} ${version} (${license})`;
    const texts = textsIn(dir);
    const owner = typeof author === "string" ? author : author?.name;
    if (texts.length) add(label, texts);
    else if (license === "MIT") add(label, [mit(owner ?? `the authors of ${name}${homepage ? ` (${homepage})` : ""}`)]);
    else missing.push(label);
    count++;
  }

  // packages that Next.js carries inside itself
  const compiled = join(root, "node_modules", "next", "dist", "compiled");
  for (const f of readdirSync(compiled, { recursive: true, withFileTypes: true })) {
    if (!f.isFile() || f.name !== "LICENSE") continue;
    const name = f.parentPath.slice(compiled.length + 1).replaceAll("\\", "/");
    add(`${name} (inside Next.js)`, [readFileSync(join(f.parentPath, f.name), "utf8").replace(/\r\n/g, "\n").trim()]);
    count++;
  }

  // texts that aren't in any package, such as the fonts'
  const own = join(root, "desktop", "licences");
  for (const f of readdirSync(own)) {
    add(f.replace(/\.txt$/, "").replaceAll("-", " "), [readFileSync(join(own, f), "utf8").replace(/\r\n/g, "\n").trim()]);
    count++;
  }

  if (missing.length) throw new Error(`No licence text found for:\n  ${missing.join("\n  ")}\nAdd it to desktop/licences/ or leave the package out.`);
  const line = "=".repeat(100);
  const parts = [...byText].map(([text, names]) => `${line}\n${[...names].sort().join("\n")}\n${"-".repeat(100)}\n\n${text}\n`);
  const intro = `LocalLead uses the software and fonts below, made by others. Their licences follow.
Electron and Chromium, which show the window, have theirs in LICENSE.electron.txt and LICENSES.chromium.html.
`;
  return { text: `${intro}\n${parts.join("\n")}`.replace(/\n/g, "\r\n"), count };
}
