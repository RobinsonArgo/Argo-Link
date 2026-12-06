// The vault as the browser sees it: Obsidian's TFile / TFolder / Vault / adapter, kept in step with the folder on disk.
import { api, ApiError, fileUrl, type Change, type Entry } from "./api.ts";
import { Events } from "./events.ts";

export function normalizePath(path: string): string {
	return path.replace(/[\\/]+/g, "/").replace(/^\/|\/$/g, "").replace(/ /g, " ").normalize("NFC") || "/";
}
const clean = (p: string) => { const n = normalizePath(p); return n === "/" ? "" : n; };
const dirname = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

export interface FileStats { ctime: number; mtime: number; size: number }

export abstract class TAbstractFile {
	vault!: Vault;
	path = "";
	name = "";
	parent: TFolder | null = null;
}
export class TFile extends TAbstractFile {
	stat: FileStats = { ctime: 0, mtime: 0, size: 0 };
	basename = "";
	extension = "";
}
export class TFolder extends TAbstractFile {
	children: TAbstractFile[] = [];
	isRoot(): boolean { return this.path === "/"; }
}

function setPath(f: TAbstractFile, path: string): void {
	f.path = path;
	f.name = path.slice(path.lastIndexOf("/") + 1);
	if (f instanceof TFile) {
		const dot = f.name.lastIndexOf(".");
		f.basename = dot > 0 ? f.name.slice(0, dot) : f.name;
		f.extension = dot > 0 ? f.name.slice(dot + 1) : "";
	}
}

// Reads and writes any path in the vault folder, hidden ones included. Add-ons use it for their own data files.
export class DataAdapter {
	basePath = "";
	getName(): string { return this.basePath.split(/[\\/]/).pop() ?? ""; }
	getBasePath(): string { return this.basePath; }
	getFullPath(path: string): string { return `${this.basePath}/${clean(path)}`; }
	getResourcePath(path: string): string { return fileUrl(clean(path)); }
	async exists(path: string): Promise<boolean> { return (await this.stat(path)) !== null; }
	async stat(path: string): Promise<{ type: "file" | "folder"; ctime: number; mtime: number; size: number } | null> {
		try {
			const e = await api.stat(clean(path));
			return { type: e.kind, ctime: e.mtime, mtime: e.mtime, size: e.size };
		} catch (e) {
			if (e instanceof ApiError && e.status === 404) return null;
			throw e;
		}
	}
	list(path: string): Promise<{ files: string[]; folders: string[] }> { return api.dir(clean(path)); }
	async read(path: string): Promise<string> { return (await api.read(clean(path))).text; }
	readBinary(path: string): Promise<ArrayBuffer> { return api.readBinary(clean(path)); }
	async write(path: string, data: string): Promise<void> { await api.write(clean(path), data); }
	async writeBinary(path: string, data: ArrayBuffer): Promise<void> { await api.write(clean(path), data); }
	async append(path: string, data: string): Promise<void> { await this.write(path, ((await this.exists(path)) ? await this.read(path) : "") + data); }
	async process(path: string, fn: (data: string) => string): Promise<string> { const out = fn(await this.read(path)); await this.write(path, out); return out; }
	async mkdir(path: string): Promise<void> { await api.mkdir(clean(path)); }
	async remove(path: string): Promise<void> { await api.remove(clean(path)); }
	trashSystem(path: string): Promise<boolean> { return this.remove(path).then(() => true); }
	trashLocal(path: string): Promise<void> { return this.remove(path); }
	rmdir(path: string): Promise<void> { return this.remove(path); }
	async rename(from: string, to: string): Promise<void> { await api.rename(clean(from), clean(to)); }
	async copy(from: string, to: string): Promise<void> { await api.write(clean(to), await api.readBinary(clean(from)), { ifNew: true }); }
}
// Add-ons check `adapter instanceof FileSystemAdapter` to learn the vault's real folder.
export class FileSystemAdapter extends DataAdapter {}

export class Vault extends Events {
	adapter = new FileSystemAdapter();
	configDir = ".obsidian";
	private name = "";
	private root = new TFolder();
	private map = new Map<string, TAbstractFile>();
	private texts = new Map<string, { text: string; etag: string }>();
	connected = true;

	async load(): Promise<void> {
		this.root.vault = this;
		this.root.path = "/";
		const [info, tree, notes] = await Promise.all([api.info(), api.tree(), api.notes()]);
		this.name = info.name;
		this.adapter.basePath = info.root;
		for (const e of tree) this.add(e);
		for (const n of notes) this.texts.set(n.path, { text: n.text, etag: n.etag });
		api.watch((c) => void this.onDisk(c).catch(console.error), (ok) => { if (ok !== this.connected) { this.connected = ok; this.trigger("connection", ok); } });
	}

	// ---- the tree ----
	private folder(path: string): TFolder {
		if (!path) return this.root;
		const f = this.map.get(path);
		return f instanceof TFolder ? f : (this.add({ path, kind: "folder", mtime: 0, size: 0 }) as TFolder);
	}
	private add(e: Entry): TAbstractFile {
		let f = this.map.get(e.path);
		if (!f) {
			f = e.kind === "folder" ? new TFolder() : new TFile();
			f.vault = this;
			setPath(f, e.path);
			f.parent = this.folder(dirname(e.path));
			f.parent.children.push(f);
			this.map.set(e.path, f);
		}
		if (f instanceof TFile) f.stat = { ctime: f.stat.ctime || e.mtime, mtime: e.mtime, size: e.size };
		return f;
	}
	private drop(f: TAbstractFile): TAbstractFile[] {
		const gone = f instanceof TFolder ? f.children.flatMap((c) => this.drop(c)) : [];
		this.map.delete(f.path);
		this.texts.delete(f.path);
		if (f.parent) f.parent.children = f.parent.children.filter((c) => c !== f);
		return [...gone, f];
	}
	private move(f: TAbstractFile, to: string): void {
		const from = f.path;
		const all = [...this.map.values()].filter((x) => x === f || x.path.startsWith(from + "/"));
		for (const x of all) {
			const old = x.path;
			this.map.delete(old);
			setPath(x, to + old.slice(from.length));
			this.map.set(x.path, x);
			const t = this.texts.get(old);
			if (t) { this.texts.delete(old); this.texts.set(x.path, t); }
		}
		if (f.parent) f.parent.children = f.parent.children.filter((c) => c !== f);
		f.parent = this.folder(dirname(to));
		f.parent.children.push(f);
		// Obsidian reports a rename for the folder and for everything inside it.
		for (const x of all) this.trigger("rename", x, from + x.path.slice(to.length));
	}

	// ---- changes made on disk by Obsidian, Claude Code, Finder or this app itself ----
	private async onDisk(c: Change): Promise<void> {
		if (c.type === "config") return void this.trigger("config-change", c.path); // settings files aren't in the file tree
		const f = this.map.get(c.path);
		if (c.type === "delete") {
			if (f) for (const x of this.drop(f)) this.trigger("delete", x);
			return;
		}
		if (c.type === "rename" && c.from) {
			const old = this.map.get(c.from);
			if (old && !f) return this.move(old, c.path);
			if (f) return; // this app made the rename and already knows
		}
		if (c.kind === "folder") {
			if (!f) this.trigger("create", this.add(c as Entry));
			return;
		}
		if (f instanceof TFile && f.stat.mtime === c.mtime && f.stat.size === c.size) return; // our own save, already recorded
		const isNote = c.path.toLowerCase().endsWith(".md");
		if (isNote) {
			const now = await api.read(c.path).catch(() => null);
			if (!now) return; // deleted again before we looked
			const same = this.texts.get(c.path)?.etag === now.etag;
			this.texts.set(c.path, now);
			const file = this.add(c as Entry);
			if (!f) this.trigger("create", file);
			else if (!same) this.trigger("modify", file);
			return;
		}
		const file = this.add(c as Entry);
		this.trigger(f ? "modify" : "create", file);
	}

	// ---- Obsidian's Vault API ----
	getName(): string { return this.name; }
	getRoot(): TFolder { return this.root; }
	getAbstractFileByPath(path: string): TAbstractFile | null { const p = clean(path); return p ? this.map.get(p) ?? null : this.root; }
	getFileByPath(path: string): TFile | null { const f = this.getAbstractFileByPath(path); return f instanceof TFile ? f : null; }
	getFolderByPath(path: string): TFolder | null { const f = this.getAbstractFileByPath(path); return f instanceof TFolder ? f : null; }
	getAllLoadedFiles(): TAbstractFile[] { return [this.root, ...this.map.values()]; }
	getAllFolders(includeRoot = false): TFolder[] { return this.getAllLoadedFiles().filter((f): f is TFolder => f instanceof TFolder && (includeRoot || f !== this.root)); }
	getFiles(): TFile[] { return [...this.map.values()].filter((f): f is TFile => f instanceof TFile); }
	getMarkdownFiles(): TFile[] { return this.getFiles().filter((f) => f.extension === "md"); }
	getResourcePath(file: TFile): string { return `${fileUrl(file.path)}&v=${Math.round(file.stat.mtime)}`; }

	async read(file: TFile): Promise<string> {
		const now = await api.read(file.path);
		if (file.extension === "md") this.texts.set(file.path, now);
		return now.text;
	}
	async cachedRead(file: TFile): Promise<string> { return this.texts.get(file.path)?.text ?? this.read(file); }
	readBinary(file: TFile): Promise<ArrayBuffer> { return api.readBinary(file.path); }
	// What the app holds right now, without waiting: a note's text ("" if it isn't a note) and the version it was read at.
	textOf(file: TFile): string { return this.texts.get(file.path)?.text ?? ""; }
	versionOf(file: TFile): string { return this.texts.get(file.path)?.etag ?? ""; }

	private record(path: string, data: string | ArrayBuffer, saved: { etag: string; mtime: number }): TFile {
		const size = typeof data === "string" ? new Blob([data]).size : data.byteLength;
		const file = this.add({ path, kind: "file", mtime: saved.mtime, size }) as TFile;
		if (typeof data === "string" && file.extension === "md") this.texts.set(path, { text: data, etag: saved.etag });
		return file;
	}
	async create(path: string, data: string): Promise<TFile> { return this.createBinary(path, data); }
	async createBinary(path: string, data: string | ArrayBuffer): Promise<TFile> {
		const p = clean(path);
		const saved = await api.write(p, data, { ifNew: true }).catch((e) => { throw e instanceof ApiError && e.status === 412 ? new Error("File already exists.") : e; });
		const file = this.record(p, data, saved);
		this.trigger("create", file);
		return file;
	}
	async createFolder(path: string): Promise<TFolder> {
		const p = clean(path);
		if (this.map.has(p)) throw new Error("Folder already exists.");
		await api.mkdir(p);
		const f = this.folder(p);
		this.trigger("create", f);
		return f;
	}
	// Obsidian's modify: replaces the file. The editor uses save() instead, which refuses to overwrite a newer version.
	async modify(file: TFile, data: string): Promise<void> {
		this.record(file.path, data, await api.write(file.path, data));
		this.trigger("modify", file);
	}
	async modifyBinary(file: TFile, data: ArrayBuffer): Promise<void> {
		this.record(file.path, data, await api.write(file.path, data));
		this.trigger("modify", file);
	}
	// Saves only if the file on disk is still `version`. Throws an ApiError with status 412 if it changed or was deleted.
	async save(file: TFile, data: string, version: string): Promise<void> {
		this.record(file.path, data, await api.write(file.path, data, version ? { ifMatch: version } : {}));
		this.trigger("modify", file);
	}
	async append(file: TFile, data: string): Promise<void> { await this.modify(file, (await this.read(file)) + data); }
	async process(file: TFile, fn: (data: string) => string): Promise<string> {
		const before = await this.read(file);
		const after = fn(before);
		if (after !== before) await this.modify(file, after);
		return after;
	}
	async delete(file: TAbstractFile): Promise<void> {
		await api.remove(file.path);
		for (const x of this.drop(file)) this.trigger("delete", x);
	}
	trash(file: TAbstractFile): Promise<void> { return this.delete(file); }
	async rename(file: TAbstractFile, newPath: string): Promise<void> {
		const to = clean(newPath);
		await api.rename(file.path, to);
		if (file.path !== to) this.move(file, to);
	}
	async copy(file: TFile, newPath: string): Promise<TFile> {
		const data = file.extension === "md" ? await this.read(file) : await this.readBinary(file);
		return this.createBinary(newPath, data);
	}
}
