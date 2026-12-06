// Argo-Link Web: starts the app in the browser. Loads the vault, lays out the window (file tree, tabs, links panel),
// registers the commands and reopens the tabs from last time.
import "katex/dist/katex.min.css";
import "./app.css";
import "../obsidian-shim/dom.ts";
import { App, Keymap } from "../obsidian-shim/app.ts";
import { setIcon } from "../obsidian-shim/icons.ts";
import { Notice } from "../obsidian-shim/ui.ts";
import { accessReminder, codeScreen, getAccess } from "./access.ts";
import { loadAddons } from "./addons.ts";
import { BookmarksPanel } from "./bookmarks.ts";
import { catchAddonRequests, ClaudePanel, JOBS } from "./claude.ts";
import { HOME_VIEW, HomeView } from "./home.ts";
import { MarkdownView } from "./editor.ts";
import { CommandPalette, QuickSwitcher } from "./palette.ts";
import { needsSetup } from "./logic.ts";
import { LinksPanel } from "./panels.ts";
import { mainNotes, SETUP_VIEW, SetupView } from "./setup.ts";
import { ask, FileTree, newNote, SearchPanel, TagPanel } from "./sidebar.ts";
import { MEDIA_EXTENSIONS, MediaView } from "./views.ts";

const store = {
	get: (k: string): string | null => { try { return localStorage.getItem(`argo-link-web:${k}`); } catch { return null; } },
	set: (k: string, v: string): void => { try { localStorage.setItem(`argo-link-web:${k}`, v); } catch { /* private window */ } },
};

// Uses the vault's own Obsidian look: light or dark, the accent color, the theme and the CSS snippets that are switched on.
async function applyAppearance(app: App): Promise<void> {
	const a = app.vault.adapter, dir = app.vault.configDir;
	let look: { theme?: string; cssTheme?: string; accentColor?: string; enabledCssSnippets?: string[]; baseFontSize?: number } = {};
	try { look = JSON.parse(await a.read(`${dir}/appearance.json`)); } catch { /* a vault without settings yet */ }
	const system = window.matchMedia("(prefers-color-scheme: dark)");
	const setMode = () => {
		const choice = store.get("mode") ?? (look.theme === "moonstone" ? "light" : look.theme === "obsidian" ? "dark" : "system");
		const dark = choice === "dark" || (choice === "system" && system.matches);
		document.body.classList.toggle("theme-dark", dark);
		document.body.classList.toggle("theme-light", !dark);
	};
	setMode();
	system.addEventListener("change", setMode);
	app.commands.addCommand({ id: "theme:toggle", name: "Switch between light and dark", callback: () => { store.set("mode", document.body.classList.contains("theme-dark") ? "light" : "dark"); setMode(); } });
	if (look.accentColor && /^#[0-9a-f]{6}$/i.test(look.accentColor)) {
		const [r, g, b] = [1, 3, 5].map((i) => parseInt(look.accentColor!.slice(i, i + 2), 16) / 255);
		const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
		const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
		const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
		document.body.style.setProperty("--accent-h", String(Math.round(h * 60 + 360) % 360));
		document.body.style.setProperty("--accent-s", `${Math.round(s * 100)}%`);
		document.body.style.setProperty("--accent-l", `${Math.round(l * 100)}%`);
	}
	if (look.baseFontSize) document.body.style.setProperty("--font-text-size", `${look.baseFontSize}px`);
	const sheets = [...(look.cssTheme ? [`${dir}/themes/${look.cssTheme}/theme.css`] : []), ...(look.enabledCssSnippets ?? []).map((s) => `${dir}/snippets/${s}.css`)];
	for (const path of sheets) {
		const css = await a.read(path).catch(() => null);
		if (css !== null) document.head.createEl("style", { text: css, attr: { "data-vault-css": path } });
	}
}

async function boot(): Promise<void> {
	// Nothing in the vault is read until this computer has a code that works.
	let access = await getAccess();
	if (!access.ok) {
		document.getElementById("boot")?.toggleAttribute("hidden", true);
		access = await codeScreen(access);
		document.getElementById("boot")?.toggleAttribute("hidden", false);
	}
	const app = new App();
	await app.vault.load();
	app.metadataCache.init();
	app.viewRegistry.creators.set("markdown", (leaf) => new MarkdownView(leaf));
	app.viewRegistry.creators.set("media", (leaf) => new MediaView(leaf));
	app.viewRegistry.creators.set(HOME_VIEW, (leaf) => new HomeView(leaf));
	const claude = new ClaudePanel(app);
	app.viewRegistry.creators.set(SETUP_VIEW, (leaf) => new SetupView(leaf, claude));
	app.viewRegistry.extensions.set("md", "markdown");
	for (const e of MEDIA_EXTENSIONS) app.viewRegistry.extensions.set(e, "media");
	await applyAppearance(app);

	// ---- the window ----
	document.getElementById("boot")?.remove();
	const shell = document.body.createDiv({ cls: "app-container" });
	const row = shell.createDiv({ cls: "horizontal-main-container" });
	const ribbon = row.createDiv({ cls: "workspace-ribbon side-dock-ribbon mod-left" });
	const left = row.createDiv({ cls: "workspace-split mod-horizontal mod-left-split" });
	const leftHandle = row.createDiv({ cls: "workspace-leaf-resize-handle" });
	row.createDiv({ cls: "workspace-split mod-vertical mod-root" }).appendChild(app.workspace.containerEl);
	const rightHandle = row.createDiv({ cls: "workspace-leaf-resize-handle" });
	const right = row.createDiv({ cls: "workspace-split mod-horizontal mod-right-split" });
	shell.appendChild(app.statusBarEl);

	const side = (el: HTMLElement, handle: HTMLElement, key: string, fallback: number, sign: 1 | -1) => {
		const set = (w: number) => { el.style.width = `${Math.max(180, Math.min(w, 700))}px`; };
		set(Number(store.get(`${key}-width`)) || fallback);
		const toggle = (show?: boolean) => { const on = show ?? el.hasClass("is-collapsed"); el.toggleClass("is-collapsed", !on); handle.toggleClass("is-collapsed", !on); store.set(`${key}-open`, on ? "1" : "0"); app.workspace.activeLeaf?.view.onResize(); };
		if (store.get(`${key}-open`) === "0") toggle(false);
		handle.addEventListener("mousedown", (down) => {
			down.preventDefault();
			const start = el.getBoundingClientRect().width;
			const move = (e: MouseEvent) => set(start + (e.clientX - down.clientX) * sign);
			const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); document.body.removeClass("is-resizing"); store.set(`${key}-width`, String(parseInt(el.style.width))); app.workspace.activeLeaf?.view.onResize(); };
			document.body.addClass("is-resizing");
			document.addEventListener("mousemove", move);
			document.addEventListener("mouseup", up);
		});
		return toggle;
	};
	const toggleLeft = side(left, leftHandle, "left", 290, 1);
	const toggleRight = side(right, rightHandle, "right", 300, -1);

	// Left side: the pinned notes on top, then Bookmarks / Files / Search / Tags
	const pins = left.createDiv({ cls: "pinned-notes" });
	const tree = new FileTree(app), search = new SearchPanel(app);
	const showSearch = (q?: string) => { toggleLeft(true); pick("search"); if (q !== undefined) search.search(q); else search.input.focus(); };
	const tagPanel = new TagPanel(app, (tag) => showSearch(tag));
	const head = left.createDiv({ cls: "workspace-tab-header-container sidebar-tabs" });
	const body = left.createDiv({ cls: "workspace-leaf-content sidebar-content" });
	const panes: Record<string, { el: HTMLElement; tab: HTMLElement }> = {};
	const pick = (id: string) => { for (const [k, p] of Object.entries(panes)) { p.el.toggle(k === id); p.tab.toggleClass("is-active", k === id); } store.set("left-pane", id); };
	const pane = (id: string, icon: string, title: string, el: HTMLElement) => {
		const tab = head.createDiv({ cls: "clickable-icon sidebar-tab", attr: { "aria-label": title }, title });
		setIcon(tab, icon);
		tab.addEventListener("click", () => pick(id));
		panes[id] = { el: body.appendChild(el), tab };
	};
	const files = createDiv({ cls: "nav-files-pane" });
	const filesHead = files.createDiv({ cls: "nav-header" });
	filesHead.createDiv({ cls: "nav-vault-name", text: app.vault.getName() });
	const button = (into: HTMLElement, icon: string, title: string, fn: () => unknown) => { const b = into.createDiv({ cls: "clickable-icon nav-action-button", attr: { "aria-label": title }, title }); setIcon(b, icon); b.addEventListener("click", () => void fn()); return b; };
	const here = () => { const f = app.workspace.getActiveFile(); return f?.parent ?? app.vault.getRoot(); };
	button(filesHead, "file-plus", "New note", () => app.commands.executeCommandById("file-explorer:new-file"));
	button(filesHead, "folder-plus", "New folder", async () => {
		const name = await ask(app, "New folder", "New folder", "Create");
		if (name) await app.vault.createFolder(`${here().isRoot() ? "" : here().path + "/"}${name}`).catch((e: Error) => new Notice(e.message));
	});
	files.appendChild(tree.el);
	const bookmarks = new BookmarksPanel(app, { folder: (f) => { pick("files"); tree.revealFolder(f); }, search: (q) => showSearch(q) });
	tree.bookmarks = bookmarks;
	pane("bookmarks", "bookmark", "Bookmarks", bookmarks.el);
	pane("files", "folder", "Files", files);
	pane("search", "search", "Search", search.el);
	pane("tags", "hash", "Tags", tagPanel.el);
	pick(store.get("left-pane") === "bookmarks" ? "bookmarks" : "files");
	void bookmarks.load();

	// Right side: links and outline / Claude Code
	const rightHead = right.createDiv({ cls: "workspace-tab-header-container sidebar-tabs" });
	const rightBody = right.createDiv({ cls: "workspace-leaf-content sidebar-content" });
	const rightPanes: Record<string, { el: HTMLElement; tab: HTMLElement }> = {};
	const pickRight = (id: string) => { for (const [k, p] of Object.entries(rightPanes)) { p.el.toggle(k === id); p.tab.toggleClass("is-active", k === id); } store.set("right-pane", id); claude.resize(); };
	for (const [id, icon, title, el] of [["links", "link", "Links and outline", new LinksPanel(app).el], ["claude", "bot", "Claude Code", claude.el]] as const) {
		const tab = rightHead.createDiv({ cls: "clickable-icon sidebar-tab", attr: { "aria-label": title }, title });
		setIcon(tab, icon);
		tab.createSpan({ text: title });
		tab.addEventListener("click", () => pickRight(id));
		rightPanes[id] = { el: rightBody.appendChild(el), tab };
	}
	pickRight(store.get("right-pane") === "claude" ? "claude" : "links");
	claude.onShow = () => { toggleRight(true); pickRight("claude"); };
	catchAddonRequests(claude);

	// Ribbon: side-panel toggles on top, add-on buttons in the middle, settings at the bottom
	button(ribbon, "panel-left", "Show or hide the left side", () => toggleLeft());
	button(ribbon, "house", "Home screen", () => app.commands.executeCommandById("app:home-screen"));
	ribbon.appendChild(app.ribbonEl);
	const low = ribbon.createDiv({ cls: "side-dock-settings" });
	button(low, "panel-right", "Show or hide the right side", () => toggleRight());
	button(low, "settings", "Settings", () => app.setting.open());

	// Status bar
	const status = app.statusBarEl;
	const online = status.createDiv({ cls: "status-bar-item mod-connection" });
	const counts = status.createDiv({ cls: "status-bar-item" });
	const count = () => {
		const v = app.workspace.getActiveViewOfType(MarkdownView);
		if (!v?.file) return void counts.setText("");
		const text = v.getViewData(), back = app.metadataCache.backlinks(v.file).size;
		counts.setText(`${back} backlink${back === 1 ? "" : "s"}   ${(text.match(/\S+/g) ?? []).length.toLocaleString()} words   ${text.length.toLocaleString()} characters`);
	};
	app.workspace.on("file-open", count);
	app.workspace.on("editor-change", count);
	app.metadataCache.on("resolved", count);
	accessReminder(app, access);
	// Once: how to get back here. A page can't add a bookmark itself, so say how.
	if (!store.get("bookmark-hint")) {
		store.set("bookmark-hint", "1");
		new Notice(`Bookmark this page (${navigator.platform.startsWith("Mac") ? "Cmd" : "Ctrl"}+D) so you can always get back to it. If it ever doesn't load, double-click Argo-Link Web on your Desktop.`, 15000);
	}
	app.vault.on("connection", (ok: boolean) => { online.setText(ok ? "" : "Lost the connection to Argo-Link Web on this computer. Reconnecting…"); online.toggleClass("is-error", !ok); });

	// ---- commands ----
	const cmd = app.commands;
	const note = () => app.workspace.getActiveViewOfType(MarkdownView);
	const home = () => app.vault.getFileByPath("Home.md");
	cmd.addCommand({ id: "switcher:open", name: "Open a note", hotkeys: [{ modifiers: ["Mod"], key: "o" }], callback: () => new QuickSwitcher(app).open() });
	cmd.addCommand({ id: "command-palette:open", name: "Show every command", hotkeys: [{ modifiers: ["Mod"], key: "p" }], callback: () => new CommandPalette(app).open() });
	cmd.addCommand({ id: "global-search:open", name: "Search every note", hotkeys: [{ modifiers: ["Mod", "Shift"], key: "f" }], callback: () => showSearch(note()?.editor.getSelection() || undefined) });
	cmd.addCommand({ id: "file-explorer:new-file", name: "New note", hotkeys: [{ modifiers: ["Alt"], key: "n" }], callback: () => void newNote(app, here()) });
	const homeScreen = async () => { const leaf = app.workspace.getLeavesOfType(HOME_VIEW)[0] ?? app.workspace.getLeaf("tab"); await leaf.setViewState({ type: HOME_VIEW, active: true }); };
	cmd.addCommand({ id: "app:home-screen", name: "Open the home screen", callback: homeScreen });
	const setupScreen = async () => { const leaf = app.workspace.getLeavesOfType(SETUP_VIEW)[0] ?? app.workspace.getLeaf("tab"); await leaf.setViewState({ type: SETUP_VIEW, active: true }); };
	cmd.addCommand({ id: "app:setup", name: "Open the Setup screen", callback: setupScreen });
	cmd.addCommand({ id: "bookmarks:open", name: "Show my bookmarks", callback: () => { toggleLeft(true); pick("bookmarks"); } });
	cmd.addCommand({ id: "bookmarks:toggle", name: "Bookmark this note, or remove its bookmark", hotkeys: [{ modifiers: ["Alt"], key: "b" }], checkCallback: (checking) => { const f = app.workspace.getActiveFile(); if (f && !checking) bookmarks.toggle(f); return !!f; } });
	// The pinned row: always there, whatever tab the left side is on.
	const drawPins = () => {
		pins.empty();
		const notes = mainNotes(app);
		const pin = (icon: string, text: string, title: string, fn: () => unknown) => { const b = pins.createEl("button", { cls: "pinned-note", title }); setIcon(b.createSpan(), icon); b.createSpan({ text }); b.addEventListener("click", () => void fn()); };
		const openNote = (path: string) => () => { const f = app.vault.getFileByPath(path); if (f) return app.workspace.getLeaf(false).openFile(f); };
		pin("house", "Home", "Home screen", homeScreen);
		if (notes.todo) pin("list-checks", "To Do", notes.todo.replace(/\.md$/, ""), openNote(notes.todo));
		if (notes.howTo) pin("book-open", "How to Use", notes.howTo.replace(/\.md$/, ""), openNote(notes.howTo));
		pin("clipboard-check", "Setup", "Setup: what's done and what's left", setupScreen);
	};
	drawPins();
	for (const ev of ["create", "delete", "rename"]) app.vault.on(ev, drawPins);
	cmd.addCommand({ id: "claude:open", name: "Claude Code: Show the panel", callback: () => claude.onShow() });
	for (const j of JOBS) cmd.addCommand({ id: `claude:${j.name.toLowerCase().replace(/\W+/g, "-")}`, name: `Claude Code: ${j.name}`, callback: () => claude.ask(j.prompt, j.name, j.needs) });
	cmd.addCommand({ id: "app:go-home", name: "Open the Home note", checkCallback: (checking) => { const h = home(); if (h && !checking) void app.workspace.getLeaf(false).openFile(h); return !!h; } });
	cmd.addCommand({ id: "markdown:toggle-preview", name: "Switch between editing and reading", hotkeys: [{ modifiers: ["Mod"], key: "e" }], checkCallback: (checking) => { const v = note(); if (v && !checking) v.setMode(v.getMode() === "source" ? "preview" : "source"); return !!v; } });
	cmd.addCommand({ id: "workspace:close", name: "Close this tab", hotkeys: [{ modifiers: ["Alt"], key: "w" }], callback: () => app.workspace.activeLeaf?.detach() });
	cmd.addCommand({ id: "workspace:new-tab", name: "New tab", hotkeys: [{ modifiers: ["Alt"], key: "t" }], callback: () => app.workspace.setActiveLeaf(app.workspace.getLeaf("tab")) });
	cmd.addCommand({ id: "app:go-back", name: "Go back", hotkeys: [{ modifiers: ["Mod", "Alt"], key: "ArrowLeft" }], callback: () => void app.workspace.activeLeaf?.go(-1) });
	cmd.addCommand({ id: "app:go-forward", name: "Go forward", hotkeys: [{ modifiers: ["Mod", "Alt"], key: "ArrowRight" }], callback: () => void app.workspace.activeLeaf?.go(1) });
	cmd.addCommand({ id: "app:toggle-left-sidebar", name: "Show or hide the left side", callback: () => toggleLeft() });
	cmd.addCommand({ id: "app:toggle-right-sidebar", name: "Show or hide the right side", callback: () => toggleRight() });
	cmd.addCommand({ id: "app:open-settings", name: "Open settings", hotkeys: [{ modifiers: ["Mod"], key: "," }], callback: () => app.setting.open() });
	cmd.addCommand({ id: "file-explorer:reveal", name: "Show this note in the file list", checkCallback: (checking) => { const f = app.workspace.getActiveFile(); if (f && !checking) { toggleLeft(true); pick("files"); tree.reveal(f); } return !!f; } });
	cmd.addCommand({ id: "file:rename", name: "Rename this note", hotkeys: [{ modifiers: [], key: "F2" }], checkCallback: (checking) => {
		const f = app.workspace.getActiveFile();
		if (f && !checking) void ask(app, `Rename "${f.name}"`, f.name, "Rename").then((name) => {
			if (!name || name === f.name) return;
			const dir = f.parent && !f.parent.isRoot() ? f.parent.path + "/" : "";
			return app.fileManager.renameFile(f, `${dir}${/\.[a-z0-9]+$/i.test(name) ? name : `${name}.${f.extension}`}`);
		}).catch((e: Error) => new Notice(`Couldn't rename: ${e.message}`));
		return !!f;
	} });
	cmd.addCommand({ id: "file:delete", name: "Delete this note", checkCallback: (checking) => { const f = app.workspace.getActiveFile(); if (f && !checking) void app.vault.trash(f).then(() => new Notice(`Moved "${f.name}" to the vault's .trash folder.`)); return !!f; } });
	cmd.addCommand({ id: "editor:save", name: "Save now", checkCallback: (checking) => { const v = note(); if (v && !checking) void v.save(); return !!v; } });

	// ---- clicks on links and tags, wherever they were drawn ----
	const follow = (e: MouseEvent) => {
		const a = (e.target as HTMLElement).closest?.("a");
		if (!a || (e.type === "auxclick" && e.button !== 1)) return;
		if (a.classList.contains("internal-link")) {
			e.preventDefault();
			const source = a.closest<HTMLElement>("[data-source-path]")?.dataset.sourcePath ?? "";
			void app.workspace.openLinkText(a.dataset.href ?? "", source, Keymap.isModEvent(e)).catch((err: Error) => new Notice(err.message));
		} else if (a.classList.contains("tag")) {
			e.preventDefault();
			showSearch(a.dataset.tag ?? a.textContent ?? "");
		} else if (a.getAttribute("href") === "#") e.preventDefault();
	};
	document.addEventListener("click", follow);
	document.addEventListener("auxclick", follow);

	// Nothing typed is lost when the tab is closed or hidden.
	const unsaved = () => app.workspace.leaves.map((l) => l.view).filter((v): v is MarkdownView => v instanceof MarkdownView && v.hasUnsavedEdits());
	document.addEventListener("visibilitychange", () => { if (document.hidden) unsaved().forEach((v) => void v.save()); });
	window.addEventListener("beforeunload", (e) => { const open = unsaved(); if (open.length) { open.forEach((v) => void v.save()); e.preventDefault(); } });

	// ---- tabs ----
	await loadAddons(app);
	if (!(await app.workspace.restoreLayout())) {
		await homeScreen();
	}
	// A vault that hasn't been set up opens on the Setup screen until it has.
	const about = mainNotes(app).about;
	if (about && needsSetup(app.vault.textOf(app.vault.getFileByPath(about)!))) await setupScreen();
	app.workspace.finishLayout();
	app.workspace.announce();
}

boot().catch((e: unknown) => {
	console.error(e);
	const el = document.getElementById("boot") ?? document.body.createDiv({ attr: { id: "boot" } });
	el.setText(`Argo-Link Web couldn't open the vault: ${e instanceof Error ? e.message : String(e)}`);
});
