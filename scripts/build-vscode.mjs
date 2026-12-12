import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("build", { recursive: true });
const common = { bundle: true, minify: true, target: "es2022", sourcemap: false };
await build({ ...common, entryPoints: ["vscode/src/extension.ts"], outfile: "vscode/dist/extension.cjs",
  platform: "node", external: ["vscode"] });
await build({ ...common, entryPoints: ["vscode/src/view.tsx"], outfile: "vscode/dist/view.js",
  platform: "browser", define: { "process.env.NODE_ENV": '"production"' } });
copyFileSync("packaging/visualgit.png", "vscode/dist/icon.png");
