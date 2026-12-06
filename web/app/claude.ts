// The Claude Code panel: Claude Code running in the vault folder, shown in the page, with buttons for the
// everyday jobs. Every request is shown in full before it runs, and Claude's permission questions appear in
// the panel for the student to answer.
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import type { App } from "../obsidian-shim/app.ts";
import { setIcon } from "../obsidian-shim/icons.ts";
import { Modal, Notice } from "../obsidian-shim/ui.ts";

// needs: what the student still has to add before the request makes sense.
export const JOBS: { name: string; icon: string; prompt: string; needs?: string }[] = [
	{ name: "Set me up", icon: "sparkles", prompt: "/setup" },
	{ name: "Sync my classes", icon: "refresh-cw", prompt: "Sync my classes" },
	{ name: "Update my grades", icon: "percent", prompt: "Update my grades" },
	{ name: "Run my To Do", icon: "list-checks", prompt: "/todo" },
	{ name: "Set up my add-ons", icon: "puzzle", prompt: "Set up my add-ons" },
	{ name: "Teach me", icon: "graduation-cap", prompt: "/teach ", needs: "Add the topic after /teach." },
	{ name: "Walk me through", icon: "footprints", prompt: "/guide ", needs: "Add the problem after /guide, or say where it is." },
];

const post = async (url: string, data: unknown = {}): Promise<any> => {
	const res = await fetch(url, { method: "POST", body: JSON.stringify(data) });
	const out = await res.json().catch(() => ({}));
	if (!res.ok) throw new Error(out.error ?? res.statusText);
	return out;
};

class RunModal extends Modal {
	private prompt: string;
	private needs: string | undefined;
	private go: (prompt: string) => void;
	constructor(app: App, title: string, prompt: string, needs: string | undefined, go: (prompt: string) => void) {
		super(app);
		this.titleEl.setText(title);
		this.prompt = prompt;
		this.needs = needs;
		this.go = go;
	}
	onOpen(): void {
		this.modalEl.addClass("mod-claude-run");
		this.contentEl.createEl("p", { text: "This is exactly what Claude Code will be asked. Change it if you like. Claude asks before it does anything that needs your OK, and you answer in the panel." });
		const box = this.contentEl.createEl("textarea", { cls: "claude-prompt", attr: { rows: String(Math.min(16, Math.max(3, this.prompt.split("\n").length + 1))), spellcheck: "false" } });
		box.value = this.prompt;
		if (this.needs) this.contentEl.createEl("p", { cls: "setting-item-description", text: this.needs });
		const row = this.contentEl.createDiv({ cls: "modal-button-container" });
		row.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		const run = row.createEl("button", { text: "Run in Claude Code", cls: "mod-cta" });
		const ready = () => { run.disabled = !box.value.trim() || (!!this.needs && box.value.trim() === this.prompt.trim()); };
		box.addEventListener("input", ready);
		ready();
		run.addEventListener("click", () => { this.close(); this.go(box.value.trim()); });
		box.focus();
		box.setSelectionRange(box.value.length, box.value.length);
	}
}

export class ClaudePanel {
	el = createDiv({ cls: "claude-panel" });
	onShow: () => void = () => {};
	private app: App;
	private term: Terminal | null = null;
	private fit = new FitAddon();
	private screen: HTMLElement;
	private state: HTMLElement;
	private stopButton: HTMLElement;
	private running = false;

	constructor(app: App) {
		this.app = app;
		const jobs = this.el.createDiv({ cls: "claude-jobs" });
		for (const j of JOBS) {
			const b = jobs.createEl("button", { cls: "claude-job", attr: { "aria-label": j.name } });
			setIcon(b.createSpan(), j.icon);
			b.createSpan({ text: j.name });
			b.addEventListener("click", () => this.ask(j.prompt, j.name, j.needs));
		}
		const bar = this.el.createDiv({ cls: "claude-bar" });
		this.state = bar.createDiv({ cls: "claude-state" });
		const open = bar.createEl("button", { text: "Open Claude Code" });
		open.addEventListener("click", () => this.open());
		this.stopButton = bar.createEl("button", { text: "Stop" });
		this.stopButton.addEventListener("click", () => void post("/api/term/stop"));
		this.screen = this.el.createDiv({ cls: "claude-screen" });
		new ResizeObserver(() => this.resize()).observe(this.screen);
		const set = (running: boolean, note?: string) => { this.running = running; open.toggle(!running); this.stopButton.toggle(running); this.state.setText(note ?? (running ? "Claude Code is open in this vault" : "Claude Code isn't open")); };
		set(false);
		void fetch("/api/term").then((r) => r.json()).then((s: { running: boolean; installed: boolean }) => {
			if (!s.installed) set(false, "Claude Code isn't installed on this computer yet");
			else set(s.running);
		});
		const stream = new EventSource("/api/term/stream");
		stream.addEventListener("replay", (e) => { const text = JSON.parse((e as MessageEvent).data) as string; if (text) { this.screenReady().reset(); this.term!.write(text); } });
		stream.addEventListener("data", (e) => { set(true); this.screenReady().write(JSON.parse((e as MessageEvent).data) as string); });
		stream.addEventListener("exit", () => set(false, "Claude Code closed. Its last screen stays below."));
	}

	// Shows the request first; nothing runs until the student presses Run.
	ask(prompt: string, title = "Ask Claude Code", needs?: string): void {
		new RunModal(this.app, title, prompt, needs, (p) => void this.run(p)).open();
	}

	// Opens Claude Code in the panel with nothing asked yet.
	open(): void { void this.run(""); }

	private async run(prompt: string): Promise<void> {
		this.onShow();
		const t = this.screenReady();
		this.fit.fit();
		try { await post("/api/term/start", { prompt, cols: t.cols, rows: t.rows }); t.focus(); }
		catch (e) { new Notice((e as Error).message, 10000); }
	}

	private screenReady(): Terminal {
		if (this.term) return this.term;
		const css = getComputedStyle(document.body), dark = document.body.classList.contains("theme-dark");
		const t = this.term = new Terminal({
			fontFamily: css.getPropertyValue("--font-monospace") || "monospace", fontSize: 12.5, cursorBlink: true, scrollback: 5000,
			theme: dark ? { background: "#161616", foreground: "#dadada" } : { background: "#fbfbfb", foreground: "#222222", cursor: "#222222", selectionBackground: "#c9d4f5", black: "#222222", white: "#5c5c5c", brightWhite: "#222222", yellow: "#9a6700", brightYellow: "#9a6700", green: "#1a7f37", brightGreen: "#1a7f37", cyan: "#0b6e8a", brightCyan: "#0b6e8a", blue: "#0550ae", brightBlue: "#0550ae", magenta: "#8250df", brightMagenta: "#8250df", red: "#cf222e", brightRed: "#cf222e", brightBlack: "#6e7781" },
		});
		t.loadAddon(this.fit);
		t.open(this.screen);
		t.onData((data) => { if (this.running) void post("/api/term/input", { data }); });
		t.onResize(({ cols, rows }) => void post("/api/term/resize", { cols, rows }));
		this.resize();
		return t;
	}
	resize(): void { if (this.term && this.screen.clientWidth > 40 && this.screen.clientHeight > 40) this.fit.fit(); }
}

// The Bright add-ons hand a request to Claude Code by copying it and saying so in a notice (outside the desktop
// app they can't open a terminal). Here that request is offered to the panel instead.
export function catchAddonRequests(panel: ClaudePanel): void {
	let copied = "";
	const clip = navigator.clipboard;
	if (clip?.writeText) {
		const write = clip.writeText.bind(clip);
		clip.writeText = (text: string) => { copied = text; return write(text).catch(() => undefined); };
	}
	new MutationObserver((changes) => {
		for (const c of changes) for (const n of c.addedNodes) {
			if (!(n instanceof HTMLElement) || !n.matches(".notice") || !/Paste it into Claude Code/.test(n.textContent ?? "") || !copied) continue;
			n.remove();
			panel.ask(copied);
		}
	}).observe(document.body, { childList: true, subtree: true });
}
