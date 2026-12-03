// Writes the static community files into <siteRoot>/agents/.
// Usage: node scripts/build-static.mjs <siteRoot>
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { html, info, llmsTxt, openapi } from "../src/content.js";

const siteRoot = resolve(process.argv[2] || "..");
const outDir = join(siteRoot, "agents");
await mkdir(outDir, { recursive: true });

const files = {
  "index.html": html(),
  "llms.txt": llmsTxt(),
  "openapi.json": JSON.stringify(openapi(), null, 2) + "\n",
  "info.json": JSON.stringify(info(), null, 2) + "\n",
};

for (const [name, content] of Object.entries(files)) {
  await writeFile(join(outDir, name), content);
  console.log(`wrote ${join(outDir, name)}`);
}
