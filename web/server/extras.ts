// Other add-ons: ones that don't come with Argo-Link, which a student installed into the vault's plugins folder
// themselves. One joins Argo-Link Web only if (1) its manifest.json asks to, with an "argoLinkWeb" part, (2) it is
// switched on in the vault, and (3) the student said yes to it on this computer. That yes is kept outside the vault and
// is tied to the add-on's exact code, so a vault someone else hands over can't approve its own add-ons, and an add-on
// that changes asks again. An approved add-on may run only the programs its manifest names, never through a shell.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { Vault } from "./vault.ts";

const PLUGINS = ".obsidian/plugins", SWITCHED_ON = ".obsidian/community-plugins.json";
const NAME = /^[A-Za-z0-9._-]+$/, ID = /^[a-z0-9][a-z0-9-]*$/;
const LONGEST = 30 * 60000; // one run may take this long at most (a lookup that waits on the web)

export interface Extra { id: string; name: string; version: string; programs: string[]; hash: string; approved: boolean }
export interface RunRequest { program: string; args?: string[]; cwd?: string; timeout?: number }
export interface RunResult { code: number; out: string; err: string }

export const storeFile = (): string => process.env.ARGO_LINK_ADDONS
	?? (process.platform === "win32" ? path.join(process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"), "Argo-Link", "addons.json") : path.join(os.homedir(), ".argo-link", "addons.json"));

// A program by its bare name: the PATH first, then the usual per-user install folders.
export function findProgram(name: string, env: NodeJS.ProcessEnv = process.env): string | null {
	const win = process.platform === "win32", home = os.homedir();
	const found = (p: string) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
	if (path.isAbsolute(name)) return found(name) ? name : null;
	const names = win ? [`${name}.exe`, name] : [name];
	const dirs = [...(env.PATH ?? "").split(path.delimiter), path.join(home, ".local", "bin"), path.join(home, ".cargo", "bin"),
		...(win ? [] : ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"])];
	for (const d of dirs) for (const n of names) if (d && found(path.join(d, n))) return path.join(d, n);
	return null;
}

const bare = (program: string) => path.basename(program).replace(/\.exe$/i, "");

export class Extras {
	private vault: Vault;
	private builtIn: string[];
	constructor(vault: Vault, builtIn: string[]) { this.vault = vault; this.builtIn = builtIn; }

	private said(): Record<string, Record<string, string>> {
		try { return JSON.parse(fs.readFileSync(storeFile(), "utf8")); } catch { return {}; }
	}

	// Every other add-on that is installed, switched on and asks to join.
	async list(): Promise<Extra[]> {
		let on: string[] = [];
		try { on = JSON.parse((await this.vault.read(SWITCHED_ON)).data.toString()); } catch { return []; }
		const yes = this.said()[this.vault.root] ?? {};
		const out: Extra[] = [];
		for (const id of on) {
			if (typeof id !== "string" || !ID.test(id) || this.builtIn.includes(id)) continue;
			try {
				const manifest = JSON.parse((await this.vault.read(`${PLUGINS}/${id}/manifest.json`)).data.toString());
				const ask = manifest.argoLinkWeb;
				if (!ask || manifest.id !== id) continue;
				const programs = (Array.isArray(ask.programs) ? ask.programs : []).filter((p: unknown): p is string => typeof p === "string" && NAME.test(p));
				const code = (await this.vault.read(`${PLUGINS}/${id}/main.js`)).data;
				const hash = createHash("sha256").update(code).update("\0").update(JSON.stringify(programs)).digest("hex");
				out.push({ id, name: String(manifest.name ?? id), version: String(manifest.version ?? ""), programs, hash, approved: yes[id] === hash });
			} catch { /* not really installed: leave it out */ }
		}
		return out;
	}

	async approved(id: string): Promise<Extra | null> {
		return (await this.list()).find((x) => x.id === id && x.approved) ?? null;
	}

	// The student's yes, for exactly the code that is there now.
	async approve(id: string, hash: string): Promise<boolean> {
		const x = (await this.list()).find((e) => e.id === id);
		if (!x || x.hash !== hash) return false;
		const all = this.said();
		(all[this.vault.root] ??= {})[id] = hash;
		fs.mkdirSync(path.dirname(storeFile()), { recursive: true });
		fs.writeFileSync(storeFile(), JSON.stringify(all, null, 2) + "\n", { mode: 0o600 });
		return true;
	}

	async run(id: string, q: RunRequest): Promise<RunResult> {
		const x = await this.approved(id);
		if (!x) throw new ExtraError(403, "That add-on hasn't been turned on for Argo-Link Web");
		if (typeof q.program !== "string" || !x.programs.includes(bare(q.program))) throw new ExtraError(403, `That add-on may not run ${bare(String(q.program))}`);
		const args = Array.isArray(q.args) ? q.args.map(String) : [];
		const bin = findProgram(path.isAbsolute(q.program) ? q.program : bare(q.program));
		if (!bin) throw new ExtraError(404, `${bare(q.program)} isn't installed on this computer`);
		const cwd = q.cwd ? path.resolve(q.cwd.replace(/^~(?=$|[/\\])/, os.homedir())) : this.vault.root;
		if (!fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw new ExtraError(404, `That folder isn't on this computer: ${cwd}`);
		const home = os.homedir();
		const PATH = [process.env.PATH ?? "", path.join(home, ".local", "bin"), ...(process.platform === "win32" ? [] : ["/opt/homebrew/bin", "/usr/local/bin"])].join(path.delimiter);
		return new Promise((resolve) => {
			const child = execFile(bin, args, { cwd, timeout: Math.min(Math.max(Number(q.timeout) || 60000, 1000), LONGEST), maxBuffer: 32 * 1024 * 1024, env: { ...process.env, PATH }, windowsHide: true },
				(err, out, errOut) => resolve({ code: err ? (typeof err.code === "number" ? err.code : 1) : 0, out, err: err && !errOut ? err.message : errOut }));
			child.stdin?.end(); // nothing is ever typed into it
		});
	}
}

export class ExtraError extends Error {
	status: number;
	constructor(status: number, message: string) { super(message); this.status = status; }
}
