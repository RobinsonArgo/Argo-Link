// Turns a note's Markdown into the page: Obsidian's MarkdownRenderer. Handles [[wikilinks]], ![[embeds]], callouts,
// task checkboxes, LaTeX, Mermaid, ==highlights==, #tags and %%comments%%. Raw HTML in a note is sanitized.
import DOMPurify from "dompurify";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import css from "highlight.js/lib/languages/css";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import matlab from "highlight.js/lib/languages/matlab";
import powershell from "highlight.js/lib/languages/powershell";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import katex from "katex";
import MarkdownIt from "markdown-it";
import type { App } from "./app.ts";
import type { Component } from "./events.ts";
import { setIcon } from "./icons.ts";
import { linkDisplay, parseLinktext, splitFrontmatter, type CachedMetadata } from "./metadata.ts";

for (const [name, lang] of Object.entries({ bash, c, cpp, css, java, javascript, json, markdown, matlab, powershell, python, sql, typescript, xml, yaml })) hljs.registerLanguage(name, lang);
hljs.registerAliases(["sh", "zsh", "shell"], { languageName: "bash" });
hljs.registerAliases(["js"], { languageName: "javascript" });
hljs.registerAliases(["ts"], { languageName: "typescript" });
hljs.registerAliases(["py"], { languageName: "python" });
hljs.registerAliases(["html", "svg"], { languageName: "xml" });
hljs.registerAliases(["ps1"], { languageName: "powershell" });

type State = InstanceType<typeof MarkdownIt>["inline"]["State"]["prototype"];
type BlockState = InstanceType<typeof MarkdownIt>["block"]["State"]["prototype"];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const md = new MarkdownIt({
	html: true,
	linkify: true,
	breaks: true, // one line break in a note is a line break on the page, as in Obsidian
	highlight: (code, lang) => (lang && hljs.getLanguage(lang) ? hljs.highlight(code, { language: lang, ignoreIllegals: true }).value : ""),
});
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false }); // otherwise "Notes.md" turns into a link to a website

// $inline$ and $$display$$ math. "$5 and $10" is money: the opening $ can't be followed by a space, the closing $ by a digit.
function math(state: State, silent: boolean): boolean {
	const src = state.src, start = state.pos;
	if (src.charCodeAt(start) !== 0x24) return false;
	const dbl = src.charCodeAt(start + 1) === 0x24, n = dbl ? 2 : 1;
	if (!dbl && /\s|^$/.test(src.charAt(start + 1))) return false;
	let end = start + n;
	for (;;) {
		end = src.indexOf(dbl ? "$$" : "$", end);
		if (end < 0 || end > state.posMax) return false;
		if (src.charAt(end - 1) !== "\\") break;
		end++;
	}
	if (end === start + n) return false;
	if (!dbl && (/\s/.test(src.charAt(end - 1)) || /\d/.test(src.charAt(end + 1)))) return false;
	if (!silent) state.push(dbl ? "math_display" : "math_inline", "math", 0).content = src.slice(start + n, end);
	state.pos = end + n;
	return true;
}
function mathBlock(state: BlockState, startLine: number, endLine: number, silent: boolean): boolean {
	const text = (l: number) => state.src.slice(state.bMarks[l] + state.tShift[l], state.eMarks[l]);
	const first = text(startLine);
	if (!first.startsWith("$$")) return false;
	let rest = first.slice(2), last = startLine, content: string;
	if (rest.trimEnd().endsWith("$$") && rest.trim().length > 2) content = rest.trimEnd().slice(0, -2);
	else if (rest.includes("$$")) return false; // "$$x$$ and more text": leave it to the inline rule
	else {
		const lines = [rest];
		for (last = startLine + 1; ; last++) {
			if (last >= endLine) return false;
			rest = text(last);
			if (rest.trimEnd().endsWith("$$")) { lines.push(rest.trimEnd().slice(0, -2)); break; }
			lines.push(rest);
		}
		content = lines.join("\n");
	}
	if (silent) return true;
	const t = state.push("math_display", "math", 0);
	t.block = true;
	t.content = content;
	t.map = [startLine, last + 1];
	state.line = last + 1;
	return true;
}
const tex = (displayMode: boolean) => (tokens: { content: string }[], i: number) => {
	const html = katex.renderToString(tokens[i].content, { displayMode, throwOnError: false, output: "html", strict: "ignore" });
	return displayMode ? `<div class="math math-block">${html}</div>` : `<span class="math math-inline">${html}</span>`;
};
md.inline.ruler.before("escape", "math", math);
md.block.ruler.before("fence", "math_block", mathBlock, { alt: ["paragraph", "reference", "blockquote", "list"] });
md.renderer.rules.math_inline = tex(false);
md.renderer.rules.math_display = tex(true);

// [[Note]], [[Note#Heading|shown text]] and ![[embedded file]]
function wikilink(state: State, silent: boolean): boolean {
	const src = state.src;
	let pos = state.pos;
	const embed = src.charCodeAt(pos) === 0x21;
	if (embed) pos++;
	if (src.charCodeAt(pos) !== 0x5b || src.charCodeAt(pos + 1) !== 0x5b) return false;
	const end = src.indexOf("]]", pos + 2);
	if (end < 0 || end > state.posMax) return false;
	const inner = src.slice(pos + 2, end);
	if (!inner.trim() || /[\n[]/.test(inner)) return false;
	if (!silent) {
		const [target, ...rest] = inner.split(/\\?\|/);
		state.push(embed ? "embed" : "wikilink", "", 0).meta = { target: target.trim(), alias: rest.join("|").trim() };
	}
	state.pos = end + 2;
	return true;
}
md.inline.ruler.before("link", "wikilink", wikilink);
md.renderer.rules.wikilink = (tokens, i) => {
	const { target, alias } = tokens[i].meta as { target: string; alias: string };
	return `<a class="internal-link" data-href="${esc(target)}" href="#">${esc(alias || linkDisplay(target))}</a>`;
};
md.renderer.rules.embed = (tokens, i) => {
	const { target, alias } = tokens[i].meta as { target: string; alias: string };
	return `<span class="internal-embed" data-src="${esc(target)}" data-alt="${esc(alias)}"></span>`;
};

// ==highlight==
function highlight(state: State, silent: boolean): boolean {
	const start = state.pos;
	if (state.src.charCodeAt(start) !== 0x3d || state.src.charCodeAt(start + 1) !== 0x3d) return false;
	const end = state.src.indexOf("==", start + 2);
	if (end < 0 || end > state.posMax || end === start + 2 || /\s/.test(state.src.charAt(start + 2))) return false;
	if (!silent) {
		const max = state.posMax;
		state.push("mark_open", "mark", 1);
		state.pos = start + 2;
		state.posMax = end;
		state.md.inline.tokenize(state);
		state.posMax = max;
		state.push("mark_close", "mark", -1);
	}
	state.pos = end + 2;
	return true;
}
md.inline.ruler.before("emphasis", "highlight", highlight);

// #tag (a word after a space or at the start of a line; "#1" alone is not a tag)
function tag(state: State, silent: boolean): boolean {
	const start = state.pos;
	if (state.src.charCodeAt(start) !== 0x23 || (start > 0 && !/\s/.test(state.src.charAt(start - 1)))) return false;
	const m = /^#[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*/u.exec(state.src.slice(start, state.posMax));
	if (!m) return false;
	if (!silent) state.push("tag", "", 0).content = m[0];
	state.pos = start + m[0].length;
	return true;
}
md.inline.ruler.before("emphasis", "tag", tag);
md.renderer.rules.tag = (tokens, i) => `<a class="tag" href="#" data-tag="${esc(tokens[i].content)}">${esc(tokens[i].content)}</a>`;

// Callouts ("> [!tip]- Title") and task list items ("- [ ] do this"), before the inline text is parsed.
md.core.ruler.after("block", "obsidian_blocks", (state) => {
	const toks = state.tokens;
	for (let i = 0; i < toks.length; i++) {
		const t = toks[i], inline = toks[i + 2];
		if (inline?.type !== "inline" || toks[i + 1]?.type !== "paragraph_open") continue;
		if (t.type === "list_item_open") {
			const m = /^\[(.)\][ \t]/.exec(inline.content);
			if (!m) continue;
			inline.content = inline.content.slice(m[0].length);
			inline.meta = { task: m[1], line: t.map?.[0] ?? 0 };
			t.attrJoin("class", "task-list-item" + (m[1] !== " " ? " is-checked" : ""));
			t.attrSet("data-task", m[1]);
		} else if (t.type === "blockquote_open") {
			const nl = inline.content.indexOf("\n");
			const m = /^\[!([\w-]+)\]([+-]?)[ \t]*(.*)$/.exec(nl < 0 ? inline.content : inline.content.slice(0, nl));
			if (!m) continue;
			let depth = 0, close = i;
			for (; close < toks.length; close++) {
				if (toks[close].type === "blockquote_open") depth++;
				else if (toks[close].type === "blockquote_close" && --depth === 0) break;
			}
			const type = m[1].toLowerCase();
			t.tag = toks[close].tag = "div";
			t.attrSet("class", "callout" + (m[2] ? " is-collapsible" : "") + (m[2] === "-" ? " is-collapsed" : ""));
			t.attrSet("data-callout", type);
			inline.content = nl < 0 ? "" : inline.content.slice(nl + 1);
			const title = new state.Token("callout_title", "", 0);
			title.meta = { title: m[3] || type.charAt(0).toUpperCase() + type.slice(1), fold: !!m[2] };
			const open = new state.Token("html_block", "", 0), shut = new state.Token("html_block", "", 0);
			open.content = '<div class="callout-content">';
			shut.content = "</div>";
			toks.splice(close, 0, shut);
			if (inline.content) toks.splice(i + 1, 0, title, open);
			else toks.splice(i + 1, 3, title, open); // the title was the whole first paragraph
		}
	}
});
md.renderer.rules.callout_title = (tokens, i) => {
	const { title, fold } = tokens[i].meta as { title: string; fold: boolean };
	return `<div class="callout-title"><div class="callout-icon"></div><div class="callout-title-inner">${md.renderInline(title)}</div>${fold ? '<div class="callout-fold"></div>' : ""}</div>`;
};
md.core.ruler.after("inline", "task_boxes", (state) => {
	for (const t of state.tokens) {
		const task = (t.meta as { task?: string; line: number } | null)?.task;
		if (t.type !== "inline" || task === undefined) continue;
		const box = new state.Token("html_inline", "", 0);
		box.content = `<input type="checkbox" class="task-list-item-checkbox" data-line="${(t.meta as { line: number }).line}"${task !== " " ? " checked" : ""}> `;
		t.children?.unshift(box);
	}
});

// %%comments%% are hidden. Their line breaks stay, so line numbers still match the note.
const hideComments = (src: string) => src.replace(/(^|\n)[ \t]*(```+|~~~+)[\s\S]*?\n[ \t]*\2[^\n]*|`[^`\n]*`|%%[\s\S]*?%%/g, (m) => (m.startsWith("%%") ? m.replace(/[^\n]/g, "") : m));

const IMAGE = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"]);
const AUDIO = new Set(["mp3", "m4a", "wav", "ogg", "flac", "webm"]);
const VIDEO = new Set(["mp4", "mov", "mkv", "ogv"]);
const EXTERNAL = /^[a-z][a-z0-9+.-]*:/i;
const CALLOUT_ICONS: Record<string, string> = {
	note: "pencil", abstract: "clipboard-list", summary: "clipboard-list", tldr: "clipboard-list", info: "info", todo: "circle-check",
	tip: "flame", hint: "flame", important: "flame", success: "check", check: "check", done: "check", question: "circle-help", help: "circle-help", faq: "circle-help",
	warning: "triangle-alert", caution: "triangle-alert", attention: "triangle-alert", failure: "x", fail: "x", missing: "x",
	danger: "zap", error: "zap", bug: "bug", example: "list", quote: "quote", cite: "quote",
};

// The part of a note that "#Heading" or "#^block" points to.
export function section(text: string, subpath: string, cache: CachedMetadata | null): string {
	const body = splitFrontmatter(text);
	if (!subpath || !cache) return body.body;
	const lines = text.split("\n");
	if (subpath.startsWith("#^")) {
		const b = cache.blocks?.[subpath.slice(2)];
		if (!b) return body.body;
		let from = b.position.start.line, to = from;
		while (from > 0 && lines[from - 1].trim() && !/^#{1,6}\s/.test(lines[from - 1])) from--;
		while (to + 1 < lines.length && lines[to + 1].trim()) to++;
		return lines.slice(from, to + 1).join("\n").replace(/\s\^[\w-]+$/m, "");
	}
	const want = subpath.split("#").pop()!.trim().toLowerCase();
	const hs = cache.headings ?? [];
	const at = hs.findIndex((h) => h.heading.trim().toLowerCase() === want);
	if (at < 0) return body.body;
	const next = hs.slice(at + 1).find((h) => h.level <= hs[at].level);
	return lines.slice(hs[at].position.start.line, next ? next.position.start.line : lines.length).join("\n");
}

let mermaidQueue: Promise<unknown> = Promise.resolve();
let mermaidCount = 0;
function drawMermaid(holder: HTMLElement, code: string): void {
	mermaidQueue = mermaidQueue.then(async () => {
		// Mermaid is large, so it loads only when a note has a diagram.
		const mermaid = (await import("mermaid")).default;
		mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: document.body.classList.contains("theme-dark") ? "dark" : "default", fontFamily: "inherit", look: "classic", flowchart: { look: "classic", curve: "basis" } }); // the classic look is what Obsidian draws
		try {
			holder.innerHTML = (await mermaid.render(`mermaid-${++mermaidCount}`, code)).svg; // Mermaid sanitizes its own output in strict mode
		} catch (e) {
			document.getElementById(`dmermaid-${mermaidCount}`)?.remove();
			holder.empty();
			holder.createEl("pre", { cls: "mermaid-error", text: `This diagram has a mistake:\n${e instanceof Error ? e.message : String(e)}\n\n${code}` });
		}
		holder.dispatchEvent(new Event("argo-rendered", { bubbles: true }));
	});
}

export class MarkdownRenderer {
	// Renders Markdown into `el` (added after whatever is there). Links resolve as if written in the note at sourcePath.
	static async render(app: App, markdown: string, el: HTMLElement, sourcePath: string, component: Component | null, depth = 0): Promise<void> {
		const fm = splitFrontmatter(markdown);
		// Keep the frontmatter's lines as blank lines, so "data-line" on a checkbox is its real line in the note.
		const src = hideComments("\n".repeat(fm.raw.split("\n").length - 1) + fm.body).replace(/[ \t]\^[\w-]+$/gm, "");
		const frag = DOMPurify.sanitize(md.render(src), { RETURN_DOM_FRAGMENT: true, FORBID_TAGS: ["style", "form"], FORBID_ATTR: ["id", "name"] }) ?? document.createDocumentFragment();
		el.dataset.sourcePath = sourcePath;
		const jobs = MarkdownRenderer.finish(app, frag, sourcePath, component, depth);
		el.appendChild(frag);
		await jobs;
	}
	static renderMarkdown(markdown: string, el: HTMLElement, sourcePath: string, component: Component | null): Promise<void> {
		return MarkdownRenderer.render((window as unknown as { app: App }).app, markdown, el, sourcePath, component);
	}

	private static async finish(app: App, root: DocumentFragment, sourcePath: string, component: Component | null, depth: number): Promise<void> {
		const dest = (link: string) => app.metadataCache.getFirstLinkpathDest(parseLinktext(link).path, sourcePath);
		for (const a of root.querySelectorAll<HTMLAnchorElement>("a")) {
			const href = a.getAttribute("href") ?? "";
			if (a.classList.contains("tag")) continue;
			if (!a.classList.contains("internal-link")) {
				if (EXTERNAL.test(href)) {
					a.classList.add("external-link");
					a.target = "_blank";
					a.rel = "noopener noreferrer";
					continue;
				}
				// [text](Folder/Note.md) is a link inside the vault too
				let link = href;
				try { link = decodeURIComponent(href); } catch { /* keep as written */ }
				a.classList.add("internal-link");
				a.dataset.href = link.replace(/\.md(#|$)/, "$1");
				a.setAttribute("href", "#");
			}
			const link = a.dataset.href ?? "";
			if (parseLinktext(link).path && !dest(link)) a.classList.add("is-unresolved");
		}
		for (const img of root.querySelectorAll("img")) {
			const src = img.getAttribute("src") ?? "";
			const size = /\|(\d+)(?:x(\d+))?$/.exec(img.alt);
			if (size) { img.width = Number(size[1]); if (size[2]) img.height = Number(size[2]); img.alt = img.alt.slice(0, size.index); }
			if (!src || EXTERNAL.test(src) || src.startsWith("/api/")) continue;
			let p = src;
			try { p = decodeURIComponent(src); } catch { /* keep as written */ }
			const f = dest(p);
			if (f) img.src = app.vault.getResourcePath(f);
		}
		for (const h of root.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6")) h.dataset.heading = h.textContent ?? "";
		for (const code of root.querySelectorAll("pre > code.language-mermaid")) {
			const holder = document.createElement("div");
			holder.className = "mermaid";
			code.parentElement!.replaceWith(holder);
			drawMermaid(holder, code.textContent ?? "");
		}
		for (const pre of root.querySelectorAll("pre")) pre.classList.add("code-block");
		for (const table of root.querySelectorAll("table")) {
			const wrap = document.createElement("div");
			wrap.className = "table-wrapper";
			table.replaceWith(wrap);
			wrap.appendChild(table);
		}
		for (const callout of root.querySelectorAll<HTMLElement>(".callout")) {
			const title = callout.querySelector<HTMLElement>(":scope > .callout-title");
			if (!title) continue;
			setIcon(title.querySelector<HTMLElement>(".callout-icon")!, CALLOUT_ICONS[callout.dataset.callout ?? ""] ?? "pencil");
			const fold = title.querySelector<HTMLElement>(".callout-fold");
			if (!fold) continue;
			setIcon(fold, "chevron-down");
			title.addEventListener("click", (e) => {
				if ((e.target as HTMLElement).closest("a")) return;
				callout.classList.toggle("is-collapsed");
				callout.dispatchEvent(new Event("argo-rendered", { bubbles: true }));
			});
		}
		const waits: Promise<void>[] = [];
		for (const span of root.querySelectorAll<HTMLElement>("span.internal-embed")) {
			const src = span.dataset.src ?? "", alt = span.dataset.alt ?? "";
			const { subpath } = parseLinktext(src);
			const file = dest(src);
			if (!file) {
				span.classList.add("is-unresolved");
				span.setText(`"${src}" isn't in the vault`);
				continue;
			}
			const ext = file.extension.toLowerCase(), url = app.vault.getResourcePath(file);
			if (IMAGE.has(ext)) {
				span.classList.add("image-embed");
				const img = span.createEl("img", { attr: { src: url, alt: file.name } });
				const size = /^(\d+)(?:x(\d+))?$/.exec(alt);
				if (size) { img.width = Number(size[1]); if (size[2]) img.height = Number(size[2]); }
			} else if (AUDIO.has(ext)) span.createEl("audio", { attr: { src: url, controls: "" } });
			else if (VIDEO.has(ext)) span.createEl("video", { attr: { src: url, controls: "" } });
			else if (ext === "pdf") {
				span.classList.add("pdf-embed");
				span.createEl("iframe", { attr: { src: url + subpath, title: file.name } });
			} else if (ext === "md" && depth < 3) {
				span.classList.add("markdown-embed");
				span.createDiv({ cls: "markdown-embed-title", text: alt || file.basename + linkDisplay(subpath ? " " + subpath : "") });
				const open = span.createEl("a", { cls: "markdown-embed-link internal-link", attr: { "data-href": src, href: "#", "aria-label": "Open this note" } });
				setIcon(open, "link");
				const content = span.createDiv({ cls: "markdown-embed-content markdown-rendered" });
				waits.push(app.vault.cachedRead(file).then((text) => MarkdownRenderer.render(app, section(text, subpath, app.metadataCache.getFileCache(file)), content, file.path, component, depth + 1)));
			} else {
				span.createEl("a", { cls: "internal-link", text: file.name, attr: { "data-href": src, href: "#" } });
			}
		}
		await Promise.all(waits);
	}

	// The properties box at the top of a note (its YAML frontmatter).
	static renderProperties(frontmatter: Record<string, unknown>, el: HTMLElement): HTMLElement {
		const box = el.createDiv({ cls: "metadata-container" });
		box.createDiv({ cls: "metadata-properties-heading", text: "Properties" });
		const list = box.createDiv({ cls: "metadata-properties" });
		const value = (v: unknown, into: HTMLElement, key: string): void => {
			if (Array.isArray(v)) {
				for (const x of v) value(x, into.createSpan({ cls: "multi-select-pill" }), key);
			} else if (typeof v === "boolean") {
				into.createEl("input", { type: "checkbox", attr: { disabled: "" } }).checked = v;
			} else if (v !== null && typeof v === "object") {
				into.appendText(v instanceof Date ? v.toISOString().slice(0, 10) : JSON.stringify(v));
			} else {
				const s = v === null || v === undefined ? "" : String(v);
				const link = /^\[\[([^[\]]+?)\]\]$/.exec(s);
				if (key === "tags" || key === "tag") into.createEl("a", { cls: "tag", text: "#" + s.replace(/^#/, ""), attr: { href: "#", "data-tag": "#" + s.replace(/^#/, "") } });
				else if (link) { const [target, alias] = link[1].split("|"); into.createEl("a", { cls: "internal-link", text: alias ?? linkDisplay(target), attr: { "data-href": target, href: "#" } }); }
				else if (/^https?:\/\/\S+$/.test(s)) into.createEl("a", { cls: "external-link", text: s, href: s, attr: { target: "_blank", rel: "noopener noreferrer" } });
				else into.appendText(s);
			}
		};
		for (const [k, v] of Object.entries(frontmatter)) {
			const row = list.createDiv({ cls: "metadata-property" });
			row.createDiv({ cls: "metadata-property-key", text: k });
			value(v, row.createDiv({ cls: "metadata-property-value" }), k);
		}
		return box;
	}
}
