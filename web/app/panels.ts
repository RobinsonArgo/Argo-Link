// The right side: what links to the open note, what it links to, and its outline.
import type { App } from "../obsidian-shim/app.ts";
import { Keymap } from "../obsidian-shim/app.ts";
import { parseLinktext } from "../obsidian-shim/metadata.ts";
import type { TFile } from "../obsidian-shim/vault.ts";

export class LinksPanel {
	el = createDiv({ cls: "links-panel" });
	private app: App;
	private timer = 0;
	constructor(app: App) {
		this.app = app;
		const soon = () => { window.clearTimeout(this.timer); this.timer = window.setTimeout(() => this.draw(), 80); };
		app.workspace.on("file-open", soon);
		app.metadataCache.on("resolved", soon);
		this.draw();
	}
	private section(title: string, count: number): HTMLElement {
		const head = this.el.createDiv({ cls: "tree-item-self pane-section-title" });
		head.createSpan({ text: title });
		head.createSpan({ cls: "tree-item-flair", text: String(count) });
		return this.el.createDiv({ cls: "pane-section" });
	}
	private go(file: TFile, line: number | undefined, e: MouseEvent): void {
		void this.app.workspace.getLeaf(Keymap.isModEvent(e)).openFile(file, line === undefined ? {} : { eState: { line, focus: true } });
	}
	private draw(): void {
		const app = this.app, file = app.workspace.getActiveFile();
		this.el.empty();
		if (!file || file.extension !== "md") return void this.el.createDiv({ cls: "pane-empty", text: "Open a note to see its links and outline." });
		const cache = app.metadataCache.getFileCache(file);

		const back = [...app.metadataCache.backlinks(file)].filter(([p]) => p !== file.path).sort((a, b) => a[0].localeCompare(b[0]));
		const b = this.section("Linked from", back.length);
		if (!back.length) b.createDiv({ cls: "pane-empty", text: "No other note links here yet." });
		for (const [path, links] of back) {
			const from = app.vault.getFileByPath(path);
			if (!from) continue;
			const item = b.createDiv({ cls: "search-result" });
			item.createDiv({ cls: "search-result-file-title", text: from.basename }).addEventListener("click", (e) => this.go(from, undefined, e));
			const lines = app.vault.textOf(from).split("\n");
			for (const l of links.slice(0, 3)) {
				const text = (lines[l.position.start.line] ?? "").trim();
				if (text && l.position.start.line > 0) item.createDiv({ cls: "search-result-file-match", text: text.slice(0, 180) }).addEventListener("click", (e) => this.go(from, l.position.start.line, e));
			}
		}

		const seen = new Map<string, TFile | null>();
		for (const l of [...(cache?.links ?? []), ...(cache?.embeds ?? []), ...(cache?.frontmatterLinks ?? [])]) {
			const name = parseLinktext(l.link).path;
			if (name) seen.set(name.toLowerCase(), app.metadataCache.getFirstLinkpathDest(name, file.path));
		}
		const out = this.section("Links to", seen.size);
		if (!seen.size) out.createDiv({ cls: "pane-empty", text: "This note has no links yet. Type [[ to add one." });
		for (const [name, dest] of [...seen].sort((a, b) => a[0].localeCompare(b[0]))) {
			const row = out.createDiv({ cls: "tree-item-self is-clickable" + (dest ? "" : " is-unresolved"), text: dest ? (dest.extension === "md" ? dest.basename : dest.name) : `${name} (not created yet)` });
			row.addEventListener("click", (e) => void app.workspace.openLinkText(name, file.path, Keymap.isModEvent(e)));
		}

		const hs = cache?.headings ?? [];
		const o = this.section("Outline", hs.length);
		if (!hs.length) o.createDiv({ cls: "pane-empty", text: "No headings in this note." });
		const min = Math.min(...hs.map((h) => h.level));
		for (const h of hs) {
			const row = o.createDiv({ cls: "tree-item-self is-clickable outline-item", text: h.heading });
			row.style.paddingLeft = `${8 + (h.level - min) * 14}px`;
			row.addEventListener("click", () => void app.workspace.getLeaf(false).openFile(file, { eState: { subpath: "#" + h.heading, focus: true } }));
		}
	}
}
