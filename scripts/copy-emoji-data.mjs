import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const sourceRoot = resolve("node_modules/emoji-picker-element-data");
const destinationRoot = resolve("public/emoji-data");

for (const locale of ["en", "es"]) {
  const source = resolve(sourceRoot, locale, "emojibase", "data.json");
  const destinationDirectory = resolve(destinationRoot, locale);
  mkdirSync(destinationDirectory, { recursive: true });
  copyFileSync(source, resolve(destinationDirectory, "data.json"));
}

console.info("Self-hosted emoji data copied to public/emoji-data.");
