// Builds the browser app into public/build, and the server into one plain file (server/main.mjs) that any
// recent Node.js runs.                         node build.mjs          (once, small files)
//                                             node build.mjs --watch  (rebuild on every change)
import * as esbuild from "esbuild";
import { rm } from "node:fs/promises";

const watch = process.argv.includes("--watch");
await rm("public/build", { recursive: true, force: true });
const options = {
	entryPoints: { main: "app/main.ts" },
	outdir: "public/build",
	bundle: true,
	format: "esm",
	splitting: true, // Mermaid loads only when a note has a diagram
	target: "es2022",
	minify: !watch,
	sourcemap: watch,
	loader: { ".woff2": "file", ".woff": "file", ".ttf": "file" },
	assetNames: "assets/[name]-[hash]",
	chunkNames: "chunks/[name]-[hash]",
	logLevel: "info",
};
await esbuild.build({ entryPoints: ["server/main.ts"], outfile: "server/main.mjs", bundle: true, platform: "node", format: "esm", target: "node18", external: ["node-pty"], logLevel: "info" });
if (watch) await (await esbuild.context(options)).watch();
else await esbuild.build(options);
