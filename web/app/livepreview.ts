// Live preview for the editor: Markdown marks hide when the cursor is somewhere else, and tables, callouts,
// math, diagrams, embeds and the properties box are drawn in place. Move the cursor into one to edit its text.
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { Facet, StateEffect, StateField, type EditorState, type Range } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import katex from "katex";
import type { App } from "../obsidian-shim/app.ts";
import { linkDisplay, parseLinktext, parseYaml } from "../obsidian-shim/metadata.ts";
import { MarkdownRenderer } from "../obsidian-shim/render.ts";

export interface NoteContext { app: App; path: () => string; rename: (name: string) => void }
export const noteContext = Facet.define<NoteContext, NoteContext>({ combine: (v) => v[0] });
export const setFocused = StateEffect.define<boolean>();
const focused = StateField.define<boolean>({
	create: () => false,
	update: (v, tr) => tr.effects.reduce((x, e) => (e.is(setFocused) ? e.value : x), v),
});

const TASK = /^((?:\s*>)*\s*(?:[-*+]|\d+[.)])\s+\[)(.)(\])/; // also a task inside a quote or callout ("> - [ ] ...")
// Flips the checkbox on a line of the note (1 = first line).
export function toggleTask(view: EditorView, lineNo: number): void {
	if (lineNo < 1 || lineNo > view.state.doc.lines) return;
	const line = view.state.doc.line(lineNo);
	const m = TASK.exec(line.text);
	if (m) view.dispatch({ changes: { from: line.from + m[1].length, to: line.from + m[1].length + 1, insert: m[2] === " " ? "x" : " " } });
}

abstract class Inert extends WidgetType {
	ignoreEvent(): boolean { return true; }
}
class Bullet extends Inert {
	eq(): boolean { return true; }
	toDOM(): HTMLElement { return createSpan({ cls: "cm-list-bullet", text: "•" }); }
	ignoreEvent(): boolean { return false; }
}
class Rule extends Inert {
	eq(): boolean { return true; }
	toDOM(): HTMLElement { return createEl("hr"); }
	ignoreEvent(): boolean { return false; }
}
class Checkbox extends Inert {
	checked: boolean;
	constructor(checked: boolean) { super(); this.checked = checked; }
	eq(o: Checkbox): boolean { return o.checked === this.checked; }
	toDOM(view: EditorView): HTMLElement {
		const box = createEl("input", { cls: "task-list-item-checkbox", type: "checkbox" });
		box.checked = this.checked;
		box.addEventListener("mousedown", (e) => {
			e.preventDefault();
			toggleTask(view, view.state.doc.lineAt(view.posAtDOM(box)).number);
		});
		return box;
	}
}
class MathWidget extends Inert {
	tex: string;
	display: boolean;
	constructor(tex: string, display: boolean) { super(); this.tex = tex; this.display = display; }
	eq(o: MathWidget): boolean { return o.tex === this.tex && o.display === this.display; }
	toDOM(view: EditorView): HTMLElement {
		const el = this.display ? createDiv({ cls: "math math-block cm-embed-block" }) : createSpan({ cls: "math math-inline" });
		el.innerHTML = katex.renderToString(this.tex, { displayMode: this.display, throwOnError: false, output: "html", strict: "ignore" });
		el.addEventListener("mousedown", (e) => { e.preventDefault(); view.dispatch({ selection: { anchor: view.posAtDOM(el) + (this.display ? 0 : 1) } }); view.focus(); });
		return el;
	}
}
// A piece of the note drawn exactly as reading mode draws it (a table, a callout, a diagram, an embed).
class Rendered extends Inert {
	source: string;
	path: string;
	app: App;
	block: boolean;
	constructor(source: string, path: string, app: App, block: boolean) { super(); this.source = source; this.path = path; this.app = app; this.block = block; }
	eq(o: Rendered): boolean { return o.source === this.source && o.path === this.path; }
	toDOM(view: EditorView): HTMLElement {
		const el = this.block ? createDiv({ cls: "cm-embed-block markdown-rendered" }) : createSpan({ cls: "cm-embed-inline markdown-rendered" });
		void MarkdownRenderer.render(this.app, this.source, el, this.path, null).then(() => view.requestMeasure());
		el.addEventListener("load", () => view.requestMeasure(), true);
		el.addEventListener("argo-rendered", () => view.requestMeasure());
		el.addEventListener("mousedown", (e) => {
			const t = e.target as HTMLElement;
			if (t.closest("a, input, button, summary, audio, video, iframe, .callout-title")) return;
			e.preventDefault();
			view.dispatch({ selection: { anchor: view.posAtDOM(el) } });
			view.focus();
		});
		el.addEventListener("change", (e) => {
			const box = e.target as HTMLInputElement;
			if (!box.matches("input.task-list-item-checkbox")) return;
			toggleTask(view, view.state.doc.lineAt(view.posAtDOM(el)).number + Number(box.dataset.line ?? 0));
		});
		return el;
	}
}
class Properties extends Inert {
	yaml: string;
	constructor(yaml: string) { super(); this.yaml = yaml; }
	eq(o: Properties): boolean { return o.yaml === this.yaml; }
	toDOM(view: EditorView): HTMLElement {
		const el = createDiv({ cls: "cm-embed-block" });
		let data: unknown = null;
		try { data = parseYaml(this.yaml); } catch { /* shown as text below */ }
		if (data && typeof data === "object" && !Array.isArray(data)) MarkdownRenderer.renderProperties(data as Record<string, unknown>, el);
		else el.createEl("pre", { cls: "metadata-container", text: this.yaml });
		el.addEventListener("mousedown", (e) => {
			if ((e.target as HTMLElement).closest("a")) return;
			e.preventDefault();
			view.dispatch({ selection: { anchor: Math.min(4, view.state.doc.length) } });
			view.focus();
		});
		return el;
	}
}
// The note's name above its text. Edit it to rename the note.
class Title extends Inert {
	name: string;
	constructor(name: string) { super(); this.name = name; }
	eq(o: Title): boolean { return o.name === this.name; }
	toDOM(view: EditorView): HTMLElement {
		const el = createDiv({ cls: "inline-title", text: this.name, attr: { contenteditable: "true", spellcheck: "false" } });
		el.addEventListener("keydown", (e) => {
			if (e.key === "Enter") { e.preventDefault(); el.blur(); view.focus(); }
			if (e.key === "Escape") { el.setText(this.name); el.blur(); }
		});
		el.addEventListener("blur", () => {
			const next = (el.textContent ?? "").trim();
			if (next && next !== this.name) view.state.facet(noteContext).rename(next);
			else el.setText(this.name);
		});
		return el;
	}
}

const hide = Decoration.replace({});
const lineClass = (cls: string, attributes?: Record<string, string>) => Decoration.line({ class: cls, attributes });
const mark = (cls: string, attributes?: Record<string, string>) => Decoration.mark({ class: cls, attributes });
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function build(state: EditorState): DecorationSet {
	const ctx = state.facet(noteContext), doc = state.doc, out: Range<Decoration>[] = [];
	const hasFocus = state.field(focused);
	// "Touching" means the cursor or selection is in or right next to a range, so its raw text should show.
	const touches = (from: number, to: number) => hasFocus && state.selection.ranges.some((r) => r.from <= to && r.to >= from);
	const skip: [number, number][] = []; // ranges already drawn or that are code: no inline styling inside
	const skipped = (from: number, to: number) => skip.some(([a, b]) => from < b && to > a);
	const text = (from: number, to: number) => doc.sliceString(from, to);
	const block = (from: number, to: number, widget: WidgetType) => { out.push(Decoration.replace({ widget, block: true }).range(from, to)); skip.push([from, to]); };
	const lines = (a: number, b: number, cls: string) => { for (let l = a; l <= b; l++) out.push(lineClass(cls).range(doc.line(l).from)); };

	out.push(Decoration.widget({ widget: new Title(ctx.path().replace(/^.*\//, "").replace(/\.md$/i, "")), block: true, side: -1 }).range(0));

	// ---- whole blocks, found line by line ----
	const n = doc.lines;
	let i = 1;
	if (doc.line(1).text.trimEnd() === "---") {
		let j = 2;
		while (j <= n && doc.line(j).text.trimEnd() !== "---") j++;
		if (j <= n) {
			const to = doc.line(j).to;
			if (touches(0, to)) { lines(1, j, "cm-frontmatter"); skip.push([0, to]); }
			else block(0, to, new Properties(text(doc.line(1).to + 1, Math.max(doc.line(1).to + 1, doc.line(j).from - 1))));
			i = j + 1;
		}
	}
	while (i <= n) {
		const line = doc.line(i), t = line.text;
		let m: RegExpExecArray | null;
		if ((m = /^\s*(```+|~~~+)\s*([\w-]*)/.exec(t))) {
			const shut = new RegExp(`^\\s*${m[1][0]}{${m[1].length},}\\s*$`);
			let j = i + 1;
			while (j <= n && !shut.test(doc.line(j).text)) j++;
			const closed = j <= n, end = Math.min(j, n), to = doc.line(end).to;
			if (m[2] === "mermaid" && closed && !touches(line.from, to)) block(line.from, to, new Rendered(text(line.from, to), ctx.path(), ctx.app, true));
			else {
				lines(i, end, "HyperMD-codeblock");
				out.push(lineClass("HyperMD-codeblock-begin").range(line.from));
				if (closed) out.push(lineClass("HyperMD-codeblock-end").range(doc.line(end).from));
				skip.push([line.from, to]);
			}
			i = end + 1;
			continue;
		}
		if (t.startsWith("$$")) {
			let j = i;
			if (!(t.trimEnd().endsWith("$$") && t.trim().length > 4)) { j = i + 1; while (j <= n && !doc.line(j).text.trimEnd().endsWith("$$")) j++; }
			if (j <= n) {
				const to = doc.line(j).to;
				if (touches(line.from, to)) { lines(i, j, "cm-math-source"); skip.push([line.from, to]); }
				else block(line.from, to, new MathWidget(text(line.from, to).trim().replace(/^\$\$|\$\$$/g, ""), true));
				i = j + 1;
				continue;
			}
		}
		if (/^\s*\|.*\|\s*$/.test(t) && i < n && TABLE_RULE.test(doc.line(i + 1).text)) {
			let j = i + 1;
			while (j < n && /^\s*\|/.test(doc.line(j + 1).text)) j++;
			const to = doc.line(j).to;
			if (touches(line.from, to)) lines(i, j, "HyperMD-table-row");
			else block(line.from, to, new Rendered(text(line.from, to), ctx.path(), ctx.app, true));
			i = j + 1;
			continue;
		}
		if (/^>\s*\[![\w-]+\]/.test(t)) {
			let j = i;
			while (j < n && /^>/.test(doc.line(j + 1).text)) j++;
			const to = doc.line(j).to;
			if (touches(line.from, to)) lines(i, j, "HyperMD-quote HyperMD-callout");
			else block(line.from, to, new Rendered(text(line.from, to), ctx.path(), ctx.app, true));
			i = j + 1;
			continue;
		}
		i++;
	}

	// ---- Obsidian's own inline syntax, found with patterns ----
	const whole = doc.toString();
	const tree = ensureSyntaxTree(state, doc.length, 80) ?? syntaxTree(state);
	const inCode = (pos: number) => /Code|URL/.test(tree.resolveInner(pos, 1).name);
	const each = (re: RegExp, fn: (m: RegExpExecArray, from: number, to: number) => void) => {
		for (const m of whole.matchAll(re)) {
			const from = m.index, to = from + m[0].length;
			if (!skipped(from, to) && !inCode(from)) fn(m as RegExpExecArray, from, to);
		}
	};
	each(/%%[\s\S]*?%%/g, (_m, from, to) => { out.push(mark("cm-comment").range(from, to)); skip.push([from, to]); });
	// Math comes first: underscores and stars inside it are not emphasis.
	each(/\$\$(?!\s*\n)([^\n]+?)\$\$|(?<![\\$\w])\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<![\s\\])\$(?![\d$])/g, (m, from, to) => {
		if (touches(from, to)) out.push(mark("cm-math").range(from, to));
		else out.push(Decoration.replace({ widget: new MathWidget(m[1] ?? m[2], false) }).range(from, to));
		skip.push([from, to]);
	});
	each(/!\[\[([^[\]\n]+?)\]\]|!\[[^\]\n]*\]\([^)\n]+\)/g, (m, from, to) => {
		if (touches(from, to)) out.push(mark("cm-hmd-embed").range(from, to));
		else out.push(Decoration.replace({ widget: new Rendered(m[0], ctx.path(), ctx.app, false) }).range(from, to));
		skip.push([from, to]);
	});
	each(/\[\[([^[\]\n]+?)\]\]/g, (m, from, to) => {
		const bar = m[1].search(/\\?\|/);
		const target = (bar < 0 ? m[1] : m[1].slice(0, bar)).trim();
		const missing = !!parseLinktext(target).path && !ctx.app.metadataCache.getFirstLinkpathDest(target, ctx.path());
		const cls = "cm-hmd-internal-link" + (missing ? " is-unresolved" : "");
		if (touches(from, to)) out.push(mark(cls + " cm-link-source").range(from, to));
		else {
			const shown = bar < 0 ? from + 2 : from + 2 + bar + (m[1][bar] === "\\" ? 2 : 1);
			out.push(hide.range(from, shown), hide.range(to - 2, to));
			if (bar < 0 && linkDisplay(target) !== target) {
				// [[Note#Heading]] reads as "Note > Heading"
				out.push(Decoration.replace({ widget: new LinkText(linkDisplay(target), target, cls) }).range(shown, to - 2));
			} else out.push(mark(cls, { "data-href": target }).range(shown, to - 2));
		}
		skip.push([from, to]);
	});
	each(/==(?!\s)([^=\n]+?)==/g, (_m, from, to) => {
		if (!touches(from, to)) out.push(hide.range(from, from + 2), hide.range(to - 2, to));
		out.push(mark("cm-highlight").range(from + 2, to - 2));
	});
	each(/(?<=^|\s)#[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*/gmu, (m, from, to) => {
		if (doc.lineAt(from).from === from && /^#{1,6}$/.test(m[0])) return;
		out.push(mark("cm-hashtag", { "data-tag": m[0] }).range(from, to));
	});
	each(/[ \t]\^[\w-]+$/gm, (_m, from, to) => out.push(mark("cm-blockid").range(from, to)));

	// ---- standard Markdown, from the parser ----
	tree.iterate({
		enter: (node) => {
			const { from, to, name } = node;
			if (name === "Document") return;
			if (skipped(from, to) && !/List|Blockquote|Paragraph/.test(name)) return false;
			const child = (type: string) => node.node.getChildren(type);
			const h = /^ATXHeading(\d)$/.exec(name);
			if (h) {
				out.push(lineClass(`HyperMD-header HyperMD-header-${h[1]}`).range(doc.lineAt(from).from));
				const hm = child("HeaderMark")[0];
				if (hm && !touches(doc.lineAt(from).from, doc.lineAt(from).to)) out.push(hide.range(hm.from, Math.min(hm.to + 1, to)));
			} else if (name === "Emphasis" || name === "StrongEmphasis" || name === "Strikethrough" || name === "InlineCode") {
				if (name === "InlineCode") out.push(mark("cm-inline-code").range(from, to));
				if (!touches(from, to)) for (const c of [...child("EmphasisMark"), ...child("StrikethroughMark"), ...child("CodeMark")]) out.push(hide.range(c.from, c.to));
			} else if (name === "Link") {
				const marks = child("LinkMark"), url = child("URL")[0];
				if (marks.length >= 2 && url) {
					const href = text(url.from, url.to);
					const cls: { class: string; attr: Record<string, string> } = /^[a-z][a-z0-9+.-]*:/i.test(href) ? { class: "cm-url-link", attr: { "data-url": href } } : { class: "cm-hmd-internal-link", attr: { "data-href": decodeURI(href).replace(/\.md(#|$)/, "$1") } };
					if (!touches(from, to)) {
						out.push(hide.range(marks[0].from, marks[0].to), hide.range(marks[1].from, to));
						if (marks[1].from > marks[0].to) out.push(mark(cls.class, cls.attr).range(marks[0].to, marks[1].from));
					}
				}
			} else if (name === "URL" && node.node.parent?.name !== "Link") {
				out.push(mark("cm-url-link", { "data-url": text(from, to) }).range(from, to));
			} else if (name === "Blockquote") {
				for (let l = doc.lineAt(from).number; l <= doc.lineAt(to).number; l++) if (!skipped(doc.line(l).from, doc.line(l).to)) out.push(lineClass("HyperMD-quote").range(doc.line(l).from));
			} else if (name === "QuoteMark") {
				if (!touches(doc.lineAt(from).from, doc.lineAt(from).to)) out.push(hide.range(from, Math.min(to + 1, doc.lineAt(from).to)));
			} else if (name === "ListMark") {
				const li = doc.lineAt(from);
				const depth = Math.floor(text(li.from, from).replace(/\t/g, "    ").length / 2);
				out.push(lineClass("HyperMD-list-line", { style: `--list-depth:${depth}` }).range(li.from));
				if (/^[-*+]$/.test(text(from, to)) && !touches(from, to + 1)) out.push(Decoration.replace({ widget: new Bullet() }).range(from, to));
			} else if (name === "TaskMarker") {
				const done = text(from, to) !== "[ ]";
				if (done) out.push(lineClass("HyperMD-task-line is-checked").range(doc.lineAt(from).from));
				if (!touches(from, to)) out.push(Decoration.replace({ widget: new Checkbox(done) }).range(from, to));
			} else if (name === "HorizontalRule") {
				if (!touches(from, to) && from !== 0) out.push(Decoration.replace({ widget: new Rule() }).range(from, to));
			} else if (name === "FencedCode" || name === "CodeBlock" || name === "HTMLBlock") return false;
			return;
		},
	});
	return Decoration.set(out, true);
}

class LinkText extends WidgetType {
	shown: string; href: string; cls: string;
	constructor(shown: string, href: string, cls: string) { super(); this.shown = shown; this.href = href; this.cls = cls; }
	eq(o: LinkText): boolean { return o.shown === this.shown && o.href === this.href && o.cls === this.cls; }
	toDOM(): HTMLElement { return createSpan({ cls: this.cls, text: this.shown, attr: { "data-href": this.href } }); }
	ignoreEvent(): boolean { return false; }
}

const decorations = StateField.define<DecorationSet>({
	create: build,
	update(value, tr) {
		const refocus = tr.effects.some((e) => e.is(setFocused));
		return tr.docChanged || tr.selection || refocus || syntaxTree(tr.startState) !== syntaxTree(tr.state) ? build(tr.state) : value;
	},
	provide: (f) => EditorView.decorations.from(f),
});

export const livePreview = [
	focused,
	decorations,
	EditorView.updateListener.of((u) => { if (u.focusChanged) window.setTimeout(() => u.view.dispatch({ effects: setFocused.of(u.view.hasFocus) })); }),
	EditorView.domEventHandlers({
		mousedown(e, view) {
			if (e.button !== 0 && e.button !== 1) return false;
			const t = e.target as HTMLElement;
			const ctx = view.state.facet(noteContext);
			const link = t.closest<HTMLElement>(".cm-content [data-href]");
			if (link && !link.closest(".markdown-rendered") && !link.classList.contains("cm-link-source")) {
				e.preventDefault();
				void ctx.app.workspace.openLinkText(link.dataset.href!, ctx.path(), e.metaKey || e.ctrlKey || e.button === 1);
				return true;
			}
			const url = t.closest<HTMLElement>(".cm-content [data-url]");
			if (url && (e.metaKey || e.ctrlKey || !view.hasFocus)) {
				e.preventDefault();
				window.open(url.dataset.url, "_blank", "noopener");
				return true;
			}
			return false;
		},
	}),
];
