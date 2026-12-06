// A note in a tab: the editor (live preview) and reading mode. Saves by itself a moment after typing stops, and
// never writes over a version of the file that changed on disk in the meantime.
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { pythonLanguage } from "@codemirror/lang-python";
import { defaultHighlightStyle, HighlightStyle, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { EditorSelection, EditorState } from "@codemirror/state";
import { drawSelection, EditorView, keymap, placeholder } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { ApiError } from "../obsidian-shim/api.ts";
import { setIcon } from "../obsidian-shim/icons.ts";
import { parseLinktext, splitFrontmatter } from "../obsidian-shim/metadata.ts";
import { MarkdownRenderer } from "../obsidian-shim/render.ts";
import { Modal, Notice } from "../obsidian-shim/ui.ts";
import { TFile } from "../obsidian-shim/vault.ts";
import { FileView, type WorkspaceLeaf } from "../obsidian-shim/workspace.ts";
import { livePreview, noteContext, toggleTask } from "./livepreview.ts";

const style = HighlightStyle.define([
	{ tag: tags.strong, fontWeight: "var(--bold-weight)" },
	{ tag: tags.emphasis, fontStyle: "italic" },
	{ tag: tags.strikethrough, textDecoration: "line-through" },
	{ tag: [tags.processingInstruction, tags.meta], color: "var(--text-faint)" },
	{ tag: tags.url, color: "var(--text-faint)" },
	{ tag: tags.link, color: "var(--link-color)" },
	{ tag: tags.quote, color: "var(--text-muted)" },
	{ tag: tags.contentSeparator, color: "var(--text-faint)" },
]);

export type Choice = "mine" | "theirs" | "both";
// Shown when a note changed on disk (Obsidian or Claude Code edited it) while it had unsaved edits here.
class ConflictModal extends Modal {
	private done: (c: Choice) => void;
	private picked: Choice | null = null;
	private mine: string;
	private theirs: string | null;
	private name: string;
	constructor(view: MarkdownView, name: string, mine: string, theirs: string | null, done: (c: Choice) => void) {
		super(view.app);
		this.name = name; this.mine = mine; this.theirs = theirs; this.done = done;
	}
	onOpen(): void {
		this.modalEl.addClass("mod-conflict");
		this.setTitle(this.theirs === null ? `"${this.name}" was deleted on disk` : `"${this.name}" changed on disk`);
		this.contentEl.createEl("p", { text: this.theirs === null
			? "Something else (Obsidian, Claude Code or Finder) deleted or moved this note while you had edits here that weren't saved yet."
			: "Something else (Obsidian or Claude Code) saved this note while you had edits here that weren't saved yet. Nothing has been overwritten. Pick which version to keep." });
		const cols = this.contentEl.createDiv({ cls: "conflict-columns" });
		const col = (title: string, text: string) => { const c = cols.createDiv({ cls: "conflict-column" }); c.createDiv({ cls: "conflict-title", text: title }); c.createEl("pre", { text }); };
		// Mark the lines that differ, so the two versions are easy to compare.
		col("Yours (in this tab)", this.mine);
		if (this.theirs !== null) col("On disk", this.theirs);
		const theirLines = new Set((this.theirs ?? "").split("\n")), myLines = new Set(this.mine.split("\n"));
		cols.findAll("pre").forEach((pre, i) => {
			const other = i === 0 ? theirLines : myLines;
			const all = (pre.textContent ?? "").split("\n");
			pre.empty();
			for (const l of all) pre.createDiv({ cls: this.theirs !== null && !other.has(l) ? "conflict-line is-different" : "conflict-line", text: l || " " });
		});
		const row = this.contentEl.createDiv({ cls: "modal-button-container" });
		const btn = (text: string, c: Choice, cta = false) => row.createEl("button", { text, cls: cta ? "mod-cta" : "" }).addEventListener("click", () => { this.picked = c; this.close(); });
		if (this.theirs !== null) btn("Keep both (save mine as a copy)", "both", true);
		btn(this.theirs === null ? "Save mine as a new note" : "Keep mine", this.theirs === null ? "both" : "mine", this.theirs === null);
		btn(this.theirs === null ? "Discard my edits" : "Use the version on disk", "theirs");
	}
	// Closing without choosing loses nothing: your edits are kept as a copy.
	onClose(): void { this.done(this.picked ?? "both"); }
}

// The small part of Obsidian's Editor that commands use.
export class Editor {
	private v: MarkdownView;
	constructor(v: MarkdownView) { this.v = v; }
	getValue(): string { return this.v.cm.state.doc.toString(); }
	setValue(text: string): void { this.v.cm.dispatch({ changes: { from: 0, to: this.v.cm.state.doc.length, insert: text } }); }
	getSelection(): string { const r = this.v.cm.state.selection.main; return this.v.cm.state.sliceDoc(r.from, r.to); }
	replaceSelection(text: string): void { this.v.cm.dispatch(this.v.cm.state.replaceSelection(text)); }
	getLine(n: number): string { return this.v.cm.state.doc.line(n + 1).text; }
	lineCount(): number { return this.v.cm.state.doc.lines; }
	getCursor(): { line: number; ch: number } { const p = this.v.cm.state.selection.main.head, l = this.v.cm.state.doc.lineAt(p); return { line: l.number - 1, ch: p - l.from }; }
	setCursor(pos: { line: number; ch: number } | number, ch = 0): void {
		const line = typeof pos === "number" ? pos : pos.line, col = typeof pos === "number" ? ch : pos.ch;
		const l = this.v.cm.state.doc.line(Math.max(1, Math.min(line + 1, this.v.cm.state.doc.lines)));
		this.v.cm.dispatch({ selection: { anchor: Math.min(l.from + col, l.to) }, scrollIntoView: true });
	}
	focus(): void { this.v.cm.focus(); }
}

export class MarkdownView extends FileView {
	cm!: EditorView;
	editor = new Editor(this);
	icon = "file-text";
	private mode: "source" | "preview" = "source";
	private sourceEl!: HTMLElement;
	private previewEl!: HTMLElement;
	private modeButton!: HTMLElement;
	private version = "";
	private dirty = false;
	private saving = false;
	private settingText = false;
	private resolving = false;
	private timer = 0;
	private drawn = 0;

	constructor(leaf: WorkspaceLeaf) { super(leaf); }
	getViewType(): string { return "markdown"; }
	getMode(): "source" | "preview" { return this.mode; }
	getState(): { file: string | null; mode: string } { return { ...super.getState(), mode: this.mode }; }
	getViewData(): string { return this.cm.state.doc.toString(); }

	onOpen(): void {
		this.contentEl.addClass("markdown-view");
		this.sourceEl = this.contentEl.createDiv({ cls: "markdown-source-view mod-cm6 is-live-preview" });
		this.previewEl = this.contentEl.createDiv({ cls: "markdown-reading-view" });
		this.modeButton = this.addAction("book-open", "Reading mode (⌘E)", () => this.setMode(this.mode === "source" ? "preview" : "source"));
		const app = this.app;
		this.cm = new EditorView({
			parent: this.sourceEl,
			state: EditorState.create({
				doc: "",
				extensions: [
					noteContext.of({ app, path: () => this.file?.path ?? "", rename: (name) => void this.rename(name) }),
					history(),
					drawSelection(),
					EditorView.lineWrapping,
					EditorState.tabSize.of(4),
					indentUnit.of("\t"),
					closeBrackets(),
					highlightSelectionMatches(),
					search({ top: true }),
					placeholder("Start writing, or type [[ to link a note"),
					markdown({ base: markdownLanguage, codeLanguages: (info) => (/^(py|python)$/i.test(info) ? pythonLanguage : null) }),
					syntaxHighlighting(style),
					syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
					autocompletion({ override: [(c) => this.completeLink(c)], icons: false }),
					livePreview,
					keymap.of([
						{ key: "Mod-b", run: (v) => wrap(v, "**") },
						{ key: "Mod-i", run: (v) => wrap(v, "*") },
						{ key: "Mod-s", run: () => { void this.save(); return true; } },
						...closeBracketsKeymap, ...completionKeymap, ...searchKeymap, ...historyKeymap, indentWithTab, ...defaultKeymap,
					]),
					EditorView.contentAttributes.of({ spellcheck: "true", autocorrect: "on", autocapitalize: "sentences" }),
					EditorView.updateListener.of((u) => {
						if (!u.docChanged || this.settingText) return;
						this.dirty = true;
						this.schedule();
						this.app.workspace.trigger("editor-change", this.editor, this);
					}),
				],
			}),
		});
		this.registerEvent(app.vault.on("modify", (f: unknown) => { if (f === this.file) void this.changedOnDisk(); }));
		this.registerEvent(app.vault.on("rename", (f: unknown) => { if (f === this.file) this.refreshTitle(); }));
		this.registerEvent(app.metadataCache.on("resolved", () => { if (this.mode === "preview" && this.file && !this.dirty) this.redrawSoon(); }));
		// Reading mode: a click on a checkbox changes the note.
		this.previewEl.addEventListener("change", (e) => {
			const box = e.target as HTMLInputElement;
			if (!box.matches("input.task-list-item-checkbox") || box.closest(".markdown-embed")) return;
			toggleTask(this.cm, Number(box.dataset.line) + 1);
			box.closest("li")?.toggleClass("is-checked", box.checked);
		});
	}

	async onLoadFile(file: TFile): Promise<void> {
		this.contentEl.dataset.sourcePath = file.path;
		this.setText(this.app.vault.textOf(file));
		this.version = this.app.vault.versionOf(file);
		this.dirty = false;
		this.cm.scrollDOM.scrollTop = 0;
		if (this.mode === "preview") await this.draw();
	}
	async onUnloadFile(): Promise<void> { await this.flush(); }
	async setState(state: { file?: string; mode?: string }, result: unknown): Promise<void> {
		await super.setState(state, result);
		if (state.mode === "preview" || state.mode === "source") this.setMode(state.mode);
	}
	// Where to land after opening: a heading ("#Heading"), a block ("#^id") or a line.
	setEphemeralState(state: { subpath?: string; line?: number; focus?: boolean }): void {
		let line = state.line;
		const cache = this.file ? this.app.metadataCache.getFileCache(this.file) : null;
		if (state.subpath?.startsWith("#^")) line = cache?.blocks?.[state.subpath.slice(2)]?.position.start.line;
		else if (state.subpath) {
			const want = state.subpath.split("#").pop()!.trim().toLowerCase();
			line = cache?.headings?.find((h) => h.heading.trim().toLowerCase() === want)?.position.start.line;
		}
		if (line === undefined) { if (state.focus) this.cm.focus(); return; }
		if (this.mode === "preview") {
			const all = this.previewEl.findAll("h1, h2, h3, h4, h5, h6");
			const want = state.subpath?.split("#").pop()!.trim().toLowerCase();
			(all.find((h) => h.dataset.heading?.trim().toLowerCase() === want) ?? this.previewEl).scrollIntoView({ block: "start" });
			return;
		}
		const pos = this.cm.state.doc.line(Math.min(line + 1, this.cm.state.doc.lines)).from;
		this.cm.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: "start", yMargin: 60 }) });
		if (state.focus) this.cm.focus();
	}

	private setText(text: string): void {
		this.settingText = true;
		this.cm.dispatch({ changes: { from: 0, to: this.cm.state.doc.length, insert: text }, selection: { anchor: 0 } });
		this.settingText = false;
	}
	private refreshTitle(): void {
		this.leaf.updateHeader();
		this.contentEl.dataset.sourcePath = this.file?.path ?? "";
		this.cm.dispatch({ selection: this.cm.state.selection }); // redraws the name above the text
		if (this.mode === "preview") this.redrawSoon();
	}
	private async rename(name: string): Promise<void> {
		if (!this.file) return;
		if (/[\\/:*?"<>|#^[\]]/.test(name)) { new Notice('A note name can\'t contain \\ / : * ? " < > | # ^ [ ]'); this.refreshTitle(); return; }
		const dir = this.file.parent && !this.file.parent.isRoot() ? this.file.parent.path + "/" : "";
		await this.flush();
		try { await this.app.fileManager.renameFile(this.file, `${dir}${name}.md`); }
		catch (e) { new Notice(`Couldn't rename: ${e instanceof Error ? e.message : String(e)}`); this.refreshTitle(); }
	}

	// ---- saving ----
	private schedule(): void {
		window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => void this.save(), 800);
		this.leaf.tabHeaderEl.toggleClass("is-unsaved", true);
	}
	hasUnsavedEdits(): boolean { return this.dirty; }
	async save(): Promise<void> {
		const file = this.file;
		if (!file || !this.dirty || this.saving || this.resolving) return;
		window.clearTimeout(this.timer);
		const text = this.cm.state.doc.toString();
		this.saving = true;
		try {
			await this.app.vault.save(file, text, this.version);
			this.version = this.app.vault.versionOf(file);
			this.dirty = this.cm.state.doc.toString() !== text;
		} catch (e) {
			if (e instanceof ApiError && e.status === 412) { this.saving = false; await this.conflict(); return; }
			new Notice(`Couldn't save "${file.basename}": ${e instanceof Error ? e.message : String(e)}. Your text is still here; it will try again.`, 8000);
			this.schedule();
		} finally {
			this.saving = false;
		}
		if (this.dirty) this.schedule();
		else this.leaf.tabHeaderEl.toggleClass("is-unsaved", false);
	}
	private async flush(): Promise<void> {
		window.clearTimeout(this.timer);
		if (this.dirty) await this.save();
	}
	// The file changed on disk and it wasn't this tab's own save.
	private async changedOnDisk(): Promise<void> {
		if (!this.file || this.saving || this.resolving) return;
		const disk = this.app.vault.textOf(this.file), mine = this.cm.state.doc.toString();
		if (disk === mine) { this.version = this.app.vault.versionOf(this.file); this.dirty = false; return; }
		if (this.dirty) return this.conflict();
		// No unsaved edits here: just show the new text, keeping the cursor and scroll where they were.
		const head = Math.min(this.cm.state.selection.main.head, disk.length), top = this.cm.scrollDOM.scrollTop;
		this.settingText = true;
		this.cm.dispatch({ changes: { from: 0, to: mine.length, insert: disk }, selection: { anchor: head } });
		this.settingText = false;
		this.cm.scrollDOM.scrollTop = top;
		this.version = this.app.vault.versionOf(this.file);
		if (this.mode === "preview") this.redrawSoon();
	}
	private async conflict(): Promise<void> {
		const file = this.file;
		if (!file || this.resolving) return;
		this.resolving = true;
		try {
			const mine = this.cm.state.doc.toString();
			const theirs = await this.app.vault.read(file).catch(() => null);
			if (theirs === mine) { this.version = this.app.vault.versionOf(file); this.dirty = false; return; }
			const choice = await new Promise<Choice>((done) => new ConflictModal(this, file.basename, mine, theirs, done).open());
			if (choice === "mine" && theirs !== null) {
				await this.app.vault.modify(file, mine);
			} else {
				if (choice === "both") {
					const dir = file.parent && !file.parent.isRoot() ? file.parent.path + "/" : "";
					let name = `${dir}${file.basename} (my version).md`;
					for (let i = 2; this.app.vault.getAbstractFileByPath(name); i++) name = `${dir}${file.basename} (my version ${i}).md`;
					await this.app.vault.create(name, mine);
					new Notice(`Your edits are saved as "${name.replace(/^.*\//, "")}".`, 8000);
				}
				if (theirs !== null) this.setText(theirs);
			}
			this.version = this.app.vault.versionOf(file);
			this.dirty = false;
			this.leaf.tabHeaderEl.toggleClass("is-unsaved", false);
			if (this.mode === "preview") this.redrawSoon();
		} finally {
			this.resolving = false;
		}
	}

	// ---- reading mode ----
	setMode(mode: "source" | "preview"): void {
		this.mode = mode;
		this.sourceEl.toggle(mode === "source");
		this.previewEl.toggle(mode === "preview");
		setIcon(this.modeButton, mode === "source" ? "book-open" : "pencil-line");
		this.modeButton.title = mode === "source" ? "Reading mode (⌘E)" : "Edit (⌘E)";
		if (mode === "preview") void this.draw();
		else this.cm.requestMeasure();
		this.app.workspace.requestSaveLayout();
	}
	private redrawSoon(): void {
		window.clearTimeout(this.drawn);
		this.drawn = window.setTimeout(() => void this.draw(), 150);
	}
	private async draw(): Promise<void> {
		const file = this.file;
		if (!file) return;
		const text = this.cm.state.doc.toString(), top = this.previewEl.scrollTop;
		const page = createDiv({ cls: "markdown-preview-view markdown-rendered" });
		const sizer = page.createDiv({ cls: "markdown-preview-sizer" });
		sizer.createDiv({ cls: "inline-title", text: file.basename });
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		if (fm && splitFrontmatter(text).raw) MarkdownRenderer.renderProperties(fm, sizer);
		await MarkdownRenderer.render(this.app, text, sizer, file.path, this);
		this.previewEl.replaceChildren(page);
		this.previewEl.scrollTop = top;
	}

	// ---- [[ link suggestions ----
	private completeLink(c: CompletionContext): CompletionResult | null {
		const before = c.matchBefore(/!?\[\[[^[\]|\n]*$/);
		if (!before) return null;
		const typed = before.text.replace(/^!?\[\[/, ""), start = before.to - typed.length;
		const finish = (view: EditorView, label: string, from: number, to: number) => {
			const closed = view.state.sliceDoc(to, to + 2) === "]]";
			view.dispatch({ changes: { from, to, insert: label + (closed ? "" : "]]") }, selection: { anchor: from + label.length + 2 } });
		};
		const hash = typed.indexOf("#");
		if (hash >= 0) {
			const note = this.app.metadataCache.getFirstLinkpathDest(parseLinktext(typed).path, this.file?.path ?? "");
			const hs = (note ? this.app.metadataCache.getFileCache(note)?.headings : null) ?? [];
			return { from: start + hash + 1, validFor: /^[^[\]|\n]*$/, options: hs.map((h) => ({ label: h.heading, detail: `H${h.level}`, apply: (v, _c, from, to) => finish(v, h.heading, from, to) })) };
		}
		const mc = this.app.metadataCache;
		return {
			from: start,
			validFor: /^[^[\]|#\n]*$/,
			options: this.app.vault.getFiles().map((f) => {
				const label = mc.fileToLinktext(f, this.file?.path ?? "");
				return { label, detail: f.parent && !f.parent.isRoot() ? f.parent.path : "", boost: f.extension === "md" ? 1 : 0, apply: (v: EditorView, _c: unknown, from: number, to: number) => finish(v, label, from, to) };
			}),
		};
	}

	async onClose(): Promise<void> {
		await super.onClose();
		this.cm.destroy();
	}
	onResize(): void { this.cm?.requestMeasure(); }
}

// Wraps the selection in ** or *, or unwraps it if it already is.
function wrap(view: EditorView, m: string): boolean {
	view.dispatch(view.state.changeByRange((r) => {
		const inside = view.state.sliceDoc(r.from, r.to);
		const has = view.state.sliceDoc(r.from - m.length, r.from) === m && view.state.sliceDoc(r.to, r.to + m.length) === m;
		if (has) return { changes: [{ from: r.from - m.length, to: r.from }, { from: r.to, to: r.to + m.length }], range: EditorSelection.range(r.from - m.length, r.to - m.length) };
		return { changes: [{ from: r.from, insert: m }, { from: r.to, insert: m }], range: EditorSelection.range(r.from + m.length, r.from + m.length + inside.length) };
	}));
	return true;
}
