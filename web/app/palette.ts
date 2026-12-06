// The two pop-up finders: the quick switcher (Cmd/Ctrl+O, open any note by typing part of its name) and the
// command palette (Cmd/Ctrl+P, every command including the add-ons').
import type { App, Command } from "../obsidian-shim/app.ts";
import { Modal } from "../obsidian-shim/ui.ts";
import type { TFile } from "../obsidian-shim/vault.ts";

// How well `query` matches `text`: every typed character must appear in order. Runs of characters and matches at
// the start of a word score higher. null means no match.
export function fuzzy(query: string, text: string): number | null {
	const q = query.toLowerCase(), t = text.toLowerCase();
	if (!q) return 0;
	const whole = t.indexOf(q);
	if (whole >= 0) return 1000 - whole - (t.length - q.length) * 0.1 + (whole === 0 || /[\s/_-]/.test(t[whole - 1]) ? 200 : 0);
	let score = 0, at = -1, run = 0;
	for (const ch of q) {
		if (ch === " ") continue;
		const next = t.indexOf(ch, at + 1);
		if (next < 0) return null;
		run = next === at + 1 ? run + 1 : 0;
		score += 1 + run * 3 + (next === 0 || /[\s/_-]/.test(t[next - 1]) ? 6 : 0) - (next - at - 1) * 0.2;
		at = next;
	}
	return score;
}

interface Item<T> { value: T; title: string; note?: string; aside?: string }

abstract class Suggest<T> extends Modal {
	protected input!: HTMLInputElement;
	private list!: HTMLElement;
	private items: Item<T>[] = [];
	private at = 0;
	protected placeholder = "";
	abstract find(query: string): Item<T>[];
	abstract choose(value: T, e: MouseEvent | KeyboardEvent): void;
	onOpen(): void {
		this.modalEl.addClass("prompt");
		this.titleEl.remove();
		this.modalEl.find(".modal-close-button")?.remove();
		this.input = this.contentEl.createDiv({ cls: "prompt-input-container" }).createEl("input", { cls: "prompt-input", type: "text", placeholder: this.placeholder, attr: { spellcheck: "false" } });
		this.list = this.contentEl.createDiv({ cls: "prompt-results" });
		this.input.addEventListener("input", () => this.update());
		this.input.addEventListener("keydown", (e) => {
			if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); this.move(e.key === "ArrowDown" ? 1 : -1); }
			else if (e.key === "Enter") { e.preventDefault(); this.pick(this.at, e); }
		});
		this.update();
		this.input.focus();
	}
	private move(by: number): void {
		if (!this.items.length) return;
		this.at = (this.at + by + this.items.length) % this.items.length;
		this.list.findAll(".suggestion-item").forEach((el, i) => { el.toggleClass("is-selected", i === this.at); if (i === this.at) el.scrollIntoView({ block: "nearest" }); });
	}
	private pick(i: number, e: MouseEvent | KeyboardEvent): void {
		const item = this.items[i];
		if (!item) return;
		this.close();
		this.choose(item.value, e);
	}
	private update(): void {
		this.items = this.find(this.input.value.trim()).slice(0, 60);
		this.at = 0;
		this.list.empty();
		if (!this.items.length) this.list.createDiv({ cls: "suggestion-empty", text: "Nothing matches." });
		this.items.forEach((item, i) => {
			const el = this.list.createDiv({ cls: "suggestion-item" + (i === 0 ? " is-selected" : "") });
			const main = el.createDiv({ cls: "suggestion-content" });
			main.createDiv({ cls: "suggestion-title", text: item.title });
			if (item.note) main.createDiv({ cls: "suggestion-note", text: item.note });
			if (item.aside) el.createDiv({ cls: "suggestion-aux" }).createEl("kbd", { cls: "suggestion-hotkey", text: item.aside });
			el.addEventListener("mousemove", () => { if (this.at !== i) { this.at = i; this.move(0); } });
			el.addEventListener("click", (e) => this.pick(i, e));
		});
	}
}

export class QuickSwitcher extends Suggest<TFile | string> {
	protected placeholder = "Find or create a note…";
	find(query: string): Item<TFile | string>[] {
		const files = this.app.vault.getFiles();
		if (!query) {
			// With nothing typed, show the notes changed most recently.
			return files.filter((f) => f.extension === "md").sort((a, b) => b.stat.mtime - a.stat.mtime).map((f) => this.item(f));
		}
		const scored: { f: TFile; s: number }[] = [];
		for (const f of files) {
			const s = Math.max(fuzzy(query, f.extension === "md" ? f.basename : f.name) ?? -Infinity, (fuzzy(query, f.path) ?? -Infinity) - 300);
			if (s > -Infinity) scored.push({ f, s: s + (f.extension === "md" ? 5 : 0) });
		}
		const out: Item<TFile | string>[] = scored.sort((a, b) => b.s - a.s).slice(0, 60).map((x) => this.item(x.f));
		if (!files.some((f) => f.basename.toLowerCase() === query.toLowerCase())) out.push({ value: query, title: query, note: "Create a new note with this name", aside: "new" });
		return out;
	}
	private item(f: TFile): Item<TFile> { return { value: f, title: f.extension === "md" ? f.basename : f.name, note: f.parent && !f.parent.isRoot() ? f.parent.path : "" }; }
	choose(value: TFile | string, e: MouseEvent | KeyboardEvent): void {
		const tab = e.metaKey || e.ctrlKey;
		if (typeof value === "string") void this.app.workspace.openLinkText(value, "", tab, { eState: { focus: true } });
		else void this.app.workspace.getLeaf(tab).openFile(value);
	}
}

export class CommandPalette extends Suggest<Command> {
	protected placeholder = "Type a command…";
	find(query: string): Item<Command>[] {
		return this.app.commands.available()
			.map((c) => ({ c, s: fuzzy(query, c.name) }))
			.filter((x) => x.s !== null)
			.sort((a, b) => b.s! - a.s! || a.c.name.localeCompare(b.c.name))
			.map((x) => ({ value: x.c, title: x.c.name, aside: x.c.hotkeyText }));
	}
	choose(value: Command): void { this.app.commands.executeCommandById(value.id); }
}
