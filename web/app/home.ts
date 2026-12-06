// The home screen: today at a glance, one card per part of the setup. Each card opens its tab.
import type { App } from "../obsidian-shim/app.ts";
import { setIcon } from "../obsidian-shim/icons.ts";
import { MarkdownRenderer } from "../obsidian-shim/render.ts";
import { TFile } from "../obsidian-shim/vault.ts";
import { ItemView } from "../obsidian-shim/workspace.ts";

export const HOME_VIEW = "argo-home";
const DAY = 864e5;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

// The lines under the first heading that starts with `name` ("## Today · Sat Dec 5"), up to the next heading of that level.
export function sectionLines(text: string, name: string): { line: number; text: string }[] {
	const lines = text.split("\n"), out: { line: number; text: string }[] = [];
	const start = lines.findIndex((l) => new RegExp(`^##\\s+${name}\\b`, "i").test(l));
	if (start < 0) return out;
	for (let i = start + 1; i < lines.length && !/^##?\s/.test(lines[i]); i++) out.push({ line: i, text: lines[i] });
	return out;
}

export class HomeView extends ItemView {
	icon = "house";
	private timer = 0;
	getViewType(): string { return HOME_VIEW; }
	getDisplayText(): string { return "Home"; }

	onOpen(): void {
		this.contentEl.addClass("argo-home");
		const soon = () => { window.clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.draw(), 300); };
		this.registerEvent(this.app.vault.on("modify", soon));
		this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf: unknown) => { if (leaf === this.leaf) soon(); }));
		void this.draw();
	}

	private card(grid: HTMLElement, icon: string, title: string, open: (() => unknown) | null, wide = false): HTMLElement {
		const card = grid.createDiv({ cls: `home-card${wide ? " is-wide" : ""}` });
		const head = card.createDiv({ cls: "home-card-title" });
		setIcon(head.createSpan(), icon);
		head.createSpan({ text: title });
		if (open) {
			const go = head.createEl("button", { cls: "clickable-icon", attr: { "aria-label": `Open ${title}` } });
			setIcon(go, "arrow-up-right");
			go.addEventListener("click", () => void open());
		}
		return card.createDiv({ cls: "home-card-body" });
	}
	private note(path: string): TFile | null { const f = this.app.vault.getAbstractFileByPath(path); return f instanceof TFile ? f : null; }
	private openNote(path: string) { return () => { const f = this.note(path); if (f) void this.app.workspace.getLeaf(false).openFile(f); }; }
	// An add-on's own "Open" command.
	private command(id: string) { return () => { const c = Object.keys(this.app.commands.commands).find((k) => k.startsWith(`${id}:open`)); if (c) void this.app.commands.executeCommandById(c); }; }

	async draw(): Promise<void> {
		const app = this.app, plugins = app.plugins.plugins as Record<string, any>, now = Date.now();
		const el = createDiv();
		el.createEl("h1", { cls: "home-date", text: new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }) });
		const grid = el.createDiv({ cls: "home-grid" });
		const empty = (into: HTMLElement, text: string) => into.createDiv({ cls: "home-empty", text });

		// Today's To Do: the boxes work, and tick the line in To Do.md itself.
		const todo = this.note("To Do.md");
		const tasks = this.card(grid, "list-checks", "To Do today", todo ? this.openNote("To Do.md") : null, true);
		if (!todo) empty(tasks, "No To Do.md in this vault yet.");
		else {
			const open = sectionLines(await app.vault.cachedRead(todo), "Today").filter((l) => /^\s*[-*+] \[ \]/.test(l.text));
			if (!open.length) empty(tasks, "Nothing left under Today.");
			for (const t of open.slice(0, 8)) {
				const row = tasks.createDiv({ cls: "home-task" });
				const box = row.createEl("input", { type: "checkbox", cls: "task-list-item-checkbox" });
				const text = row.createDiv({ cls: "markdown-rendered" });
				await MarkdownRenderer.render(app, t.text.replace(/^\s*[-*+] \[ \]\s*/, ""), text, todo.path, this);
				box.addEventListener("change", () => void app.vault.process(todo, (now) => {
					const lines = now.split("\n");
					// Only if the line is still the one that was shown: To Do.md may have changed since.
					if (lines[t.line] === t.text) lines[t.line] = t.text.replace("[ ]", "[x]");
					return lines.join("\n");
				}));
			}
			if (open.length > 8) empty(tasks, `and ${open.length - 8} more in To Do`);
		}

		// Next deadlines: the first table in Remaining Exams and Essays.
		const exams = this.note("Remaining Exams and Essays.md");
		const next = this.card(grid, "calendar-clock", "Next deadlines", exams ? this.openNote("Remaining Exams and Essays.md") : null, true);
		if (!exams) empty(next, "No Remaining Exams and Essays.md in this vault yet.");
		else {
			const rows = (await app.vault.cachedRead(exams)).split("\n");
			const at = rows.findIndex((l, i) => l.startsWith("|") && /^\|[\s:|-]+\|\s*$/.test(rows[i + 1] ?? ""));
			const body = at < 0 ? [] : rows.slice(at + 2, rows.findIndex((l, i) => i > at + 1 && !l.startsWith("|")) >>> 0);
			if (!body.length) empty(next, "No exams or essays listed.");
			else await MarkdownRenderer.render(app, [rows[at], rows[at + 1], ...body.slice(0, 6)].join("\n"), next.createDiv({ cls: "markdown-rendered" }), exams.path, this);
		}

		// Classes: what's due in the next week, and each class's grade.
		const classes = plugins["bright-classes"];
		if (classes) {
			const due = this.card(grid, "graduation-cap", "Due this week", this.command("bright-classes"));
			const data = classes.data as { courses: any[]; assignments: any[] } | null;
			if (!data) empty(due, "Not synced yet. Use Sync my classes in the Claude panel.");
			else {
				const code = (id: number) => data.courses.find((c) => c.id === id)?.code ?? "";
				const done = (a: any) => classes.settings?.ticked?.[a.id] || ["submitted", "late", "graded", "excused"].includes(a.status);
				const soon = data.assignments.filter((a) => a.due && !done(a) && +new Date(a.due) < now + 7 * DAY).sort((a, b) => +new Date(a.due) - +new Date(b.due));
				if (!soon.length) empty(due, "Nothing due in the next 7 days.");
				for (const a of soon.slice(0, 8)) {
					const row = due.createDiv({ cls: "home-row" });
					row.createSpan({ cls: `home-when${+new Date(a.due) < now ? " is-late" : ""}`, text: +new Date(a.due) < now ? "Past due" : day(a.due) });
					row.createSpan({ cls: "home-what", text: a.name });
					row.createSpan({ cls: "home-tag", text: code(a.course) });
				}
				if (soon.length > 8) empty(due, `and ${soon.length - 8} more`);
				const grades = this.card(grid, "percent", "Grades", this.command("bright-classes"));
				for (const c of data.courses) {
					const row = grades.createDiv({ cls: "home-row" });
					row.createSpan({ cls: "home-what", text: c.code });
					row.createSpan({ cls: "home-tag", text: c.score === null || c.score === undefined ? "no percentage" : `${c.score}%${c.grade ? ` · ${c.grade}` : ""}` });
				}
			}
		}

		// Career: the apply list.
		const career = plugins["bright-career"];
		if (career) {
			const list = this.card(grid, "briefcase", "Apply list", this.command("bright-career"));
			const openings = (career.store?.openings ?? []) as any[];
			const queued = openings.filter((m) => m.status === "queued" || m.status === "applying");
			if (!queued.length) empty(list, `Nothing on your apply list. ${openings.filter((m) => m.status === "new").length} new openings to look through.`);
			for (const m of queued.slice(0, 6)) {
				const row = list.createDiv({ cls: "home-row" });
				row.createSpan({ cls: "home-what", text: m.title });
				row.createSpan({ cls: "home-tag", text: m.company });
			}
			if (queued.length > 6) empty(list, `and ${queued.length - 6} more`);
		}

		// Markets: the watch list.
		const markets = plugins["bright-markets"];
		if (markets) {
			const watch = this.card(grid, "chart-line", "Watch list", this.command("bright-markets"));
			const chips = watch.createDiv({ cls: "home-chips" });
			for (const s of ((markets.settings?.watch ?? []) as string[]).slice(0, 18)) chips.createSpan({ cls: "home-chip", text: s });
		}

		// Anatomy: a small picture of the vault, one dot per note, grouped and colored by top folder.
		if (plugins["bright-anatomy"]) {
			const brain = this.card(grid, "brain", "Your notes", this.command("bright-anatomy"));
			const files = app.vault.getMarkdownFiles();
			const groups = new Map<string, number>();
			for (const f of files) { const top = f.path.includes("/") ? f.path.split("/").slice(0, 2).join("/") : "Main folder"; groups.set(top, (groups.get(top) ?? 0) + 1); }
			const canvas = brain.createEl("canvas", { cls: "home-brain", attr: { width: "560", height: "240" } });
			const g = canvas.getContext("2d")!;
			const all = [...groups].sort((a, b) => b[1] - a[1]).slice(0, 14);
			all.forEach(([, n], i) => {
				const cx = 280 + Math.cos(i * 2.4) * (40 + i * 13), cy = 120 + Math.sin(i * 2.4) * (22 + i * 6.5);
				g.fillStyle = `hsla(${(i * 47 + 250) % 360}, 75%, 62%, 0.75)`;
				for (let k = 0; k < n; k++) { const r = Math.sqrt(k) * 2.6, t = k * 2.39996; g.beginPath(); g.arc(cx + Math.cos(t) * r, cy + Math.sin(t) * r * 0.8, 1.5, 0, 7); g.fill(); }
			});
			let links = 0;
			for (const to of Object.values(app.metadataCache.resolvedLinks)) links += Object.keys(to).length;
			empty(brain, `${files.length.toLocaleString()} notes · ${links.toLocaleString()} links between them`);
		}
		this.contentEl.replaceChildren(el);
	}
}
