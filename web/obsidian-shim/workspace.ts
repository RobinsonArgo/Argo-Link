// Tabs. Obsidian's Workspace, WorkspaceLeaf (one tab) and View classes. Notes, images and every add-on screen
// are views that open in a tab of the main area.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { App } from "./app.ts";
import { Component, Events } from "./events.ts";
import { setIcon } from "./icons.ts";
import { parseLinktext } from "./metadata.ts";
import { Menu } from "./ui.ts";
import { TFile } from "./vault.ts";

export interface ViewState { type: string; state?: any; active?: boolean; pinned?: boolean }
export interface OpenViewState { active?: boolean; state?: any; eState?: any }

export abstract class View extends Component {
	app: App;
	leaf: WorkspaceLeaf;
	containerEl: HTMLElement;
	icon = "file";
	navigation = false;
	constructor(leaf: WorkspaceLeaf) {
		super();
		this.leaf = leaf;
		this.app = leaf.app;
		this.containerEl = createDiv({ cls: "workspace-leaf-content" });
	}
	abstract getViewType(): string;
	abstract getDisplayText(): string;
	getIcon(): string { return this.icon; }
	onOpen(): Promise<void> | void {}
	onClose(): Promise<void> | void {}
	getState(): any { return {}; }
	setState(_state: any, _result: any): Promise<void> | void {}
	getEphemeralState(): any { return {}; }
	setEphemeralState(_state: any): void {}
	onResize(): void {}
	onPaneMenu(_menu: Menu, _source: string): void {}
}

export abstract class ItemView extends View {
	headerEl: HTMLElement;
	titleEl: HTMLElement;
	actionsEl: HTMLElement;
	contentEl: HTMLElement;
	constructor(leaf: WorkspaceLeaf) {
		super(leaf);
		// Add-ons reach the content as containerEl.children[1], so the header must stay the first child.
		this.headerEl = this.containerEl.createDiv({ cls: "view-header" });
		const nav = this.headerEl.createDiv({ cls: "view-header-nav-buttons" });
		const back = nav.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "Back" } });
		const forward = nav.createEl("button", { cls: "clickable-icon", attr: { "aria-label": "Forward" } });
		setIcon(back, "arrow-left");
		setIcon(forward, "arrow-right");
		back.addEventListener("click", () => void this.leaf.go(-1));
		forward.addEventListener("click", () => void this.leaf.go(1));
		this.titleEl = this.headerEl.createDiv({ cls: "view-header-title-container" }).createDiv({ cls: "view-header-title" });
		this.actionsEl = this.headerEl.createDiv({ cls: "view-actions" });
		this.contentEl = this.containerEl.createDiv({ cls: "view-content" });
	}
	addAction(icon: string, title: string, fn: (e: MouseEvent) => unknown): HTMLElement {
		const el = createEl("button", { cls: "clickable-icon view-action", attr: { "aria-label": title }, title });
		setIcon(el, icon);
		el.addEventListener("click", (e) => void fn(e));
		this.actionsEl.prepend(el);
		return el;
	}
}

// A view that shows one file. The file is part of its state, so the tab comes back after a reload.
export abstract class FileView extends ItemView {
	file: TFile | null = null;
	allowNoFile = false;
	navigation = true;
	getDisplayText(): string { return this.file?.basename ?? "No file"; }
	getState(): any { return { file: this.file?.path ?? null }; }
	async setState(state: any, _result: any): Promise<void> {
		const file = state?.file ? this.app.vault.getFileByPath(state.file as string) : null;
		if (file === this.file) return;
		if (this.file) await this.onUnloadFile(this.file);
		this.file = file;
		if (file) await this.onLoadFile(file);
	}
	onLoadFile(_file: TFile): Promise<void> | void {}
	onUnloadFile(_file: TFile): Promise<void> | void {}
	async onClose(): Promise<void> { if (this.file) await this.onUnloadFile(this.file); }
}

class EmptyView extends ItemView {
	getViewType(): string { return "empty"; }
	getDisplayText(): string { return "New tab"; }
	onOpen(): void {
		const box = this.contentEl.createDiv({ cls: "empty-state" }).createDiv({ cls: "empty-state-container" });
		box.createDiv({ cls: "empty-state-title", text: "No file is open" });
		const list = box.createDiv({ cls: "empty-state-action-list" });
		for (const id of ["switcher:open", "file-explorer:new-file", "app:go-home", "command-palette:open"]) {
			const cmd = this.app.commands.commands[id];
			if (cmd) list.createDiv({ cls: "empty-state-action", text: `${cmd.name}${cmd.hotkeyText ? ` (${cmd.hotkeyText})` : ""}` }).addEventListener("click", () => this.app.commands.executeCommandById(id));
		}
	}
}

export class WorkspaceLeaf extends Events {
	app: App;
	view!: View;
	containerEl = createDiv({ cls: "workspace-leaf" });
	tabHeaderEl = createDiv({ cls: "workspace-tab-header" });
	pinned = false;
	private titleEl: HTMLElement;
	private iconEl: HTMLElement;
	private history: ViewState[] = [];
	private at = -1;

	constructor(app: App) {
		super();
		this.app = app;
		const inner = this.tabHeaderEl.createDiv({ cls: "workspace-tab-header-inner" });
		this.iconEl = inner.createDiv({ cls: "workspace-tab-header-inner-icon" });
		this.titleEl = inner.createDiv({ cls: "workspace-tab-header-inner-title" });
		const close = inner.createDiv({ cls: "workspace-tab-header-inner-close-button", attr: { "aria-label": "Close" } });
		setIcon(close, "x");
		close.addEventListener("click", (e) => { e.stopPropagation(); this.detach(); });
		this.tabHeaderEl.addEventListener("click", () => this.app.workspace.setActiveLeaf(this, { focus: true }));
		this.tabHeaderEl.addEventListener("auxclick", (e) => { if (e.button === 1) this.detach(); });
		this.tabHeaderEl.addEventListener("contextmenu", (e) => {
			const ws = this.app.workspace;
			new Menu()
				.addItem((i) => i.setTitle("Close").setIcon("x").onClick(() => this.detach()))
				.addItem((i) => i.setTitle("Close the other tabs").onClick(() => ws.leaves.filter((l) => l !== this && !l.pinned).forEach((l) => l.detach())))
				.addItem((i) => i.setTitle(this.pinned ? "Unpin" : "Pin").setIcon("pin").onClick(() => this.setPinned(!this.pinned)))
				.showAtMouseEvent(e);
		});
		this.setView(new EmptyView(this));
	}

	private setView(view: View): void {
		this.view = view;
		view.containerEl.dataset.type = view.getViewType();
		this.containerEl.replaceChildren(view.containerEl);
		view.load();
	}
	updateHeader(): void {
		const text = this.getDisplayText();
		this.titleEl.setText(text);
		this.tabHeaderEl.title = text; // a tab too narrow for its name still tells it on hover
		this.tabHeaderEl.setAttribute("aria-label", text);
		this.tabHeaderEl.toggleClass("is-pinned", this.pinned);
		setIcon(this.iconEl, this.pinned ? "pin" : this.view.getIcon());
		if (this.view instanceof ItemView) {
			this.view.titleEl.setText(text);
			const nav = this.view.headerEl.querySelectorAll<HTMLButtonElement>(".view-header-nav-buttons button");
			nav[0].disabled = this.at <= 0;
			nav[1].disabled = this.at >= this.history.length - 1;
		}
		if (this.app.workspace.activeLeaf === this) document.title = `${text} - ${this.app.vault.getName()}`;
	}
	getDisplayText(): string { return this.view.getDisplayText(); }
	getIcon(): string { return this.view.getIcon(); }
	getViewState(): ViewState { return { type: this.view.getViewType(), state: this.view.getState(), pinned: this.pinned }; }
	setPinned(pinned: boolean): void { this.pinned = pinned; this.updateHeader(); this.app.workspace.requestSaveLayout(); }

	async setViewState(vs: ViewState, eState?: any, record = true): Promise<void> {
		const ws = this.app.workspace;
		if (this.view.getViewType() !== vs.type) {
			const old = this.view;
			await old.onClose();
			old.unload();
			const make = this.app.viewRegistry.creators.get(vs.type);
			this.setView(make ? make(this) : new EmptyView(this));
			await this.view.onOpen();
		}
		await this.view.setState(vs.state ?? {}, { history: record });
		if (vs.pinned !== undefined) this.pinned = vs.pinned;
		if (record && vs.type !== "empty") {
			const now = this.getViewState();
			if (JSON.stringify(this.history[this.at]) !== JSON.stringify(now)) {
				this.history.splice(this.at + 1);
				this.history.push(now);
				this.at = this.history.length - 1;
			}
		}
		if (eState) this.view.setEphemeralState(eState);
		this.updateHeader();
		// A new file in the tab that is already in front is still news for the links panel and the add-ons.
		const inFront = ws.activeLeaf === this;
		if (vs.active) ws.setActiveLeaf(this, { focus: true });
		if (inFront) ws.announce();
		ws.trigger("layout-change");
		ws.requestSaveLayout();
	}
	// Back (-1) or forward (+1) through what this tab has shown.
	async go(by: number): Promise<void> {
		const to = this.history[this.at + by];
		if (!to) return;
		this.at += by;
		await this.setViewState({ ...to, active: true }, undefined, false);
	}
	async openFile(file: TFile, open: OpenViewState = {}): Promise<void> {
		const type = this.app.viewRegistry.typeFor(file.extension);
		await this.setViewState({ type, state: { ...(open.state ?? {}), file: file.path }, active: open.active ?? true }, open.eState);
	}
	detach(): void {
		void Promise.resolve(this.view.onClose()).catch(console.error);
		this.view.unload();
		this.app.workspace.remove(this);
	}
}

export class Workspace extends Events {
	app: App;
	containerEl = createDiv({ cls: "workspace-tabs mod-root" });
	leaves: WorkspaceLeaf[] = [];
	activeLeaf: WorkspaceLeaf | null = null;
	layoutReady = false;
	private headersEl: HTMLElement;
	private leavesEl: HTMLElement;
	private ready: (() => unknown)[] = [];
	private saveTimer = 0;
	private recent: WorkspaceLeaf[] = [];

	constructor(app: App) {
		super();
		this.app = app;
		const bar = this.containerEl.createDiv({ cls: "workspace-tab-header-container" });
		this.headersEl = bar.createDiv({ cls: "workspace-tab-header-container-inner" });
		const plus = bar.createDiv({ cls: "workspace-tab-header-new-tab clickable-icon", attr: { "aria-label": "New tab" } });
		setIcon(plus, "plus");
		plus.addEventListener("click", () => this.setActiveLeaf(this.getLeaf("tab"), { focus: true }));
		this.leavesEl = this.containerEl.createDiv({ cls: "workspace-tab-container" });
		const vault = app.vault;
		vault.on("rename", () => { this.leaves.forEach((l) => l.updateHeader()); this.requestSaveLayout(); });
		vault.on("delete", (f: unknown) => this.leaves.filter((l) => (l.view as Partial<FileView>).file === f).forEach((l) => l.detach()));
	}

	private createLeaf(): WorkspaceLeaf {
		const leaf = new WorkspaceLeaf(this.app);
		this.leaves.push(leaf);
		this.headersEl.appendChild(leaf.tabHeaderEl);
		this.leavesEl.appendChild(leaf.containerEl);
		leaf.updateHeader();
		if (!this.activeLeaf) this.setActiveLeaf(leaf);
		else leaf.containerEl.hide();
		return leaf;
	}
	remove(leaf: WorkspaceLeaf): void {
		const i = this.leaves.indexOf(leaf);
		if (i < 0) return;
		this.leaves.splice(i, 1);
		this.recent = this.recent.filter((l) => l !== leaf);
		leaf.tabHeaderEl.remove();
		leaf.containerEl.remove();
		if (this.activeLeaf === leaf) {
			this.activeLeaf = null;
			const next = this.recent[this.recent.length - 1] ?? this.leaves[Math.min(i, this.leaves.length - 1)] ?? this.createLeaf();
			this.setActiveLeaf(next, { focus: true });
		}
		this.trigger("layout-change");
		this.requestSaveLayout();
	}

	// false or nothing: the current tab (a new one if it is pinned). true or "tab": a new tab.
	getLeaf(newLeaf?: boolean | "tab" | "split" | "window"): WorkspaceLeaf {
		if (!newLeaf && this.activeLeaf && !this.activeLeaf.pinned) return this.activeLeaf;
		const empty = newLeaf ? null : this.leaves.find((l) => l.view.getViewType() === "empty");
		return empty ?? this.createLeaf();
	}
	// Obsidian's side panels. Here every view opens as a tab in the main area.
	getRightLeaf(_split: boolean): WorkspaceLeaf { return this.createLeaf(); }
	getLeftLeaf(_split: boolean): WorkspaceLeaf { return this.createLeaf(); }
	async ensureSideLeaf(type: string, _side: string, opts?: { active?: boolean; reveal?: boolean }): Promise<WorkspaceLeaf> {
		const leaf = this.getLeavesOfType(type)[0] ?? this.createLeaf();
		await leaf.setViewState({ type, active: opts?.active ?? true });
		return leaf;
	}
	getMostRecentLeaf(): WorkspaceLeaf | null { return this.activeLeaf; }
	getLeavesOfType(type: string): WorkspaceLeaf[] { return this.leaves.filter((l) => l.view.getViewType() === type); }
	iterateAllLeaves(fn: (leaf: WorkspaceLeaf) => unknown): void { [...this.leaves].forEach(fn); }
	iterateRootLeaves(fn: (leaf: WorkspaceLeaf) => unknown): void { [...this.leaves].forEach(fn); }
	getActiveViewOfType<T extends View>(type: abstract new (...args: any[]) => T): T | null {
		const v = this.activeLeaf?.view;
		return v instanceof type ? v : null;
	}
	getActiveFile(): TFile | null { return (this.activeLeaf?.view as Partial<FileView> | undefined)?.file ?? null; }
	detachLeavesOfType(type: string): void { this.getLeavesOfType(type).forEach((l) => l.detach()); }

	setActiveLeaf(leaf: WorkspaceLeaf, _params?: { focus?: boolean } | boolean): void {
		const changed = this.activeLeaf !== leaf;
		this.activeLeaf = leaf;
		this.recent = [...this.recent.filter((l) => l !== leaf), leaf];
		for (const l of this.leaves) {
			l.tabHeaderEl.toggleClass("is-active", l === leaf);
			l.containerEl.toggle(l === leaf);
		}
		leaf.tabHeaderEl.scrollIntoView({ block: "nearest", inline: "nearest" });
		leaf.updateHeader();
		leaf.view.onResize();
		if (changed) { this.announce(); this.requestSaveLayout(); }
	}
	// Tells listeners (the links panel, add-ons) which tab and file are in front now.
	announce(): void {
		this.trigger("active-leaf-change", this.activeLeaf);
		this.trigger("file-open", this.getActiveFile());
	}
	revealLeaf(leaf: WorkspaceLeaf): Promise<void> { this.setActiveLeaf(leaf, { focus: true }); return Promise.resolve(); }

	// Follows a link the way a click on it does. A link to a note that doesn't exist yet creates the note.
	async openLinkText(linktext: string, sourcePath: string, newLeaf?: boolean | "tab" | "split" | "window", open: OpenViewState = {}): Promise<void> {
		const { path, subpath } = parseLinktext(linktext);
		let file = this.app.metadataCache.getFirstLinkpathDest(path, sourcePath);
		if (!file) {
			if (!path.trim()) return;
			const name = /\.[a-z0-9]+$/i.test(path) ? path : `${path}.md`;
			file = await this.app.vault.create(name, "");
		}
		const leaf = this.getLeaf(newLeaf);
		await leaf.openFile(file, { ...open, eState: { ...(open.eState ?? {}), ...(subpath ? { subpath } : {}) } });
	}

	onLayoutReady(fn: () => unknown): void {
		if (this.layoutReady) window.setTimeout(fn, 0);
		else this.ready.push(fn);
	}
	requestSaveLayout(): void {
		if (!this.layoutReady) return;
		window.clearTimeout(this.saveTimer);
		this.saveTimer = window.setTimeout(() => {
			const tabs = this.leaves.map((l) => l.getViewState()).filter((s) => s.type !== "empty");
			const active = this.activeLeaf ? this.leaves.filter((l) => l.view.getViewType() !== "empty").indexOf(this.activeLeaf) : -1;
			try { localStorage.setItem(this.layoutKey(), JSON.stringify({ tabs, active })); } catch { /* private window: the tabs just won't come back */ }
		}, 300);
	}
	private layoutKey(): string { return `argo-link-web:tabs:${this.app.vault.getName()}`; }
	// Reopens the tabs from last time. Returns false if there were none.
	async restoreLayout(): Promise<boolean> {
		let saved: { tabs: ViewState[]; active: number } | null = null;
		try { saved = JSON.parse(localStorage.getItem(this.layoutKey()) ?? "null"); } catch { /* start fresh */ }
		for (const [i, vs] of (saved?.tabs ?? []).entries()) {
			if (!this.app.viewRegistry.creators.has(vs.type)) continue;
			if (vs.state?.file && !this.app.vault.getFileByPath(vs.state.file as string)) continue;
			const leaf = this.getLeaf(i > 0 || this.activeLeaf?.view.getViewType() !== "empty" ? "tab" : false);
			await leaf.setViewState({ ...vs, active: false }).catch(console.error);
			if (i === saved!.active) this.setActiveLeaf(leaf);
		}
		return this.leaves.some((l) => l.view.getViewType() !== "empty");
	}
	finishLayout(): void {
		if (!this.leaves.length) this.createLeaf();
		this.layoutReady = true;
		for (const fn of this.ready.splice(0)) { try { void fn(); } catch (e) { console.error(e); } }
		this.trigger("layout-ready");
	}
}
