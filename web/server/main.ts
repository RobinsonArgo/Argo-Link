// Argo-Link Web server. Runs on this computer only (127.0.0.1) and serves one vault folder.
//   node server/main.mjs "/path/to/vault" [--open]     (PORT=4848 by default; --open shows it in the browser)
import { spawn } from "node:child_process";
import * as fs from "node:fs/promises";
import * as http from "node:http";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import * as access from "./access_code.mjs";
import { installAddons } from "./addons.ts";
import { ExtraError, Extras } from "./extras.ts";
import { findClaude, Terminal } from "./term.ts";
import { Vault, VaultError } from "./vault.ts";
import { Watcher, type Change } from "./watch.ts";

const TYPES: Record<string, string> = {
	".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".json": "application/json", ".canvas": "application/json",
	".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml",
	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".map": "application/json",
	".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".ico": "image/x-icon",
	".pdf": "application/pdf", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".mp4": "video/mp4",
};

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
// The page may run only this app's own scripts, so nothing inside a note (a clipped web page, say) can run code.
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src * data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";

// The add-ons the page may load from the vault's plugins folder.
const ADDONS = ["bright-classes", "bright-career", "bright-markets", "bright-anatomy"];
// Addresses on this computer or home network: the fetch helper never calls these.
const LOCAL = /^(localhost|.*\.local|127\..*|10\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*|169\.254\..*|0\.0\.0\.0|\[.*\])$/i;

const body = async (req: http.IncomingMessage): Promise<Buffer> => {
	const parts: Buffer[] = [];
	for await (const p of req) parts.push(p as Buffer);
	return Buffer.concat(parts);
};

// Only this app's own page may use the server. Any website can try to reach 127.0.0.1 from the browser, so
// a request must name this server as its host and must not come from another site.
function allowed(req: http.IncomingMessage, port: number): boolean {
	const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
	if (!hosts.includes(req.headers.host ?? "")) return false;
	const origin = req.headers.origin;
	if (origin && !hosts.some((h) => origin === `http://${h}`)) return false;
	const site = req.headers["sec-fetch-site"];
	return !site || site === "same-origin" || site === "none";
}

// The monthly access code. Until a code that works is saved for this user, the server answers nothing but the code screen.
export interface Gate { status(): access.Status; save(code: string): access.Checked }
export function kitGate(): Gate {
	const key = access.publicKey();
	return { status: () => access.status({ key }), save: (code) => access.save(code, { key }) };
}

export async function createApp(vaultDir: string, gate: Gate | null = null): Promise<{ server: http.Server; vault: Vault; watcher: Watcher }> {
	const vault = await Vault.open(vaultDir);
	const watcher = new Watcher(vault);
	await watcher.start();
	const term = new Terminal(vault.root);
	const extras = new Extras(vault, ADDONS);

	const server = http.createServer(async (req, res) => {
		const json = (status: number, data: unknown) => {
			res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
			res.end(JSON.stringify(data));
		};
		try {
			const port = (server.address() as { port: number }).port;
			if (!allowed(req, port)) return json(403, { error: "Argo-Link Web only answers its own page on this computer" });
			const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
			const route = `${req.method} ${url.pathname}`;
			const file = url.searchParams.get("path") ?? "";

			if (route === "GET /api/access") return json(200, gate ? gate.status() : { ok: true, owner: false, warn: false });
			if (route === "POST /api/access") {
				const out = gate ? gate.save(String(JSON.parse((await body(req)).toString()).code ?? "")) : { ok: true };
				return out.ok ? json(200, gate ? gate.status() : { ok: true }) : json(400, { error: out.reason });
			}
			if (gate && url.pathname.startsWith("/api/") && !gate.status().ok) return json(403, { error: "Argo-Link needs an access code.", locked: true });
			if (route === "GET /api/info") return json(200, { name: path.basename(vault.root), root: vault.root });
			if (route === "GET /api/tree") return json(200, await vault.list());
			if (route === "GET /api/notes") return json(200, await vault.notes());
			if (route === "GET /api/stat") return json(200, await vault.stat(file));
			if (route === "GET /api/dir") return json(200, await vault.dir(file));
			if (route === "GET /api/file") {
				const f = await vault.read(file);
				res.writeHead(200, {
					"content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
					etag: f.etag,
					"x-mtime": String(f.mtime),
					"cache-control": "no-store",
					"x-content-type-options": "nosniff",
					// A saved web page or SVG opened straight from the vault must not run scripts as this app.
					...(file.toLowerCase().endsWith(".pdf") ? {} : { "content-security-policy": "sandbox" }),
				});
				return void res.end(f.data);
			}
			if (route === "PUT /api/file") {
				const ifMatch = req.headers["if-match"];
				return json(200, await vault.write(file, await body(req), { ifMatch, ifNew: req.headers["if-none-match"] === "*" }));
			}
			if (route === "DELETE /api/file") return json(200, { trashed: await vault.remove(file) });
			if (route === "POST /api/mkdir") {
				await vault.mkdir(JSON.parse((await body(req)).toString()).path);
				return json(200, {});
			}
			if (route === "POST /api/rename") {
				const { from, to } = JSON.parse((await body(req)).toString());
				await vault.rename(from, to);
				return json(200, {});
			}
			if (route === "GET /api/plugin") {
				// An add-on already installed in the vault, wrapped so the page can load it as one of its own scripts.
				const id = url.searchParams.get("id") ?? "";
				if (!ADDONS.includes(id) && !(await extras.approved(id))) return json(404, { error: "Not an Argo-Link add-on" });
				const code = (await vault.read(`.obsidian/plugins/${id}/main.js`)).data.toString();
				res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
				return void res.end(`export default function (module, exports, require) {\n${code}\n}\n`);
			}
			if (route === "POST /api/addons/install") return json(200, await installAddons(vault));
			// Other add-ons the student installed themselves (see extras.ts): list them, record a yes, run a program one named.
			if (route === "GET /api/extras") return json(200, await extras.list());
			if (route === "POST /api/extras/approve") {
				const q = JSON.parse((await body(req)).toString());
				return (await extras.approve(String(q.id), String(q.hash))) ? json(200, {}) : json(409, { error: "That add-on changed. Reload and look again." });
			}
			if (route === "POST /api/extras/run") {
				const q = JSON.parse((await body(req)).toString());
				return json(200, await extras.run(String(q.id), q));
			}
			if (route === "POST /api/fetch") {
				// Add-ons read public web data (prices, job boards) through here, because a page can't ask other sites directly.
				const q = JSON.parse((await body(req)).toString()) as { url: string; method?: string; headers?: Record<string, string>; body?: string; binary?: boolean };
				const target = new URL(q.url);
				if (!/^https?:$/.test(target.protocol) || LOCAL.test(target.hostname)) return json(400, { error: "Only public web addresses can be fetched" });
				const out = await fetch(target, {
					method: q.method ?? "GET",
					headers: q.headers,
					body: q.body === undefined ? undefined : q.binary ? Buffer.from(q.body, "base64") : q.body,
					signal: AbortSignal.timeout(30000),
				});
				const data = Buffer.from(await out.arrayBuffer());
				const headers = JSON.stringify(Object.fromEntries(out.headers)).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
				res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff", "x-status": String(out.status), "x-headers": headers });
				return void res.end(data);
			}
			if (route === "GET /api/term") return json(200, { running: term.running, installed: !!findClaude() });
			if (route === "POST /api/term/start") {
				const q = JSON.parse((await body(req)).toString()) as { prompt?: string; cols?: number; rows?: number };
				try { await term.start(q.prompt || undefined, q.cols ?? 100, q.rows ?? 30); } catch (e) { return json(409, { error: (e as Error).message }); }
				return json(200, { running: true });
			}
			if (route === "POST /api/term/input") { term.input(JSON.parse((await body(req)).toString()).data); return json(200, {}); }
			if (route === "POST /api/term/resize") { const q = JSON.parse((await body(req)).toString()); term.resize(q.cols, q.rows); return json(200, {}); }
			if (route === "POST /api/term/stop") { term.stop(); return json(200, {}); }
			if (route === "GET /api/term/stream") {
				res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
				const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
				send("replay", term.buffer);
				const data = (d: string) => send("data", d), exit = (code: number) => send("exit", code);
				term.on("data", data); term.on("exit", exit);
				req.on("close", () => { term.off("data", data); term.off("exit", exit); });
				return;
			}
			if (route === "GET /api/events") {
				res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
				res.write(": connected\n\n");
				const send = (c: Change) => res.write(`data: ${JSON.stringify(c)}\n\n`);
				watcher.on("change", send);
				req.on("close", () => watcher.off("change", send));
				return;
			}
			if (req.method === "GET" && !url.pathname.startsWith("/api/")) {
				const rel = path.normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, "") || "index.html";
				const abs = path.join(PUBLIC, rel);
				const data = abs.startsWith(PUBLIC + path.sep) ? await fs.readFile(abs).catch(() => null) : null;
				if (data) {
					res.writeHead(200, { "content-type": TYPES[path.extname(abs)] ?? "application/octet-stream", "cache-control": "no-cache", "x-content-type-options": "nosniff", ...(rel === "index.html" ? { "content-security-policy": CSP } : {}) });
					return void res.end(data);
				}
			}
			json(404, { error: "Not found" });
		} catch (e) {
			if (e instanceof VaultError || e instanceof ExtraError) return json(e.status, { error: e.message });
			if (e instanceof SyntaxError) return json(400, { error: "Bad request" });
			console.error(e);
			json(500, { error: "Something went wrong on the server" });
		}
	});
	server.on("close", () => { watcher.stop(); term.stop(); });
	return { server, vault, watcher };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const dir = process.argv.slice(2).find((a) => !a.startsWith("--"));
	if (!dir) {
		console.error('Give the vault folder:  node server/main.mjs "/path/to/vault"');
		process.exit(1);
	}
	const port = Number(process.env.PORT ?? 4848);
	const { server, vault } = await createApp(dir, kitGate());
	const address = `http://127.0.0.1:${port}`;
	const show = () => {
		if (!process.argv.includes("--open")) return;
		const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", address]] : [process.platform === "darwin" ? "open" : "xdg-open", [address]];
		spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => console.log(`Open ${address} in your browser.`)).unref();
	};
	// Already running (the launcher was opened twice): just show the page that's there.
	server.on("error", (e: NodeJS.ErrnoException) => { if (e.code !== "EADDRINUSE") throw e; console.log(`Argo-Link Web is already running: ${address}`); show(); process.exit(0); });
	server.listen(port, "127.0.0.1", () => { console.log(`Argo-Link Web: ${address}  (vault: ${vault.root})\nLeave this window open while you use it. Close it to stop.`); show(); });
}
