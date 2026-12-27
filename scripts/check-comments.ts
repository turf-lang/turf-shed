import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const MAX_LINES = 3;

const BANNED: [RegExp, string][] = [
  [/\b(TODO|FIXME)\b/, "open an issue instead"],
  [/#\d+\b/, "issue numbers belong in the commit message"],
  [/\b20\d\d-\d\d-\d\d\b/, "dates belong in the commit message"],
  [/\b(previously|formerly|no longer)\b/i, "history belongs in the commit message"],
  [/[-=─━*]{4,}/, "no section banners"],
];

const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard", "*.ts", "*.tsx", "*.sql", "*.jsonc", "*.css"],
  { encoding: "utf8" },
)
  .split("\n")
  .filter((file) => file && existsSync(file));

const problems: string[] = [];

for (const file of files) {
  const commentStart = file.endsWith(".sql") ? /^\s*(--|\/\*)/ : /^\s*(\/\/|\/\*)/;
  let inBlock = false;
  let runLength = 0;

  for (const [index, line] of readFileSync(file, "utf8").split("\n").entries()) {
    const isComment = inBlock || commentStart.test(line);
    if (!isComment) {
      runLength = 0;
      continue;
    }
    if (inBlock || /^\s*\/\*/.test(line)) inBlock = !line.includes("*/");

    runLength += 1;
    if (runLength === MAX_LINES + 1) {
      problems.push(`${file}:${index + 1}: comment is longer than ${MAX_LINES} lines`);
    }
    for (const [pattern, reason] of BANNED) {
      if (pattern.test(line)) problems.push(`${file}:${index + 1}: ${reason}`);
    }
  }
}

if (problems.length > 0) {
  console.error(`${problems.join("\n")}\n\nSee "Comments" in AGENTS.md.`);
  process.exit(1);
}
console.log(`Comments are fine in ${files.length} files.`);
