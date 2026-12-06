// The Claude Code panel's back end: runs `claude` in the vault folder inside a pseudoterminal, so the page can
// show it exactly as a terminal would. It only ever starts Claude Code, and never with a flag that skips
// permission prompts: those appear in the panel for the student to answer.
import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import type { IPty } from "node-pty";

const KEEP = 400_000; // characters of scrollback replayed when the page reconnects

// Where Claude Code is: CLAUDE_BIN if set, then the PATH, then the usual install folders.
export function findClaude(env: NodeJS.ProcessEnv = process.env): string | null {
	const win = process.platform === "win32", home = os.homedir();
	const names = win ? ["claude.exe", "claude.cmd"] : ["claude"];
	const dirs = [
		...(env.PATH ?? "").split(path.delimiter),
		path.join(home, ".local", "bin"), path.join(home, ".claude", "local"), path.join(home, ".claude", "bin"),
		...(win ? [path.join(env.APPDATA ?? "", "npm")] : ["/opt/homebrew/bin", "/usr/local/bin", path.join(home, ".npm-global", "bin")]),
	];
	const found = (p: string) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
	if (env.CLAUDE_BIN) return found(env.CLAUDE_BIN) ? env.CLAUDE_BIN : null;
	for (const d of dirs) for (const n of names) if (d && found(path.join(d, n))) return path.join(d, n);
	return null;
}

export class Terminal extends EventEmitter {
	private pty: IPty | null = null;
	private cwd: string;
	buffer = "";
	constructor(cwd: string) { super(); this.cwd = cwd; }

	get running(): boolean { return !!this.pty; }

	// Starts Claude Code (with the request, if one was given). If it is already open, the request is typed into it.
	async start(prompt: string | undefined, cols: number, rows: number): Promise<void> {
		if (this.pty) { if (prompt) this.send(prompt); return; }
		const bin = findClaude();
		if (!bin) throw new Error("Claude Code isn't installed on this computer yet (the `claude` command wasn't found).");
		const require = createRequire(import.meta.url);
		// npm can skip the step that marks this helper as runnable; without it nothing starts on a Mac.
		try { fs.chmodSync(path.join(path.dirname(require.resolve("node-pty/package.json")), "prebuilds", `${process.platform}-${process.arch}`, "spawn-helper"), 0o755); } catch { /* not a Mac, or built from source */ }
		const { spawn } = require("node-pty") as typeof import("node-pty");
		// A .cmd file runs through cmd.exe, which would read & and | in a request as commands: there the request is typed in instead.
		const cmd = bin.toLowerCase().endsWith(".cmd");
		const pty = spawn(cmd ? "cmd.exe" : bin, cmd ? ["/c", bin] : prompt ? [prompt] : [], { name: "xterm-256color", cols, rows, cwd: this.cwd, env: process.env });
		this.pty = pty;
		this.buffer = "";
		pty.onData((d) => { this.buffer = (this.buffer + d).slice(-KEEP); this.emit("data", d); });
		pty.onExit(({ exitCode }) => { if (this.pty === pty) this.pty = null; this.emit("exit", exitCode); });
		if (cmd && prompt) setTimeout(() => this.send(prompt), 4000);
	}
	// Types a request and presses Enter. Pasted as one block, so a line break inside it doesn't send it early.
	private send(prompt: string): void { this.pty?.write(`\x1b[200~${prompt}\x1b[201~`); setTimeout(() => this.pty?.write("\r"), 150); }
	input(data: string): void { this.pty?.write(data); }
	resize(cols: number, rows: number): void { if (cols > 1 && rows > 1) try { this.pty?.resize(Math.floor(cols), Math.floor(rows)); } catch { /* it just closed */ } }
	stop(): void { try { this.pty?.kill(); } catch { /* already gone */ } }
}
