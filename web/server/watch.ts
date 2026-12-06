// Watches the vault folder and reports what was created, changed, renamed or deleted, whoever did it
// (this app, Obsidian, Claude Code or the student in Finder).
import { EventEmitter } from "node:events";
import { watch, type FSWatcher } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { hidden, type Vault } from "./vault.ts";

export interface Change {
	type: "create" | "modify" | "delete" | "rename" | "config"; // config: a file in the vault's settings folder changed
	path: string;
	kind: "file" | "folder";
	from?: string; // rename: the old path
	mtime?: number;
	size?: number;
}

interface Known { kind: "file" | "folder"; ino: number }

export class Watcher extends EventEmitter<{ change: [Change] }> {
	private vault: Vault;
	private known = new Map<string, Known>();
	private timers = new Map<string, NodeJS.Timeout>();
	private fsw: FSWatcher | null = null;

	constructor(vault: Vault) {
		super();
		this.vault = vault;
	}

	private abs(rel: string): string { return path.join(this.vault.root, rel); }
	private later(key: string, ms: number, fn: () => void): void {
		clearTimeout(this.timers.get(key));
		this.timers.set(key, setTimeout(() => { this.timers.delete(key); fn(); }, ms));
	}

	async start(): Promise<void> {
		for (const e of await this.vault.list()) this.known.set(e.path, { kind: e.kind, ino: (await fs.stat(this.abs(e.path))).ino });
		this.fsw = watch(this.vault.root, { recursive: true }, (_type, filename) => {
			if (!filename) return;
			const rel = filename.split(path.sep).join("/");
			if (hidden(rel)) {
				// Settings Obsidian or an add-on just saved (bookmarks, an add-on's data): the page only needs to know which file.
				if (rel.startsWith(".obsidian/")) this.later(rel, 150, () => this.emit("change", { type: "config", path: rel, kind: "file" }));
				return;
			}
			// Editors write a file in several steps; wait for it to settle and report once.
			this.later(rel, 80, () => void this.check(rel));
		});
	}

	stop(): void {
		this.fsw?.close();
		for (const t of this.timers.values()) clearTimeout(t);
	}

	private async check(rel: string): Promise<void> {
		const st = await fs.lstat(this.abs(rel)).catch(() => null);
		if (!st || !(st.isFile() || st.isDirectory())) {
			// Gone. A rename shows up as "old path gone" and "new path appeared" in either order, so give the
			// new path a moment to claim this entry before calling it deleted.
			if (this.known.has(rel)) this.later(`gone:${rel}`, 150, () => this.gone(rel));
			return;
		}
		const kind = st.isDirectory() ? "folder" : "file";
		const was = this.known.get(rel);
		if (was) {
			was.ino = st.ino;
			if (kind === "file") this.emit("change", { type: "modify", path: rel, kind, mtime: st.mtimeMs, size: st.size });
			return;
		}
		// New here. The same file (same inode) known under a path that no longer exists means it was renamed or moved.
		let from: string | undefined;
		for (const [p, k] of this.known) {
			if (k.ino === st.ino && k.kind === kind && !(await fs.lstat(this.abs(p)).catch(() => null))) { from = p; break; }
		}
		if (from !== undefined) {
			for (const [p, k] of [...this.known]) {
				if (p !== from && !p.startsWith(from + "/")) continue;
				this.known.delete(p);
				this.known.set(rel + p.slice(from.length), k);
			}
			this.emit("change", { type: "rename", path: rel, from, kind, mtime: st.mtimeMs, size: st.size });
			return;
		}
		this.known.set(rel, { kind, ino: st.ino });
		this.emit("change", { type: "create", path: rel, kind, mtime: st.mtimeMs, size: st.size });
		// A folder copied or moved into the vault arrives as one event; report what's inside it too.
		if (kind === "folder") {
			for (const e of await this.vault.list(rel).catch(() => [])) {
				if (this.known.has(e.path)) continue;
				this.known.set(e.path, { kind: e.kind, ino: (await fs.stat(this.abs(e.path)).catch(() => ({ ino: 0 }))).ino });
				this.emit("change", { type: "create", ...e });
			}
		}
	}

	private gone(rel: string): void {
		for (const [p, k] of [...this.known]) {
			if (p !== rel && !p.startsWith(rel + "/")) continue;
			this.known.delete(p);
			this.emit("change", { type: "delete", path: p, kind: k.kind });
		}
	}
}
