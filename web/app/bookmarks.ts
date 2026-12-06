// The Bookmarks pane. It reads and writes the vault's own bookmarks.json, the file Obsidian keeps its bookmarks in,
// so a bookmark made in either app shows up in the other.
import type { App } from "../obsidian-shim/app.ts";
import { Keymap } from "../obsidian-shim/app.ts";
import { setIcon } from "../obsidian-shim/icons.ts";
import { Menu, Notice } from "../obsidian-shim/ui.ts";
import { TFile, TFolder, type TAbstractFile } from "../obsidian-shim/vault.ts";
import { addBookmark, bookmarkLabel, defaultBookmarks, findBookmark, parseBookmarks, removeBookmark, renameBookmarks, writeBookmarks, type Bookmark, type Bookmarks } from "./logic.ts";

const ICONS: Record<string, string> = { file: "file", folder: "folder", search: "search", url: "globe", graph: "git-fork" };

export class BookmarksPanel {
	el = createDiv({ cls: "bookmarks-panel" });
	onChange: () => void = () => {};
	private app: App;
	private data: Bookmarks = { items: [] };
	private saved = "";
	private list: HTMLElement;
	private closed = new Set<Bookmark>();
	private path: string;
	private go: { folder(f: TFolder): void; search(query: string): void };

	constructor(app: App, go: { folder(f: TFolder): void; search(query: string): void }) {
		this.app = app;
		this.go = go;
		this.path = `${app.vault.configDir}/bookmarks.json`;
		const head = this.el.createDiv({ cls: "nav-header" });
		head.createDiv({ cls: "nav-vault-name", text: "Bookmarks" });
		const add = head.createDiv({ cls: "clickable-icon nav-action-button", attr: { "aria-label": "Bookmark the open note" }, title: "Bookmark the open note" });
		setIcon(add, "bookmark-plus");
		add.addEventListener("click", () => { const f = app.workspace.getActiveFile(); if (f) this.toggle(f); else new Notice("Open a note first."); });
		this.list = this.el.createDiv({ cls: "bookmarks-list" });
		app.vault.on("config-change", (path: string) => { if (path === this.path) void this.load(); });
		app.vault.on("rename", (f: TAbstractFile, from: string) => { const next = renameBookmarks(this.data, from, f.path); if (writeBookmarks(next) !== writeBookmarks(this.data)) void this.save(next); });
		for (const ev of ["create", "delete"]) app.vault.on(ev, () => this.draw());
	}

	// Reads the file; a vault without one gets the kit's bookmarks for the notes it has.
	async load(): Promise<void> {
		const a = this.app.vault.adapter;
		const text = await a.read(this.path).catch(() => null);
		if (text === null) return this.save(defaultBookmarks((p) => !!this.app.vault.getAbstractFileByPath(p)));
		if (text === this.saved) return; // our own save coming back
		this.saved = text;
		this.data = parseBookmarks(text);
		this.draw();
		this.onChange();
	}
	private async save(next: Bookmarks): Promise<void> {
		this.data = next;
		this.saved = writeBookmarks(next);
		this.draw();
		this.onChange();
		await this.app.vault.adapter.write(this.path, this.saved).catch((e: Error) => new Notice(`Couldn't save the bookmark: ${e.message}`));
	}

	has(path: string): boolean { return !!findBookmark(this.data.items, path); }
	toggle(item: TAbstractFile): void {
		void this.save(this.has(item.path) ? removeBookmark(this.data, item.path) : addBookmark(this.data, { type: item instanceof TFolder ? "folder" : "file", path: item.path }));
	}

	private draw(): void {
		this.list.empty();
		if (!this.data.items.length) this.list.createDiv({ cls: "home-empty", text: "No bookmarks yet. Right-click a note or folder and choose Bookmark." });
		this.rows(this.data.items, this.list);
	}
	private rows(items: Bookmark[], into: HTMLElement): void {
		for (const b of items) {
			const label = bookmarkLabel(b);
			const target = b.path ? this.app.vault.getAbstractFileByPath(b.path) : null;
			const gone = (b.type === "file" || b.type === "folder") && !target;
			const row = into.createDiv({ cls: `bookmark${gone ? " is-missing" : ""}`, title: gone ? `${label} (${b.path} isn't in the vault any more)` : label });
			setIcon(row.createDiv({ cls: "bookmark-icon" }), b.items ? (this.closed.has(b) ? "chevron-right" : "chevron-down") : b.subpath ? "heading" : ICONS[b.type] ?? "bookmark");
			row.createDiv({ cls: "bookmark-title", text: label });
			row.addEventListener("click", (e) => this.open(b, target, e));
			row.addEventListener("contextmenu", (e) => {
				const m = new Menu();
				m.addItem((i) => i.setTitle(b.items ? "Remove this group and its bookmarks" : "Remove bookmark").setIcon("bookmark-minus").setWarning(!!b.items).onClick(() => void this.save({ ...this.data, items: without(this.data.items, b) })));
				m.showAtMouseEvent(e);
			});
			if (b.items && !this.closed.has(b)) this.rows(b.items, into.createDiv({ cls: "bookmark-group" }));
		}
	}
	private open(b: Bookmark, target: TAbstractFile | null, e: MouseEvent): void {
		if (b.items) { if (!this.closed.delete(b)) this.closed.add(b); return this.draw(); }
		if (b.type === "search") return this.go.search(b.query ?? "");
		if (target instanceof TFolder) return this.go.folder(target);
		if (target instanceof TFile) return void (b.subpath ? this.app.workspace.openLinkText(b.path + b.subpath, "", Keymap.isModEvent(e)) : this.app.workspace.getLeaf(Keymap.isModEvent(e)).openFile(target));
		new Notice(b.type === "file" || b.type === "folder" ? `${b.path} isn't in the vault any more.` : "This kind of bookmark only opens in Obsidian.");
	}
}

const without = (items: Bookmark[], gone: Bookmark): Bookmark[] => items.filter((b) => b !== gone).map((b) => (b.items ? { ...b, items: without(b.items, gone) } : b));
