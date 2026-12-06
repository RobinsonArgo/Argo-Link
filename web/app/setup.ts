// The Setup screen: what a new student still has to do, one step at a time. Each step checks itself from the
// files in the vault, so it turns green as soon as the work is done, whoever did it. Nothing here signs in,
// submits or buys anything: the buttons hand a request to Claude Code (shown in full first) or install the add-ons.
import type { App } from "../obsidian-shim/app.ts";
import { setIcon } from "../obsidian-shim/icons.ts";
import { Notice } from "../obsidian-shim/ui.ts";
import { ItemView, type WorkspaceLeaf } from "../obsidian-shim/workspace.ts";
import type { ClaudePanel } from "./claude.ts";
import { ADDON_FILES, ADDONS, pinnedNotes, setupSteps, type SetupFacts, type SetupStep } from "./logic.ts";

export const SETUP_VIEW = "argo-setup";

export const mainNotes = (app: App) => pinnedNotes(app.vault.getRoot().children.map((c) => c.path));

export async function setupFacts(app: App): Promise<SetupFacts> {
	const a = app.vault.adapter, dir = app.vault.configDir;
	const json = async (path: string): Promise<any> => { try { return JSON.parse(await a.read(path)); } catch { return null; } };
	const about = mainNotes(app).about;
	const [claude, enabled, starter, canvas, files, applied] = await Promise.all([
		fetch("/api/term").then((r) => r.json()).then((s: { installed: boolean }) => s.installed, () => false),
		json(`${dir}/community-plugins.json`),
		json("raw/Profile/Add-ons.json"),
		a.exists("raw/Canvas/canvas.json"),
		Promise.all(ADDONS.map(async (x) => (await a.list(`${dir}/plugins/${x.id}`).catch(() => ({ files: [] as string[] }))).files.map((f) => f.split("/").pop()!).filter((f) => ADDON_FILES.includes(f)))),
		// Bright Anatomy keeps its settings one level down in its data file.
		Promise.all(ADDONS.map(async (x) => { const d = await json(`${dir}/plugins/${x.id}/data.json`); return !!(d?.starterMade ?? d?.settings?.starterMade); })),
	]);
	return {
		claude, canvas,
		starter: starter && typeof starter === "object" ? starter : null,
		about: about ? await a.read(about).catch(() => null) : null,
		enabled: Array.isArray(enabled) ? enabled : [],
		files: Object.fromEntries(ADDONS.map((x, i) => [x.id, files[i]])),
		applied: Object.fromEntries(ADDONS.map((x, i) => [x.id, applied[i]])),
	};
}

export class SetupView extends ItemView {
	icon = "clipboard-check";
	private claude: ClaudePanel;
	private timer = 0;
	private busy = false;
	constructor(leaf: WorkspaceLeaf, claude: ClaudePanel) { super(leaf); this.claude = claude; }
	getViewType(): string { return SETUP_VIEW; }
	getDisplayText(): string { return "Setup"; }

	onOpen(): void {
		this.contentEl.addClass("argo-setup");
		// Check again a moment after anything changes, but only while this tab is the one showing.
		const soon = () => { window.clearTimeout(this.timer); this.timer = window.setTimeout(() => { if (this.containerEl.isShown()) void this.draw(); }, 600); };
		for (const ev of ["create", "modify", "delete", "rename", "config-change"]) this.registerEvent(this.app.vault.on(ev, soon));
		this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf: unknown) => { if (leaf === this.leaf) soon(); }));
		void this.draw();
	}

	private async install(): Promise<void> {
		this.busy = true;
		void this.draw();
		try {
			const res = await fetch("/api/addons/install", { method: "POST" });
			const out = (await res.json()) as { installed?: string[]; failed?: { id: string; error: string }[]; error?: string };
			if (!res.ok) throw new Error(out.error ?? res.statusText);
			for (const f of out.failed ?? []) new Notice(`${ADDONS.find((x) => x.id === f.id)?.name ?? f.id} didn't download: ${f.error}`, 10000);
			// Add-ons start with the page, so load it again to bring the new ones in.
			if (out.installed?.length) { new Notice("Add-ons installed. Loading them…"); window.setTimeout(() => location.reload(), 900); return; }
			const on = (JSON.parse(await this.app.vault.adapter.read(`${this.app.vault.configDir}/community-plugins.json`).catch(() => "[]")) as string[]);
			if (ADDONS.some((x) => on.includes(x.id) && !this.app.plugins.plugins[x.id])) window.setTimeout(() => location.reload(), 900);
		} catch (e) {
			new Notice(`Couldn't install the add-ons: ${(e as Error).message}`, 10000);
		}
		this.busy = false;
		void this.draw();
	}

	private action(step: SetupStep): { text: string; run: () => void } | null {
		const ask = (prompt: string, title: string) => () => this.claude.ask(prompt, title);
		switch (step.id) {
			case "claude": return step.done ? { text: "Open Claude Code", run: () => { this.claude.onShow(); this.claude.open(); } } : null;
			case "profile": return { text: step.done ? "Run setup again" : "Set me up", run: ask("/setup", "Set me up") };
			case "addons": return step.done ? null : { text: this.busy ? "Installing…" : "Install the add-ons", run: () => void this.install() };
			case "starter": return { text: step.done ? "Set them up again" : "Set up my add-ons", run: ask("Set up my add-ons", "Set up my add-ons") };
			case "classes": return { text: step.done ? "Sync again" : "Sync my classes", run: ask("Sync my classes", "Sync my classes") };
		}
	}

	async draw(): Promise<void> {
		const steps = setupSteps(await setupFacts(this.app));
		const el = createDiv({ cls: "setup-page" });
		const left = steps.filter((s) => !s.done).length;
		el.createEl("h1", { text: left ? "Let's get you set up" : "You're all set up" });
		el.createEl("p", { cls: "setup-lead", text: left
			? "Work down the list. Each step turns green by itself when it's done. Claude Code does the work in the panel on the right; it shows you exactly what it's asked first, and it asks before anything that needs your OK."
			: "Everything on the list is done. You can run any step again from here." });
		const next = steps.find((s) => !s.done);
		for (const [i, step] of steps.entries()) {
			const row = el.createDiv({ cls: `setup-step${step.done ? " is-done" : ""}${step === next ? " is-next" : ""}` });
			setIcon(row.createDiv({ cls: "setup-mark" }), step.done ? "circle-check" : "circle");
			const text = row.createDiv({ cls: "setup-text" });
			text.createDiv({ cls: "setup-title", text: `${i + 1}. ${step.title}` });
			text.createDiv({ cls: "setup-detail", text: step.detail });
			if (step.id === "claude" && !step.done) {
				const how = text.createDiv({ cls: "setup-detail" });
				how.appendText("Install it: on a Mac, open Terminal and run ");
				how.createEl("code", { text: "curl -fsSL https://claude.ai/install.sh | bash" });
				how.appendText(". On Windows, open PowerShell and run ");
				how.createEl("code", { text: "irm https://claude.ai/install.ps1 | iex" });
				how.appendText(". Then start Argo-Link Web again.");
			}
			const act = this.action(step);
			if (act) {
				const b = row.createEl("button", { text: act.text, cls: step === next ? "mod-cta" : "" });
				b.disabled = this.busy && step.id === "addons";
				b.addEventListener("click", act.run);
			}
		}
		this.contentEl.replaceChildren(el);
	}
}
