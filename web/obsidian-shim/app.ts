// The app object every add-on receives (Obsidian's App), plus Plugin, commands, the settings window and helpers.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component } from "./events.ts";
import { setIcon } from "./icons.ts";
import { MetadataCache, parseYaml, splitFrontmatter, stringifyYaml } from "./metadata.ts";
import { Modal, Notice } from "./ui.ts";
import { TFile, Vault, type TAbstractFile } from "./vault.ts";
import { Workspace, type View, type WorkspaceLeaf } from "./workspace.ts";

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
export const Platform = {
	isDesktop: true,
	// False on purpose: add-ons check this before using Node (child_process) to open a terminal, which a browser can't do.
	isDesktopApp: false,
	isMobile: false, isMobileApp: false, isPhone: false, isTablet: false, isIosApp: false, isAndroidApp: false,
	isMacOS: mac,
	isWin: /Win/.test(navigator.platform),
	isLinux: /Linux/.test(navigator.platform),
	isSafari: /^((?!chrome|android).)*safari/i.test(navigator.userAgent),
	// Only Argo-Link Web sets this, so an add-on can tell it apart from Obsidian.
	isArgoLinkWeb: true,
};

export const Keymap = {
	// Did the click ask for a new tab? (Cmd/Ctrl-click or a middle click)
	isModEvent(e?: MouseEvent | KeyboardEvent | null): boolean | "tab" {
		if (!e) return false;
		return e.metaKey || e.ctrlKey || (e as MouseEvent).button === 1 ? "tab" : false;
	},
	isModifier(e: MouseEvent | KeyboardEvent, mod: string): boolean {
		return mod === "Mod" ? (mac ? e.metaKey : e.ctrlKey) : mod === "Shift" ? e.shiftKey : mod === "Alt" ? e.altKey : mod === "Ctrl" ? e.ctrlKey : e.metaKey;
	},
};

export function debounce<T extends unknown[]>(fn: (...args: T) => unknown, wait = 0, reset = false): ((...args: T) => void) & { cancel(): void } {
	let timer = 0, last: T | null = null;
	const run = (...args: T) => {
		last = args;
		if (timer && !reset) return;
		window.clearTimeout(timer);
		timer = window.setTimeout(() => { timer = 0; const a = last!; last = null; fn(...a); }, wait);
	};
	return Object.assign(run, { cancel: () => { window.clearTimeout(timer); timer = 0; } });
}

export interface RequestUrlParam { url: string; method?: string; contentType?: string; body?: string | ArrayBuffer; headers?: Record<string, string>; throw?: boolean }
export interface RequestUrlResponse { status: number; headers: Record<string, string>; arrayBuffer: ArrayBuffer; json: any; text: string }
// Fetches a web address through the local server, so the browser's cross-site rules don't block it (as in Obsidian).
export async function requestUrl(req: RequestUrlParam | string): Promise<RequestUrlResponse> {
	const r = typeof req === "string" ? { url: req } : req;
	const headers = { ...(r.headers ?? {}), ...(r.contentType ? { "content-type": r.contentType } : {}) };
	const body = r.body === undefined ? undefined : typeof r.body === "string" ? r.body : btoa(String.fromCharCode(...new Uint8Array(r.body)));
	const res = await fetch("/api/fetch", { method: "POST", body: JSON.stringify({ url: r.url, method: r.method ?? "GET", headers, body, binary: r.body !== undefined && typeof r.body !== "string" }) });
	const status = Number(res.headers.get("x-status") ?? res.status);
	const out: Record<string, string> = JSON.parse(res.headers.get("x-headers") ?? "{}");
	const arrayBuffer = await res.arrayBuffer();
	if (!res.ok && !res.headers.has("x-status")) throw new Error(`Request failed: ${new TextDecoder().decode(arrayBuffer).slice(0, 200)}`);
	if (status >= 400 && r.throw !== false) throw Object.assign(new Error(`Request failed, status ${status}`), { status, headers: out });
	let text: string | undefined;
	const read = () => (text ??= new TextDecoder().decode(arrayBuffer));
	return { status, headers: out, arrayBuffer, get text() { return read(); }, get json() { return JSON.parse(read()); } };
}
export const request = async (req: RequestUrlParam | string) => (await requestUrl(req)).text;

export interface Hotkey { modifiers: string[]; key: string }
export interface Command {
	id: string;
	name: string;
	icon?: string;
	hotkeys?: Hotkey[];
	hotkeyText?: string;
	callback?: () => unknown;
	checkCallback?: (checking: boolean) => boolean | void;
	editorCallback?: (editor: any, view: any) => unknown;
	editorCheckCallback?: (checking: boolean, editor: any, view: any) => boolean | void;
}
const keyText = (h: Hotkey) => [...h.modifiers.map((m) => (m === "Mod" ? (mac ? "⌘" : "Ctrl") : m === "Shift" ? (mac ? "⇧" : "Shift") : m === "Alt" ? (mac ? "⌥" : "Alt") : m)), h.key.length === 1 ? h.key.toUpperCase() : h.key].join(mac ? "" : "+");

export class Commands {
	commands: Record<string, Command> = {};
	private app: App;
	constructor(app: App) {
		this.app = app;
		document.addEventListener("keydown", (e) => {
			if (document.querySelector(".modal-container")) return;
			for (const c of Object.values(this.commands)) {
				for (const h of c.hotkeys ?? []) {
					const mod = mac ? e.metaKey : e.ctrlKey;
					if (h.key.toLowerCase() !== e.key.toLowerCase() || h.modifiers.includes("Mod") !== mod || h.modifiers.includes("Shift") !== e.shiftKey || h.modifiers.includes("Alt") !== e.altKey) continue;
					if (this.run(c, true)) { e.preventDefault(); e.stopPropagation(); this.run(c, false); return; }
				}
			}
		}, true);
	}
	addCommand(c: Command): Command {
		if (c.hotkeys?.length) c.hotkeyText = keyText(c.hotkeys[0]);
		this.commands[c.id] = c;
		return c;
	}
	removeCommand(id: string): void { delete this.commands[id]; }
	listCommands(): Command[] { return Object.values(this.commands); }
	// Commands that can run right now (an editor command needs a note in front).
	available(): Command[] { return this.listCommands().filter((c) => this.run(c, true)); }
	private run(c: Command, checking: boolean): boolean {
		const view = this.app.workspace.activeLeaf?.view as any;
		const editor = view?.editor;
		if (c.editorCheckCallback) return !!editor && c.editorCheckCallback(checking, editor, view) !== false;
		if (c.editorCallback) { if (!editor) return false; if (!checking) void c.editorCallback(editor, view); return true; }
		if (c.checkCallback) return c.checkCallback(checking) !== false;
		if (!checking) void c.callback?.();
		return !!c.callback;
	}
	executeCommandById(id: string): boolean {
		const c = this.commands[id];
		if (!c || !this.run(c, true)) return false;
		try { this.run(c, false); } catch (e) { console.error(e); new Notice(`"${c.name}" didn't work: ${e instanceof Error ? e.message : String(e)}`); }
		return true;
	}
}

export interface PluginManifest { id: string; name: string; version: string; description?: string; author?: string; dir?: string; minAppVersion?: string; isDesktopOnly?: boolean }

export abstract class Plugin extends Component {
	app: App;
	manifest: PluginManifest;
	constructor(app: App, manifest: PluginManifest) {
		super();
		this.app = app;
		this.manifest = manifest;
	}
	// Settings live in the same file Obsidian uses, so both apps share them.
	private dataPath(): string { return `${this.app.vault.configDir}/plugins/${this.manifest.id}/data.json`; }
	async loadData(): Promise<any> {
		const a = this.app.vault.adapter;
		if (!(await a.exists(this.dataPath()))) return null;
		try { return JSON.parse(await a.read(this.dataPath())); } catch { return null; }
	}
	async saveData(data: unknown): Promise<void> { await this.app.vault.adapter.write(this.dataPath(), JSON.stringify(data, null, 2)); }
	addCommand(c: Command): Command {
		const cmd = this.app.commands.addCommand({ ...c, id: `${this.manifest.id}:${c.id}`, name: `${this.manifest.name}: ${c.name}` });
		this.register(() => this.app.commands.removeCommand(cmd.id));
		return cmd;
	}
	addRibbonIcon(icon: string, title: string, fn: (e: MouseEvent) => unknown): HTMLElement {
		const el = this.app.addRibbonIcon(icon, title, fn);
		this.register(() => el.remove());
		return el;
	}
	addStatusBarItem(): HTMLElement {
		const el = this.app.statusBarEl.createDiv({ cls: `status-bar-item plugin-${this.manifest.id}` });
		this.register(() => el.remove());
		return el;
	}
	addSettingTab(tab: PluginSettingTab): void {
		this.app.setting.tabs.push(tab);
		this.register(() => { this.app.setting.tabs = this.app.setting.tabs.filter((t) => t !== tab); });
	}
	registerView(type: string, make: (leaf: WorkspaceLeaf) => View): void {
		this.app.viewRegistry.creators.set(type, make);
		this.register(() => { this.app.workspace.detachLeavesOfType(type); this.app.viewRegistry.creators.delete(type); });
	}
	registerExtensions(extensions: string[], type: string): void { for (const e of extensions) this.app.viewRegistry.extensions.set(e, type); }
	// Obsidian features this app doesn't have. Accepted so an add-on that uses them still loads.
	registerMarkdownPostProcessor(): void {}
	registerMarkdownCodeBlockProcessor(): void {}
	registerObsidianProtocolHandler(): void {}
	registerEditorExtension(): void {}
	registerHoverLinkSource(): void {}
}

export abstract class SettingTab {
	app: App;
	containerEl = createDiv({ cls: "vertical-tab-content" });
	name = "";
	constructor(app: App) { this.app = app; }
	abstract display(): void;
	hide(): void { this.containerEl.empty(); }
}
export abstract class PluginSettingTab extends SettingTab {
	plugin: Plugin;
	constructor(app: App, plugin: Plugin) {
		super(app);
		this.plugin = plugin;
		this.name = plugin.manifest.name;
	}
}

// The settings window: one page per add-on, listed on the left.
class SettingsWindow {
	tabs: SettingTab[] = [];
	private app: App;
	private modal: Modal | null = null;
	constructor(app: App) { this.app = app; }
	open(): void { this.openTab(this.tabs[0]); }
	openTabById(id: string): void { this.openTab(this.tabs.find((t) => (t as PluginSettingTab).plugin?.manifest.id === id) ?? this.tabs[0]); }
	close(): void { this.modal?.close(); }
	private openTab(first?: SettingTab): void {
		this.modal?.close();
		const modal = (this.modal = new Modal(this.app));
		modal.modalEl.addClass("mod-settings");
		modal.titleEl.remove();
		const nav = modal.contentEl.createDiv({ cls: "vertical-tab-header" });
		const page = modal.contentEl.createDiv({ cls: "vertical-tab-content-container" });
		let shown: SettingTab | null = null;
		const show = (tab: SettingTab, item: HTMLElement) => {
			shown?.hide();
			shown = tab;
			nav.findAll(".vertical-tab-nav-item").forEach((n) => n.toggleClass("is-active", n === item));
			page.replaceChildren(tab.containerEl);
			tab.containerEl.empty();
			tab.display();
		};
		if (!this.tabs.length) page.createDiv({ cls: "vertical-tab-content", text: "No add-on has settings yet." });
		for (const tab of this.tabs) {
			const item = nav.createDiv({ cls: "vertical-tab-nav-item", text: tab.name });
			item.addEventListener("click", () => show(tab, item));
			if (tab === first) show(tab, item);
		}
		modal.onClose = () => { shown?.hide(); this.modal = null; };
		modal.open();
	}
}

class FileManager {
	private app: App;
	constructor(app: App) { this.app = app; }
	// Lets a function change a note's frontmatter as an object, then writes it back.
	async processFrontMatter(file: TFile, fn: (frontmatter: any) => unknown): Promise<void> {
		const text = await this.app.vault.read(file);
		const fm = splitFrontmatter(text);
		let data: any = {};
		try { data = (fm.raw ? parseYaml(fm.yaml) : null) ?? {}; } catch { throw new Error(`The properties at the top of "${file.name}" aren't valid YAML.`); }
		await fn(data);
		const yaml = Object.keys(data).length ? `---\n${stringifyYaml(data)}---\n` : "";
		const next = yaml + fm.body;
		if (next !== text) await this.app.vault.modify(file, next);
	}
	generateMarkdownLink(file: TFile, sourcePath: string, subpath = "", alias = ""): string {
		return `${file.extension === "md" ? "" : "!"}[[${this.app.metadataCache.fileToLinktext(file, sourcePath)}${subpath}${alias ? `|${alias}` : ""}]]`;
	}
	getNewFileParent(_sourcePath: string): TAbstractFile { return this.app.vault.getRoot(); }
	// Renames or moves a file and rewrites the [[links]] to it in other notes, so nothing breaks.
	async renameFile(file: TAbstractFile, newPath: string): Promise<void> {
		const mc = this.app.metadataCache;
		const before = file instanceof TFile ? [...mc.backlinks(file)] : [];
		const oldText = file instanceof TFile ? mc.fileToLinktext(file, "") : "";
		await this.app.vault.rename(file, newPath);
		if (!(file instanceof TFile)) return;
		const newText = mc.fileToLinktext(file, "");
		if (newText === oldText) return; // moved to another folder: links by name still work
		let changed = 0;
		for (const [source, links] of before) {
			const note = this.app.vault.getFileByPath(source === newPath ? file.path : source);
			if (!note) continue;
			await this.app.vault.process(note, (text) => {
				for (const l of new Set(links.map((x) => x.original))) {
					const fixed = l.replace(/^(!?\[\[)([^#|\]]*)/, (_m, open: string) => open + newText);
					if (fixed !== l && text.includes(l)) { text = text.split(l).join(fixed); changed++; }
				}
				return text;
			});
		}
		if (changed) new Notice(`Updated ${changed} link${changed === 1 ? "" : "s"} to "${file.basename}".`);
	}
	trashFile(file: TAbstractFile): Promise<void> { return this.app.vault.trash(file); }
}

export class App {
	vault = new Vault();
	metadataCache = new MetadataCache(this.vault);
	workspace: Workspace;
	fileManager = new FileManager(this);
	commands: Commands;
	setting = new SettingsWindow(this);
	viewRegistry = {
		creators: new Map<string, (leaf: WorkspaceLeaf) => View>(),
		extensions: new Map<string, string>(),
		typeFor: (extension: string): string => this.viewRegistry.extensions.get(extension.toLowerCase()) ?? "media",
	};
	plugins = {
		plugins: {} as Record<string, Plugin>,
		manifests: {} as Record<string, PluginManifest>,
		enabledPlugins: new Set<string>(),
		getPlugin: (id: string): Plugin | null => this.plugins.plugins[id] ?? null,
	};
	ribbonEl = createDiv({ cls: "side-dock-actions" });
	statusBarEl = createDiv({ cls: "status-bar" });
	lastEvent: UIEvent | null = null;

	constructor() {
		this.workspace = new Workspace(this);
		this.commands = new Commands(this);
		(window as any).app = this;
	}
	addRibbonIcon(icon: string, title: string, fn: (e: MouseEvent) => unknown): HTMLElement {
		const el = this.ribbonEl.createDiv({ cls: "side-dock-ribbon-action clickable-icon", attr: { "aria-label": title }, title });
		setIcon(el, icon);
		el.addEventListener("click", (e) => void fn(e));
		return el;
	}
	// Starts an add-on. A broken add-on is reported and skipped; it never stops the app.
	async loadPlugin(PluginClass: new (app: App, manifest: PluginManifest) => Plugin, manifest: PluginManifest): Promise<Plugin | null> {
		try {
			const plugin = new PluginClass(this, { ...manifest, dir: `${this.vault.configDir}/plugins/${manifest.id}` });
			this.plugins.manifests[manifest.id] = manifest;
			plugin.load();
			await (plugin as any).loading;
			this.plugins.plugins[manifest.id] = plugin;
			this.plugins.enabledPlugins.add(manifest.id);
			return plugin;
		} catch (e) {
			console.error(`Add-on ${manifest.name} failed to start`, e);
			new Notice(`${manifest.name} couldn't start: ${e instanceof Error ? e.message : String(e)}`, 10000);
			return null;
		}
	}
}
