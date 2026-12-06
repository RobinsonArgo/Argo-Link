// The HTTP API and the watcher, against a real server on a free port.
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../server/main.ts";
import type { Change } from "../server/watch.ts";

let root: string, base: string, server: http.Server, port: number;
const changes: Change[] = [];
let stream: AbortController;

before(async () => {
	root = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "argo-web-")), "vault");
	await fs.mkdir(path.join(root, "wiki"), { recursive: true });
	await fs.writeFile(path.join(root, "Home.md"), "# Home\n");
	const app = await createApp(root);
	server = app.server;
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	port = (server.address() as { port: number }).port;
	base = `http://127.0.0.1:${port}`;
	// Read the event stream the way the browser will.
	stream = new AbortController();
	const res = await fetch(`${base}/api/events`, { signal: stream.signal });
	void (async () => {
		let buf = "";
		try {
			for await (const chunk of res.body!) {
				buf += Buffer.from(chunk).toString();
				for (let i; (i = buf.indexOf("\n\n")) >= 0; buf = buf.slice(i + 2)) {
					const line = buf.slice(0, i);
					if (line.startsWith("data: ")) changes.push(JSON.parse(line.slice(6)));
				}
			}
		} catch { /* closed at the end of the tests */ }
	})();
});
after(() => {
	stream.abort();
	server.closeAllConnections();
	server.close();
});

const file = (p: string) => `${base}/api/file?path=${encodeURIComponent(p)}`;
async function until(what: string, ok: () => boolean) {
	for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 30));
	assert.ok(ok(), `${what} (saw ${JSON.stringify(changes)})`);
}
const saw = (type: string, p: string) => changes.some((c) => c.type === type && c.path === p);

test("read, save with the version, and a stale save gets 412", async () => {
	const r = await fetch(file("Home.md"));
	assert.equal(r.status, 200);
	assert.equal(await r.text(), "# Home\n");
	const etag = r.headers.get("etag")!;
	assert.match(r.headers.get("content-type")!, /text\/markdown/);
	const ok = await fetch(file("Home.md"), { method: "PUT", body: "# Home\nmine\n", headers: { "if-match": etag } });
	assert.equal(ok.status, 200);
	const stale = await fetch(file("Home.md"), { method: "PUT", body: "old tab", headers: { "if-match": etag } });
	assert.equal(stale.status, 412);
	assert.equal(await fs.readFile(path.join(root, "Home.md"), "utf8"), "# Home\nmine\n");
	const next = await fetch(file("Home.md"), { method: "PUT", body: "third", headers: { "if-match": ((await ok.json()) as { etag: string }).etag } });
	assert.equal(next.status, 200);
});

test("tree, mkdir, rename and delete", async () => {
	await fetch(`${base}/api/mkdir`, { method: "POST", body: JSON.stringify({ path: "output/Guides" }) });
	await fetch(file("output/Guides/A.md"), { method: "PUT", body: "a", headers: { "if-none-match": "*" } });
	assert.equal((await fetch(file("output/Guides/A.md"), { method: "PUT", body: "b", headers: { "if-none-match": "*" } })).status, 412);
	assert.equal((await fetch(`${base}/api/rename`, { method: "POST", body: JSON.stringify({ from: "output/Guides/A.md", to: "wiki/B.md" }) })).status, 200);
	const tree = (await (await fetch(`${base}/api/tree`)).json()) as { path: string }[];
	assert.ok(tree.some((e) => e.path === "wiki/B.md") && !tree.some((e) => e.path === "output/Guides/A.md"));
	const del = await fetch(file("wiki/B.md"), { method: "DELETE" });
	assert.deepEqual(await del.json(), { trashed: ".trash/wiki/B.md" });
	assert.equal((await fetch(file("wiki/B.md"))).status, 404);
});

test("paths outside the vault are refused over HTTP too", async () => {
	for (const p of ["../x.md", "/etc/hosts", "wiki/../../x.md"]) {
		assert.equal((await fetch(file(p))).status, 403, p);
		assert.equal((await fetch(file(p), { method: "PUT", body: "x" })).status, 403, p);
		assert.equal((await fetch(file(p), { method: "DELETE" })).status, 403, p);
	}
	assert.equal((await fetch(`${base}/api/rename`, { method: "POST", body: JSON.stringify({ from: "Home.md", to: "../out.md" }) })).status, 403);
	assert.equal((await fetch(`${base}/api/rename`, { method: "POST", body: "not json" })).status, 400);
});

test("the watcher reports edits made outside the app within a second", async () => {
	const t0 = Date.now();
	await fs.writeFile(path.join(root, "wiki", "From Obsidian.md"), "new");
	await until("create event", () => saw("create", "wiki/From Obsidian.md"));
	await fs.writeFile(path.join(root, "wiki", "From Obsidian.md"), "edited");
	await until("modify event", () => saw("modify", "wiki/From Obsidian.md"));
	assert.ok(Date.now() - t0 < 2000, "both events inside two seconds");
	await fs.rm(path.join(root, "wiki", "From Obsidian.md"));
	await until("delete event", () => saw("delete", "wiki/From Obsidian.md"));
});

test("the watcher reports a folder moved in with its files, a rename, and skips hidden files", async () => {
	const outside = path.join(path.dirname(root), "Lecture 5");
	await fs.mkdir(outside);
	await fs.writeFile(path.join(outside, "Slides.md"), "s");
	await fs.rename(outside, path.join(root, "Lecture 5"));
	await until("folder create", () => saw("create", "Lecture 5") && saw("create", "Lecture 5/Slides.md"));
	await fs.rename(path.join(root, "Lecture 5"), path.join(root, "Lecture 6"));
	await until("folder rename is one rename event", () => changes.some((c) => c.type === "rename" && c.from === "Lecture 5" && c.path === "Lecture 6"));
	await fs.rename(path.join(root, "Lecture 6", "Slides.md"), path.join(root, "wiki", "Slides moved.md"));
	await until("file move is a rename event", () => changes.some((c) => c.type === "rename" && c.from === "Lecture 6/Slides.md" && c.path === "wiki/Slides moved.md"));
	await new Promise((r) => setTimeout(r, 400));
	assert.ok(!changes.some((c) => c.type === "delete" && c.path.startsWith("Lecture")), "a rename is never also reported as a delete");
	await fs.writeFile(path.join(root, "wiki", "Slides moved.md"), "edited after the move");
	await until("the moved file is still tracked", () => saw("modify", "wiki/Slides moved.md"));
	await fs.mkdir(path.join(root, ".obsidian"));
	await fs.writeFile(path.join(root, ".obsidian", "workspace.json"), "{}");
	await fs.writeFile(path.join(root, "Visible.md"), "v");
	await until("visible create", () => saw("create", "Visible.md"));
	assert.ok(!changes.some((c) => c.path.startsWith(".obsidian")));
});

test("stat, folder listing and all notes at once", async () => {
	assert.equal(((await (await fetch(`${base}/api/stat?path=wiki`)).json()) as { kind: string }).kind, "folder");
	assert.equal((await fetch(`${base}/api/stat?path=nope.md`)).status, 404);
	assert.equal((await fetch(`${base}/api/stat?path=../x`)).status, 403);
	const dir = (await (await fetch(`${base}/api/dir?path=`)).json()) as { files: string[]; folders: string[] };
	assert.ok(dir.files.includes("Home.md") && dir.folders.includes("wiki") && dir.folders.includes(".obsidian"));
	const notes = (await (await fetch(`${base}/api/notes`)).json()) as { path: string; text: string; etag: string }[];
	const home = notes.find((n) => n.path === "Home.md")!;
	assert.equal(home.text, await fs.readFile(path.join(root, "Home.md"), "utf8"));
	assert.equal(home.etag, (await fetch(file("Home.md"))).headers.get("etag"));
	assert.ok(notes.every((n) => n.path.endsWith(".md")));
});

test("nothing outside public/ is served as a page", async () => {
	assert.equal((await fetch(`${base}/..%2Fpackage.json`)).status, 404);
	assert.equal((await fetch(`${base}/%2e%2e/server/main.ts`)).status, 404);
	assert.equal((await fetch(`${base}/no-such-page.js`)).status, 404);
});

// fetch() won't let a test set Host or Origin, so these use a plain request, as another site's page would arrive.
function raw(headers: Record<string, string>, method = "GET", p = "/api/tree"): Promise<number> {
	return new Promise((resolve, reject) => {
		const req = http.request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => { res.resume(); resolve(res.statusCode!); });
		req.on("error", reject);
		req.end();
	});
}

test("only this app's own page may use the server", async () => {
	const host = `127.0.0.1:${port}`;
	assert.equal(await raw({ host }), 200);
	assert.equal(await raw({ host: `localhost:${port}` }), 200);
	assert.equal(await raw({ host, origin: `http://${host}`, "sec-fetch-site": "same-origin" }), 200);
	assert.equal(await raw({ host: "evil.example" }), 403, "DNS rebinding: another name pointed at 127.0.0.1");
	assert.equal(await raw({ host: `evil.example:${port}` }), 403);
	assert.equal(await raw({ host, origin: "https://evil.example" }), 403, "another site's script");
	assert.equal(await raw({ host, origin: "null" }), 403);
	assert.equal(await raw({ host, "sec-fetch-site": "cross-site" }), 403, "another site's <img> or form");
	assert.equal(await raw({ host, "sec-fetch-site": "same-site" }), 403, "another port on localhost");
	assert.equal(await raw({ host, origin: "https://evil.example" }, "DELETE", "/api/file?path=Home.md"), 403);
	assert.ok((await fs.readdir(root)).includes("Home.md"));
});

test("vault files can't run scripts as the app", async () => {
	await fs.writeFile(path.join(root, "clip.svg"), "<svg/>");
	const r = await fetch(file("clip.svg"));
	assert.equal(r.headers.get("content-security-policy"), "sandbox");
	assert.equal(r.headers.get("x-content-type-options"), "nosniff");
});

test("the Claude panel starts only Claude Code, with the request and nothing else", async (t) => {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "argo-term-"));
	const fake = path.join(dir, "claude");
	await fs.writeFile(fake, '#!/bin/sh\nprintf "ARGS[%s]" "$*"; pwd\n', { mode: 0o755 });
	const vaultDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "argo-term-vault-")));
	const old = process.env.CLAUDE_BIN;
	process.env.CLAUDE_BIN = fake;
	const { server } = await createApp(vaultDir);
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	t.after(() => { server.close(); server.closeAllConnections(); if (old === undefined) delete process.env.CLAUDE_BIN; else process.env.CLAUDE_BIN = old; });
	const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	assert.deepEqual(await (await fetch(`${base}/api/term`)).json(), { running: false, installed: true });
	const stream = await fetch(`${base}/api/term/stream`);
	const reader = stream.body!.getReader();
	const started = await fetch(`${base}/api/term/start`, { method: "POST", body: JSON.stringify({ prompt: "Sync my classes & more", cols: 80, rows: 24 }) });
	assert.equal(started.status, 200);
	let seen = "";
	while (!seen.includes("event: exit")) { const { value, done } = await reader.read(); if (done) break; seen += new TextDecoder().decode(value); }
	assert.match(seen, /ARGS\[Sync my classes & more\]/);
	assert.ok(seen.includes(vaultDir), "runs in the vault folder");
	assert.ok(!seen.includes("dangerously"));
	await reader.cancel();
});
