// The link index: for every note, its frontmatter, links, embeds, headings and tags (Obsidian's MetadataCache),
// plus which note each link points to. Backlinks, the quick switcher and the add-ons all read from here.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { parse as parseYamlText, stringify as stringifyYamlText } from "yaml";
import { Events } from "./events.ts";
import { TFile, type Vault } from "./vault.ts";

export interface Pos { line: number; col: number; offset: number }
export interface Loc { start: Pos; end: Pos }
export interface LinkCache { link: string; original: string; displayText: string; position: Loc }
export interface FrontmatterLinkCache { key: string; link: string; original: string; displayText: string }
export interface HeadingCache { heading: string; level: number; position: Loc }
export interface TagCache { tag: string; position: Loc }
export interface ListItemCache { position: Loc; task?: string }
export interface BlockCache { id: string; position: Loc }
export interface CachedMetadata {
	frontmatter?: Record<string, any>;
	frontmatterPosition?: Loc;
	frontmatterLinks?: FrontmatterLinkCache[];
	links?: LinkCache[];
	embeds?: LinkCache[];
	headings?: HeadingCache[];
	tags?: TagCache[];
	listItems?: ListItemCache[];
	blocks?: Record<string, BlockCache>;
}

export function parseYaml(text: string): any { return parseYamlText(text, { logLevel: "error" }); }
export function stringifyYaml(data: unknown): string { return stringifyYamlText(data); }

const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n?---[ \t]*(?:\r?\n|$)/;
// Splits a note into its frontmatter block (with the --- lines) and the rest.
export function splitFrontmatter(text: string): { raw: string; yaml: string; body: string } {
	const m = text.startsWith("---") ? FRONTMATTER.exec(text) : null;
	return m ? { raw: m[0], yaml: m[1], body: text.slice(m[0].length) } : { raw: "", yaml: "", body: text };
}

// "Note#Heading" → shown as "Note > Heading", the way Obsidian shows a link with no alias.
export const linkDisplay = (link: string) => link.replace(/^#\^?/, "").replace(/#\^?/g, " > ");
// "Note#Heading" → { path: "Note", subpath: "#Heading" }
export function parseLinktext(linktext: string): { path: string; subpath: string } {
	const i = linktext.indexOf("#");
	return i < 0 ? { path: linktext, subpath: "" } : { path: linktext.slice(0, i), subpath: linktext.slice(i) };
}
const EXTERNAL = /^[a-z][a-z0-9+.-]*:/i;

export function parseNote(text: string): CachedMetadata {
	const cache: CachedMetadata = {};
	const links: LinkCache[] = [], embeds: LinkCache[] = [], headings: HeadingCache[] = [], tags: TagCache[] = [], listItems: ListItemCache[] = [];
	const blocks: Record<string, BlockCache> = {};
	const fm = splitFrontmatter(text);
	let offset = 0, lineNo = 0;
	const loc = (col: number, len: number): Loc => ({ start: { line: lineNo, col, offset: offset + col }, end: { line: lineNo, col: col + len, offset: offset + col + len } });
	if (fm.raw) {
		try {
			const data = parseYaml(fm.yaml);
			if (data && typeof data === "object" && !Array.isArray(data)) {
				cache.frontmatter = data;
				const fl: FrontmatterLinkCache[] = [];
				const visit = (key: string, v: unknown) => {
					if (typeof v === "string") for (const m of v.matchAll(/\[\[([^[\]]+?)\]\]/g)) {
						const [link, alias] = m[1].split("|");
						fl.push({ key, link: link.trim(), original: m[0], displayText: (alias ?? linkDisplay(link)).trim() });
					} else if (Array.isArray(v)) v.forEach((x) => visit(key, x));
				};
				for (const [k, v] of Object.entries(data)) visit(k, v);
				if (fl.length) cache.frontmatterLinks = fl;
			}
		} catch { /* frontmatter that isn't valid YAML is shown as text and not indexed */ }
		const lines = fm.raw.split("\n").length - 1;
		cache.frontmatterPosition = { start: { line: 0, col: 0, offset: 0 }, end: { line: lines - 1, col: 3, offset: fm.raw.trimEnd().length } };
		offset = fm.raw.length;
		lineNo = lines;
	}
	let fence: string | null = null;
	for (const raw of fm.body.split("\n")) {
		const line = raw.replace(/\r$/, "");
		const f = /^\s*(```+|~~~+)/.exec(line);
		if (f) {
			if (!fence) fence = f[1][0];
			else if (f[1][0] === fence) fence = null;
		} else if (!fence) {
			// Blank out inline code so [[links]] and #tags inside it don't count; keep the length so columns stay right.
			const s = line.replace(/`[^`]*`/g, (m) => " ".repeat(m.length));
			const h = /^(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/.exec(s);
			if (h) headings.push({ heading: h[2], level: h[1].length, position: loc(0, line.length) });
			const li = /^(\s*)(?:[-*+]|\d+[.)])[ \t]+(?:\[(.)\][ \t])?/.exec(s);
			if (li) listItems.push({ position: loc(li[1].length, line.length - li[1].length), ...(li[2] !== undefined ? { task: li[2] } : {}) });
			for (const m of s.matchAll(/(!?)\[\[([^[\]]+?)\]\]/g)) {
				const [link, ...rest] = m[2].split(/\\?\|/);
				const item = { link: link.trim(), original: m[0], displayText: (rest.length ? rest.join("|") : linkDisplay(link)).trim(), position: loc(m.index, m[0].length) };
				(m[1] ? embeds : links).push(item);
			}
			for (const m of s.matchAll(/(!?)\[([^\]]*)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)) {
				if (EXTERNAL.test(m[3]) || m[3].startsWith("#")) continue;
				let link = m[3];
				try { link = decodeURIComponent(link); } catch { /* keep it as written */ }
				(m[1] ? embeds : links).push({ link: link.replace(/\.md(#|$)/, "$1"), original: m[0], displayText: m[2], position: loc(m.index, m[0].length) });
			}
			for (const m of s.matchAll(/(^|\s)(#[\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu)) {
				if (h && m.index === 0) continue;
				tags.push({ tag: m[2], position: loc(m.index + m[1].length, m[2].length) });
			}
			const b = /\s\^([\w-]+)$/.exec(s);
			if (b) blocks[b[1]] = { id: b[1], position: loc(0, line.length) };
		}
		offset += raw.length + 1;
		lineNo++;
	}
	if (links.length) cache.links = links;
	if (embeds.length) cache.embeds = embeds;
	if (headings.length) cache.headings = headings;
	if (tags.length) cache.tags = tags;
	if (listItems.length) cache.listItems = listItems;
	if (Object.keys(blocks).length) cache.blocks = blocks;
	return cache;
}

export function getAllTags(cache: CachedMetadata | null | undefined): string[] | null {
	if (!cache) return null;
	const out = (cache.tags ?? []).map((t) => t.tag);
	for (const key of ["tags", "tag"]) {
		const v = cache.frontmatter?.[key];
		for (const t of Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,\s]+/) : []) {
			if (t !== null && String(t).trim()) out.push("#" + String(t).trim().replace(/^#/, ""));
		}
	}
	return out;
}

export class MetadataCache extends Events {
	resolvedLinks: Record<string, Record<string, number>> = {};
	unresolvedLinks: Record<string, Record<string, number>> = {};
	private vault: Vault;
	private caches = new Map<string, CachedMetadata>();
	private names: Map<string, TFile[]> | null = null;
	private back: Map<string, Map<string, LinkCache[]>> | null = null;
	private timer = 0;

	constructor(vault: Vault) {
		super();
		this.vault = vault;
	}

	// Call once the vault has loaded.
	init(): void {
		for (const f of this.vault.getMarkdownFiles()) this.caches.set(f.path, parseNote(this.vault.textOf(f)));
		this.resolve();
		const changed = (f: unknown) => {
			this.names = null;
			if (f instanceof TFile && f.extension === "md") {
				const cache = parseNote(this.vault.textOf(f));
				this.caches.set(f.path, cache);
				this.trigger("changed", f, this.vault.textOf(f), cache);
			}
			this.soon();
		};
		this.vault.on("create", changed);
		this.vault.on("modify", changed);
		this.vault.on("delete", (f: unknown) => {
			this.names = null;
			if (f instanceof TFile) {
				const prev = this.caches.get(f.path);
				this.caches.delete(f.path);
				if (prev) this.trigger("deleted", f, prev);
			}
			this.soon();
		});
		this.vault.on("rename", (f: unknown, old: string) => {
			this.names = null;
			const c = this.caches.get(old);
			if (c && f instanceof TFile) { this.caches.delete(old); this.caches.set(f.path, c); }
			this.soon();
		});
	}
	private soon(): void {
		window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => this.resolve(), 60);
	}
	private resolve(): void {
		const resolved: Record<string, Record<string, number>> = {}, unresolved: Record<string, Record<string, number>> = {};
		const back = new Map<string, Map<string, LinkCache[]>>();
		for (const [path, cache] of this.caches) {
			const r: Record<string, number> = (resolved[path] = {}), u: Record<string, number> = (unresolved[path] = {});
			const fmLinks = (cache.frontmatterLinks ?? []).map((l) => ({ ...l, position: cache.frontmatterPosition! }));
			for (const l of [...(cache.links ?? []), ...(cache.embeds ?? []), ...fmLinks]) {
				const dest = this.getFirstLinkpathDest(parseLinktext(l.link).path, path);
				if (dest) {
					r[dest.path] = (r[dest.path] ?? 0) + 1;
					let m = back.get(dest.path);
					if (!m) back.set(dest.path, (m = new Map()));
					m.set(path, [...(m.get(path) ?? []), l]);
				} else {
					const name = parseLinktext(l.link).path;
					u[name] = (u[name] ?? 0) + 1;
				}
			}
		}
		this.resolvedLinks = resolved;
		this.unresolvedLinks = unresolved;
		this.back = back;
		this.trigger("resolved");
	}

	getFileCache(file: TFile): CachedMetadata | null { return this.caches.get(file.path) ?? null; }
	getCache(path: string): CachedMetadata | null { return this.caches.get(path) ?? null; }

	private index(): Map<string, TFile[]> {
		if (this.names) return this.names;
		const names = new Map<string, TFile[]>();
		const put = (k: string, f: TFile) => { const a = names.get(k); if (a) a.push(f); else names.set(k, [f]); };
		for (const f of this.vault.getFiles()) {
			put(f.name.toLowerCase(), f);
			if (f.extension === "md") put(f.basename.toLowerCase(), f);
		}
		return (this.names = names);
	}
	// The file a link points to, the way Obsidian picks it: an exact path first, then the note with that name anywhere in the vault.
	getFirstLinkpathDest(linkpath: string, sourcePath: string): TFile | null {
		const link = parseLinktext(linkpath).path.trim();
		if (!link) return this.vault.getFileByPath(sourcePath);
		const dir = sourcePath.includes("/") ? sourcePath.slice(0, sourcePath.lastIndexOf("/") + 1) : "";
		for (const p of [link, link + ".md", dir + link, dir + link + ".md"]) {
			const f = this.vault.getFileByPath(p);
			if (f) return f;
		}
		const lower = link.toLowerCase().replace(/^\.?\//, "");
		const name = lower.slice(lower.lastIndexOf("/") + 1);
		let found = this.index().get(name) ?? [];
		if (lower.includes("/")) found = found.filter((f) => { const p = f.path.toLowerCase(); return p.endsWith("/" + lower) || p.endsWith("/" + lower + ".md") || p === lower || p === lower + ".md"; });
		if (found.length < 2) return found[0] ?? null;
		return found.find((f) => f.path.startsWith(dir) && !f.path.slice(dir.length).includes("/")) ?? [...found].sort((a, b) => a.path.length - b.path.length)[0];
	}
	// The shortest text that links to a file without being ambiguous: its name, or its path if two notes share the name.
	fileToLinktext(file: TFile, _sourcePath: string, omitMdExtension = true): string {
		const isNote = file.extension === "md";
		const same = this.index().get((isNote ? file.basename : file.name).toLowerCase()) ?? [];
		const text = same.length > 1 ? file.path : file.name;
		return isNote && omitMdExtension ? text.replace(/\.md$/, "") : text;
	}
	// Notes that link to this file, with the links themselves.
	backlinks(file: TFile): Map<string, LinkCache[]> { return this.back?.get(file.path) ?? new Map(); }
	getBacklinksForFile(file: TFile): { data: Map<string, LinkCache[]> } { return { data: this.backlinks(file) }; }
	getTags(): Record<string, number> {
		const out: Record<string, number> = {};
		for (const c of this.caches.values()) for (const t of new Set(getAllTags(c) ?? [])) out[t] = (out[t] ?? 0) + 1;
		return out;
	}
}
