// Fails when source breaks a platform rule:
//   1. No em-dash character anywhere in user-facing source.
//   2. No money amounts: no currency symbols, codes or "price"-style figures.
// Usage: node scripts/check-design-rules.mjs  (exit 1 on any finding)

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOTS = ["app", "components", "lib"];
const EXT = /\.(tsx?|jsx?|css|md)$/;

const rules = [
  { name: "em-dash", re: /\u2014/g },
  { name: "currency symbol", re: /[$\u20A8\u20B9\u20AC\u00A3]\s?\d/g },
  { name: "currency code", re: /\b(?:Rs\.?|PKR|USD|INR|EUR|GBP)\s?\d/g },
  { name: "currency word", re: /\b\d[\d,]*\s?(?:rupees|dollars)\b/gi },
];

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (EXT.test(name)) files.push(p);
  }
};
ROOTS.forEach(walk);

let problems = 0;
for (const file of files) {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const { name, re } of rules) {
      re.lastIndex = 0;
      // Template placeholders like `${x}` are code, not money.
      const text = name === "currency symbol" ? line.replace(/\$\{/g, "") : line;
      if (re.test(text)) {
        problems++;
        console.log(`${relative(process.cwd(), file)}:${i + 1}  ${name}: ${line.trim().slice(0, 120)}`);
      }
    }
  });
}

if (problems) {
  console.log(`\n${problems} design-rule problem(s) in ${files.length} files.`);
  process.exit(1);
}
console.log(`Design rules OK (${files.length} files checked).`);
