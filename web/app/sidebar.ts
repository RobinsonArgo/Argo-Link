// The left side: the file tree, search across every note, and tags.
import type { App } from "../obsidian-shim/app.ts";
import { Keymap } from "../obsidian-shim/app.ts";
import { setIcon } from "../obsidian-shim/icons.ts";
import { getAllTags } from "../obsidian-shim/metadata.ts";
import { Menu, Modal, Notice } from "../obsidian-shim/ui.ts";
import { TFile, TFolder, type TAbstractFile } from "../obsidian-shim/vault.ts";

const BAD_NAME = /[\\/:*?"<>|]/;
const sorted = (items: TAbstractFile[]) => [...items].sort((a, b) => Number(b instanceof TFolder) - Number(a instanceof TFolder) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
const parentPath = (f: TAbstractFile) => (f.parent && !f.parent.isRoot() ? f.parent.path + "/" : "");

// Asks for one line of text (a file name).
export function ask(app: App, title: string, value: string, ok: string): Promise<string | null> {
	return new Promise((done) => {
		const m = new Modal(app);
		let out: string | null = null;
		m.setTitle(title);
		const input = m.contentEl.createEl("input", { type: "text", value, cls: "prompt-text" });
		const go = () => { out = input.value.trim() || null; m.close(); };
		input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
		m.contentEl.createDiv({ cls: "modal-button-container" }).createEl("button", { text: ok, cls: "mod-cta" }).addEventListener("click", go);
		m.onClose = () => done(out);
		m.open();
		input.focus();
		input.setSelectionRange(0, value.replace(/\.[^.]+$/, "").length);
	});
}

export async function newNote(app: App, folder: TFolder): Promise<void> {
	const dir = folder.isRoot() ? "" : folder.path + "/";
	let name = "Untitled";
	for (let i = 1; app.vault.getAbstractFileByPath(`${dir}${name}.md`); i++) name = `Untitled ${i}`;
	const file = await app.vault.create(`${dir}${name}.md`, "");
	await app.workspace.getLeaf(false).openFile(file, { eState: { focus: true } });
}

export class FileTree {
	el = createDiv({ cls: "nav-files-container" });
	// Set by the Bookmarks pane, so the right-click menu can add and remove bookmarks.
	bookmarks: { has(path: string): boolean; toggle(item: TAbstractFile): void } | null = null;
	private app: App;
	private open: Set<string>;
	private timer = 0;
	constructor(app: App) {
		this.app = app;
		let saved: string[] = [];
		try { saved = JSON.parse(localStorage.getItem(this.key()) ?? "[]"); } catch { /* start with everything folded */ }
		this.open = new Set(saved);
		for (const ev of ["create", "delete", "rename"]) app.vault.on(ev, () => this.soon());
		app.workspace.on("file-open", (f: TFile | null) => { if (f) this.reveal(f); this.mark(); });
		this.draw();
	}
	private key(): string { return `argo-link-web:folders:${this.app.vault.getName()}`; }
	private soon(): void { window.clearTimeout(this.timer); this.timer = window.setTimeout(() => this.draw(), 50); }
	private remember(): void { try { localStorage.setItem(this.key(), JSON.stringify([...this.open])); } catch { /* fine */ } }
	private mark(): void {
		const active = this.app.workspace.getActiveFile()?.path;
		this.el.findAll(".nav-file-title").forEach((t) => t.toggleClass("is-active", t.dataset.path === active));
	}
	// Opens the folders above a file so it shows in the tree.
	reveal(file: TFile): void {
		let changed = false;
		for (let p = file.parent; p && !p.isRoot(); p = p.parent) if (!this.open.has(p.path)) { this.open.add(p.path); changed = true; }
		if (changed) { this.remember(); this.draw(); }
		this.el.find(`.nav-file-title[data-path="${CSS.escape(file.path)}"]`)?.scrollIntoView({ block: "nearest" });
	}
	// Opens a folder (and the ones above it) and scrolls to it.
	revealFolder(folder: TFolder): void {
		for (let p: TFolder | null = folder; p && !p.isRoot(); p = p.parent) this.open.add(p.path);
		this.remember();
		this.draw();
		const title = this.el.find(`.nav-folder-title[data-path="${CSS.escape(folder.path)}"]`);
		title?.scrollIntoView({ block: "nearest" });
		title?.addClass("is-flashing");
		window.setTimeout(() => title?.removeClass("is-flashing"), 1500);
	}
	draw(): void {
		const top = this.el.scrollTop;
		this.el.empty();
		this.folder(this.app.vault.getRoot(), this.el);
		this.el.scrollTop = top;
		this.mark();
	}
	private folder(folder: TFolder, into: HTMLElement): void {
		for (const item of sorted(folder.children)) {
			if (item instanceof TFolder) {
				const wrap = into.createDiv({ cls: "nav-folder" + (this.open.has(item.path) ? "" : " is-collapsed") });
				const title = wrap.createDiv({ cls: "nav-folder-title", attr: { "data-path": item.path }, title: item.name });
				setIcon(title.createDiv({ cls: "nav-folder-collapse-indicator" }), "chevron-down");
				title.createDiv({ cls: "nav-folder-title-content", text: item.name });
				title.addEventListener("click", () => {
					if (this.open.delete(item.path)) wrap.addClass("is-collapsed");
					else { this.open.add(item.path); wrap.removeClass("is-collapsed"); if (!kids.hasChildNodes()) this.folder(item, kids); }
					this.remember();
				});
				title.addEventListener("contextmenu", (e) => this.menu(e, item));
				this.drop(title, item);
				const kids = wrap.createDiv({ cls: "nav-folder-children" });
				if (this.open.has(item.path)) this.folder(item, kids);
			} else if (item instanceof TFile) {
				const title = into.createDiv({ cls: "nav-file" }).createDiv({ cls: "nav-file-title", attr: { "data-path": item.path, draggable: "true" }, title: item.name });
				title.createDiv({ cls: "nav-file-title-content", text: item.extension === "md" ? item.basename : item.name });
				if (item.extension !== "md") title.createDiv({ cls: "nav-file-tag", text: item.extension });
				title.addEventListener("click", (e) => void this.app.workspace.getLeaf(Keymap.isModEvent(e)).openFile(item));
				title.addEventListener("auxclick", (e) => { if (e.button === 1) void this.app.workspace.getLeaf("tab").openFile(item); });
				title.addEventListener("contextmenu", (e) => this.menu(e, item));
				title.addEventListener("dragstart", (e) => e.dataTransfer?.setData("text/argo-path", item.path));
			}
		}
	}
	// Drag a note onto a folder to move it there.
	private drop(title: HTMLElement, folder: TFolder): void {
		title.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("text/argo-path")) { e.preventDefault(); title.addClass("is-being-dragged-over"); } });
		title.addEventListener("dragleave", () => title.removeClass("is-being-dragged-over"));
		title.addEventListener("drop", (e) => {
			title.removeClass("is-being-dragged-over");
			const f = this.app.vault.getAbstractFileByPath(e.dataTransfer?.getData("text/argo-path") ?? "");
			if (!f || f.parent === folder) return;
			e.preventDefault();
			void this.app.fileManager.renameFile(f, `${folder.path}/${f.name}`).catch((err: Error) => new Notice(`Couldn't move it: ${err.message}`));
		});
	}
	private menu(e: MouseEvent, item: TAbstractFile): void {
		const app = this.app, folder = item instanceof TFolder ? item : item.parent ?? app.vault.getRoot();
		const m = new Menu();
		if (item instanceof TFile) m.addItem((i) => i.setTitle("Open in a new tab").setIcon("file-plus").onClick(() => void app.workspace.getLeaf("tab").openFile(item)));
		m.addItem((i) => i.setTitle("New note here").setIcon("file-plus").onClick(() => { this.open.add(folder.path); void newNote(app, folder); }));
		m.addItem((i) => i.setTitle("New folder here").setIcon("folder-plus").onClick(async () => {
			const name = await ask(app, "New folder", "New folder", "Create");
			if (!name) return;
			if (BAD_NAME.test(name)) return void new Notice('A folder name can\'t contain \\ / : * ? " < > |');
			this.open.add(folder.path);
			await app.vault.createFolder(`${folder.isRoot() ? "" : folder.path + "/"}${name}`).catch((err: Error) => new Notice(err.message));
		}));
		const marks = this.bookmarks;
		if (marks) m.addItem((i) => i.setTitle(marks.has(item.path) ? "Remove bookmark" : "Bookmark").setIcon("bookmark").onClick(() => marks.toggle(item)));
		m.addSeparator();
		m.addItem((i) => i.setTitle("Rename").setIcon("pencil").onClick(async () => {
			const name = await ask(app, `Rename "${item.name}"`, item.name, "Rename");
			if (!name || name === item.name) return;
			if (BAD_NAME.test(name)) return void new Notice('A name can\'t contain \\ / : * ? " < > |');
			const keepExt = item instanceof TFile && !/\.[a-z0-9]+$/i.test(name) ? `.${item.extension}` : "";
			await app.fileManager.renameFile(item, `${parentPath(item)}${name}${keepExt}`).catch((err: Error) => new Notice(`Couldn't rename: ${err.message}`));
		}));
		m.addItem((i) => i.setTitle("Copy its path").setIcon("copy").onClick(() => void navigator.clipboard.writeText(item.path)));
		m.addItem((i) => i.setTitle("Delete").setIcon("trash-2").setWarning(true).onClick(async () => {
			await app.vault.trash(item).catch((err: Error) => new Notice(`Couldn't delete: ${err.message}`));
			new Notice(`Moved "${item.name}" to the vault's .trash folder.`);
		}));
		m.showAtMouseEvent(e);
	}
}

export interface Hit { file: TFile; line: number; text: string; at: number }
// Every line in every note that contains all the words typed (any order, any capitals). "quoted text" must match exactly.
export function searchNotes(app: App, query: string, limit = 400): { hits: Map<TFile, Hit[]>; total: number } {
	const words = [...query.toLowerCase().matchAll(/"([^"]+)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
	const hits = new Map<TFile, Hit[]>();
	let total = 0;
	if (!words.length) return { hits, total };
	for (const file of app.vault.getMarkdownFiles()) {
		const text = app.vault.textOf(file), lower = text.toLowerCase(), name = file.basename.toLowerCase();
		if (!words.every((w) => lower.includes(w) || name.includes(w))) continue;
		const found: Hit[] = [];
		const lines = text.split("\n");
		for (let i = 0; i < lines.length && found.length < 30; i++) {
			const l = lines[i].toLowerCase();
			const at = words.map((w) => l.indexOf(w)).find((x) => x >= 0);
			if (at !== undefined) found.push({ file, line: i, text: lines[i], at });
		}
		hits.set(file, found);
		total += Math.max(found.length, 1);
		if (hits.size >= limit) break;
	}
	return { hits, total };
}

export class SearchPanel {
	el = createDiv({ cls: "search-panel" });
	input: HTMLInputElement;
	private results: HTMLElement;
	private info: HTMLElement;
	private app: App;
	private timer = 0;
	constructor(app: App) {
		this.app = app;
		this.input = this.el.createDiv({ cls: "search-input-container" }).createEl("input", { type: "search", placeholder: "Search every note…", attr: { spellcheck: "false" } });
		this.info = this.el.createDiv({ cls: "search-info" });
		this.results = this.el.createDiv({ cls: "search-results" });
		this.input.addEventListener("input", () => { window.clearTimeout(this.timer); this.timer = window.setTimeout(() => this.run(), 120); });
	}
	search(query: string): void { this.input.value = query; this.run(); this.input.focus(); }
	private run(): void {
		const q = this.input.value.trim();
		this.results.empty();
		if (!q) return void this.info.setText("");
		const { hits, total } = searchNotes(this.app, q);
		this.info.setText(`${total} result${total === 1 ? "" : "s"} in ${hits.size} note${hits.size === 1 ? "" : "s"}`);
		const ranked = [...hits].sort((a, b) => Number(b[0].basename.toLowerCase().includes(q.toLowerCase())) - Number(a[0].basename.toLowerCase().includes(q.toLowerCase())) || b[1].length - a[1].length);
		for (const [file, lines] of ranked.slice(0, 100)) {
			const box = this.results.createDiv({ cls: "search-result" });
			const title = box.createDiv({ cls: "search-result-file-title" });
			title.createSpan({ text: file.basename });
			title.createSpan({ cls: "search-result-count", text: String(lines.length || "") });
			title.addEventListener("click", (e) => void this.app.workspace.getLeaf(Keymap.isModEvent(e)).openFile(file));
			for (const h of lines.slice(0, 6)) {
				const from = Math.max(0, h.at - 40);
				const row = box.createDiv({ cls: "search-result-file-match", text: (from ? "…" : "") + h.text.slice(from, from + 160) });
				row.addEventListener("click", (e) => void this.app.workspace.getLeaf(Keymap.isModEvent(e)).openFile(file, { eState: { line: h.line, focus: true } }));
			}
		}
	}
}

export class TagPanel {
	el = createDiv({ cls: "tag-container" });
	constructor(app: App, onPick: (tag: string) => void) {
		const draw = () => {
			this.el.empty();
			const tags = Object.entries(app.metadataCache.getTags()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
			if (!tags.length) this.el.createDiv({ cls: "pane-empty", text: "No tags yet." });
			for (const [tag, count] of tags) {
				const row = this.el.createDiv({ cls: "tag-pane-tag" });
				row.createSpan({ cls: "tag-pane-tag-text", text: tag });
				row.createSpan({ cls: "tag-pane-tag-count", text: String(count) });
				row.addEventListener("click", () => onPick(tag));
			}
		};
		app.metadataCache.on("resolved", draw);
		draw();
	}
}
// Notes that carry a tag, in their text or their properties.
export const notesWithTag = (app: App, tag: string) => app.vault.getMarkdownFiles().filter((f) => (getAllTags(app.metadataCache.getFileCache(f)) ?? []).some((t) => t.toLowerCase() === tag.toLowerCase() || t.toLowerCase().startsWith(tag.toLowerCase() + "/")));
