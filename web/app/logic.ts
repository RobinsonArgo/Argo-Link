// Rules with no screen attached, so the tests can run them: bookmarks (the same bookmarks.json Obsidian keeps),
// which notes are pinned at the top of the left side, and what the Setup checklist counts as done.

// ---- bookmarks ----
// Obsidian's own shape. Kinds this app doesn't draw (graph, url) and fields it doesn't know are kept as they are.
export interface Bookmark { type: string; ctime?: number; path?: string; subpath?: string; title?: string; query?: string; url?: string; items?: Bookmark[]; [more: string]: unknown }
export interface Bookmarks { items: Bookmark[]; [more: string]: unknown }

export function parseBookmarks(text: string): Bookmarks {
	try { const d = JSON.parse(text); if (d && Array.isArray(d.items)) return d as Bookmarks; } catch { /* an empty or broken file starts a new list */ }
	return { items: [] };
}
export const writeBookmarks = (b: Bookmarks): string => JSON.stringify(b, null, 2);

const same = (b: Bookmark, path: string, subpath: string) => (b.type === "file" || b.type === "folder") && b.path === path && (b.subpath ?? "") === subpath;
const each = (items: Bookmark[], fn: (b: Bookmark) => Bookmark | null): Bookmark[] =>
	items.flatMap((b) => { const out = fn(b); return out ? [out.items ? { ...out, items: each(out.items, fn) } : out] : []; });

export function findBookmark(items: Bookmark[], path: string, subpath = ""): Bookmark | null {
	for (const b of items) {
		if (same(b, path, subpath)) return b;
		const inside = b.items ? findBookmark(b.items, path, subpath) : null;
		if (inside) return inside;
	}
	return null;
}
// Adds to the end of the list; a note or folder that is already bookmarked (anywhere, groups included) is left alone.
export function addBookmark(data: Bookmarks, item: { type: "file" | "folder"; path: string; subpath?: string; title?: string }, now = Date.now()): Bookmarks {
	if (findBookmark(data.items, item.path, item.subpath ?? "")) return data;
	return { ...data, items: [...data.items, { type: item.type, ctime: now, path: item.path, ...(item.subpath ? { subpath: item.subpath } : {}), ...(item.title ? { title: item.title } : {}) }] };
}
export function removeBookmark(data: Bookmarks, path: string, subpath = ""): Bookmarks {
	return { ...data, items: each(data.items, (b) => (same(b, path, subpath) ? null : b)) };
}
// A renamed or moved note or folder keeps its bookmarks, and so does everything inside a moved folder.
export function renameBookmarks(data: Bookmarks, from: string, to: string): Bookmarks {
	return { ...data, items: each(data.items, (b) => (b.path === from ? { ...b, path: to } : b.path?.startsWith(from + "/") ? { ...b, path: to + b.path.slice(from.length) } : b)) };
}
export function bookmarkLabel(b: Bookmark): string {
	if (b.title) return b.title;
	if (b.type === "search") return b.query ?? "Search";
	if (b.type === "url") return b.url ?? "Link";
	if (!b.path) return b.type;
	const name = b.path.split("/").pop()!.replace(/\.md$/i, "");
	return b.subpath ? `${name} › ${b.subpath.replace(/^#\^?/, "")}` : name;
}

// What a new Argo-Link vault is bookmarked with. A vault with no bookmarks file gets the ones whose notes it has.
const KIT_BOOKMARKS: Bookmark[] = [
	{ type: "file", path: "To Do.md", title: "✅ To Do" },
	{ type: "file", path: "Home.md", title: "🏠 Home" },
	{ type: "file", path: "How to Use.md", title: "📖 How to Use" },
	{ type: "file", path: "Skills and Commands.md", title: "🧰 Skills and Commands" },
	{ type: "file", path: "Tools.md", title: "🔧 Tools" },
	{ type: "file", path: "Semester Timeline.md", title: "📅 Semester Timeline" },
	{ type: "file", path: "Remaining Exams and Essays.md", title: "📝 Remaining Exams and Essays" },
	{ type: "file", path: "Grades.md", title: "📊 Grades" },
	{ type: "file", path: "Find Your Way.md", title: "🧭 Find Your Way" },
	{ type: "group", title: "📂 Folders", items: [
		{ type: "folder", path: "raw/Inbox", title: "📥 Inbox (drop files here)" },
		{ type: "folder", path: "wiki/Courses", title: "🎓 Classes" },
		{ type: "folder", path: "output/Study Guides", title: "📝 Study Guides and walkthroughs" },
		{ type: "folder", path: "output/Lessons", title: "👩‍🏫 Lessons" },
		{ type: "folder", path: "output/AI Comparisons", title: "🤖 AI Comparisons" },
	] },
];
export function defaultBookmarks(exists: (path: string) => boolean, now = Date.now()): Bookmarks {
	let n = 0;
	const keep = (items: Bookmark[]): Bookmark[] => items.flatMap((b) => {
		if (b.items) { const inside = keep(b.items); return inside.length ? [{ ...b, ctime: now + n++, items: inside }] : []; }
		return exists(b.path!) ? [{ ...b, ctime: now + n++ }] : [];
	});
	return { items: keep(KIT_BOOKMARKS) };
}

// ---- pinned notes ----
// The notes every vault has under slightly different names ("How to Use.md" in a new vault, "How to Use My Setup.md"
// in an older one). Only notes in the vault's main folder count; the exact name wins, then the shortest.
export function pinnedNotes(paths: string[]): { todo: string | null; howTo: string | null; about: string | null } {
	const main = paths.filter((p) => !p.includes("/") && /\.md$/i.test(p));
	const pick = (name: string) => {
		const low = name.toLowerCase();
		const fits = main.filter((p) => { const base = p.slice(0, -3).toLowerCase(); return base === low || base.startsWith(low + " "); });
		return fits.sort((a, b) => a.length - b.length)[0] ?? null;
	};
	return { todo: pick("To Do"), howTo: pick("How to Use"), about: pick("About Me") };
}

// ---- setup ----
export const ADDONS = [
	{ id: "bright-classes", name: "Bright Classes" },
	{ id: "bright-career", name: "Bright Career" },
	{ id: "bright-markets", name: "Bright Markets" },
	{ id: "bright-anatomy", name: "Bright Anatomy" },
];
export const ADDON_FILES = ["main.js", "manifest.json", "styles.css"];

// A vault is not set up while its About Me note still has the kit's {{blanks}} in it (the launcher uses the same test).
export const needsSetup = (about: string | null): boolean => about !== null && about.includes("{{");

export interface SetupFacts {
	claude: boolean; // Claude Code was found on this computer
	about: string | null; // the About Me note's text, or null when the vault has none
	enabled: string[]; // community-plugins.json
	files: Record<string, string[]>; // add-on id -> which of ADDON_FILES are in its plugin folder
	starter: Record<string, unknown> | null; // raw/Profile/Add-ons.json, or null when it isn't there
	applied: Record<string, boolean>; // add-on id -> it has read that file (starterMade in its settings)
	canvas: boolean; // raw/Canvas/canvas.json exists
}
export interface SetupStep { id: "claude" | "profile" | "addons" | "starter" | "classes"; title: string; done: boolean; detail: string }

export function setupSteps(f: SetupFacts): SetupStep[] {
	const list = (names: string[]) => names.join(", ");
	const missing = ADDONS.filter((a) => !ADDON_FILES.every((x) => f.files[a.id]?.includes(x)));
	const off = ADDONS.filter((a) => !missing.includes(a) && !f.enabled.includes(a.id));
	// An add-on only has something to pick up if setup wrote a part for it ("classes", "career"...) with anything in it.
	const filled = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : v && typeof v === "object" ? Object.values(v).some(filled) : typeof v === "string" ? !!v.trim() : v !== null && v !== undefined);
	const waiting = ADDONS.filter((a) => filled(f.starter?.[a.id.replace("bright-", "")]) && !f.applied[a.id]);
	return [
		{ id: "claude", title: "Claude Code", done: f.claude, detail: f.claude ? "Found on this computer. The first time it opens, it asks you to sign in." : "Not found on this computer yet." },
		{ id: "profile", title: "Set me up", done: f.about !== null && !needsSetup(f.about),
			detail: f.about === null ? "This vault has no About Me note yet. Setup writes it." : needsSetup(f.about) ? "Claude asks about your classes and goals, then fills in your vault." : "Your About Me note is filled in." },
		{ id: "addons", title: "Add-ons installed", done: !missing.length && !off.length,
			detail: missing.length ? `Not installed: ${list(missing.map((a) => a.name))}.` : off.length ? `Installed but switched off: ${list(off.map((a) => a.name))}.` : `${list(ADDONS.map((a) => a.name))}.` },
		{ id: "starter", title: "Add-ons set up for you", done: !!f.starter && !waiting.length,
			detail: !f.starter ? "Claude writes each add-on's starting point from your profile: study hours, job search, watch list, areas." : waiting.length ? `Written. Still to pick it up: ${list(waiting.map((a) => a.name))}.` : "Every add-on has its starting point." },
		{ id: "classes", title: "Classes synced", done: f.canvas, detail: f.canvas ? "Your classes are in the vault." : "Claude reads your classes, assignments and grades from Canvas in your browser. You sign in yourself." },
	];
}
