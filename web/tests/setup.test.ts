// Bookmarks (Obsidian's own file), the pinned notes, the Setup checklist, and installing the add-ons.
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { addBookmark, ADDONS, bookmarkLabel, defaultBookmarks, findBookmark, needsSetup, parseBookmarks, pinnedNotes, removeBookmark, renameBookmarks, setupSteps, writeBookmarks, type SetupFacts } from "../app/logic.ts";
import { ADDON_REPOS, installAddons } from "../server/addons.ts";
import { Vault } from "../server/vault.ts";
import { Watcher, type Change } from "../server/watch.ts";

const OBSIDIAN = JSON.stringify({ items: [
	{ type: "file", ctime: 1, path: "To Do.md", title: "✅ To Do" },
	{ type: "file", ctime: 2, path: "wiki/Note.md", subpath: "#Part two" },
	{ type: "group", ctime: 3, title: "📂 Folders", items: [{ type: "folder", ctime: 4, path: "raw/Inbox" }] },
	{ type: "graph", ctime: 5, title: "My graph", options: { depth: 2 } },
] }, null, 2);

test("bookmarks: what Obsidian wrote comes back out unchanged", () => {
	assert.equal(writeBookmarks(parseBookmarks(OBSIDIAN)), OBSIDIAN);
	assert.deepEqual(parseBookmarks("not json"), { items: [] });
	assert.deepEqual(parseBookmarks(""), { items: [] });
});

test("bookmarks: add, find, remove and rename, inside groups too", () => {
	const b = parseBookmarks(OBSIDIAN);
	const added = addBookmark(b, { type: "file", path: "Home.md" }, 99);
	assert.deepEqual(added.items.at(-1), { type: "file", ctime: 99, path: "Home.md" });
	assert.equal(addBookmark(added, { type: "file", path: "Home.md" }), added, "no second copy");
	assert.equal(addBookmark(b, { type: "folder", path: "raw/Inbox" }), b, "already bookmarked inside a group");
	assert.equal(findBookmark(b.items, "raw/Inbox")?.type, "folder");
	assert.equal(findBookmark(b.items, "wiki/Note.md"), null, "a heading bookmark is not a bookmark of the whole note");
	assert.equal(findBookmark(b.items, "wiki/Note.md", "#Part two")?.ctime, 2);

	const removed = removeBookmark(added, "raw/Inbox");
	assert.deepEqual(removed.items[2], { type: "group", ctime: 3, title: "📂 Folders", items: [] });
	assert.equal(removed.items[3].type, "graph", "kinds this app doesn't draw are kept");
	assert.deepEqual((removed.items[3] as any).options, { depth: 2 });

	const moved = renameBookmarks(b, "wiki", "notes");
	assert.equal(moved.items[1].path, "notes/Note.md");
	assert.equal(renameBookmarks(b, "raw/Inbox", "raw/In").items[2].items![0].path, "raw/In");
	assert.equal(writeBookmarks(b), OBSIDIAN, "none of this changed the list it started from");
});

test("bookmarks: names shown, and the list a vault without bookmarks starts with", () => {
	const b = parseBookmarks(OBSIDIAN);
	assert.deepEqual(b.items.map(bookmarkLabel), ["✅ To Do", "Note › Part two", "📂 Folders", "My graph"]);
	const have = new Set(["To Do.md", "How to Use.md", "raw/Inbox"]);
	const made = defaultBookmarks((p) => have.has(p), 1000);
	assert.deepEqual(made.items.map((x) => x.path ?? x.title), ["To Do.md", "How to Use.md", "📂 Folders"]);
	assert.deepEqual(made.items[2].items!.map((x) => x.path), ["raw/Inbox"]);
	assert.deepEqual(defaultBookmarks(() => false), { items: [] });
});

test("pinned notes are matched by what they are, not by one exact name", () => {
	assert.deepEqual(pinnedNotes(["To Do.md", "How to Use.md", "About Me.md", "Home.md"]), { todo: "To Do.md", howTo: "How to Use.md", about: "About Me.md" });
	assert.deepEqual(pinnedNotes(["To Do.md", "How to Use My Setup.md", "About Me and My Setup.md"]), { todo: "To Do.md", howTo: "How to Use My Setup.md", about: "About Me and My Setup.md" });
	assert.equal(pinnedNotes(["How to Use My Setup.md", "How to Use.md"]).howTo, "How to Use.md", "the exact name wins");
	assert.deepEqual(pinnedNotes(["wiki/To Do.md", "To Dont.md", "About Meetings.md", "To Do.canvas"]), { todo: null, howTo: null, about: null });
});

const all = Object.fromEntries(ADDONS.map((a) => [a.id, ["main.js", "manifest.json", "styles.css"]]));
const NEW: SetupFacts = { claude: false, about: "Name: {{name}}", enabled: ["bright-anatomy"], files: { "bright-anatomy": all["bright-anatomy"] }, starter: null, applied: {}, canvas: false };
const DONE: SetupFacts = { claude: true, about: "Name: Sam", enabled: ADDONS.map((a) => a.id), files: all, starter: { made: "2026-01-01", classes: { blockMinutes: 45 }, career: { profile: { roles: ["intern"] } }, markets: { watch: ["MSFT"] }, anatomy: { areaRules: ["a => Classes"] } }, applied: Object.fromEntries(ADDONS.map((a) => [a.id, true])), canvas: true };
const done = (f: SetupFacts) => Object.fromEntries(setupSteps(f).map((s) => [s.id, s.done]));

test("setup: a new vault has every step open, a finished one has none", () => {
	assert.deepEqual(done(NEW), { claude: false, profile: false, addons: false, starter: false, classes: false });
	assert.deepEqual(done(DONE), { claude: true, profile: true, addons: true, starter: true, classes: true });
	assert.equal(needsSetup("{{name}}"), true);
	assert.equal(needsSetup("Sam"), false);
	assert.equal(needsSetup(null), false, "a vault with no About Me note isn't sent to the Setup screen");
});

test("setup: each step looks only at its own evidence", () => {
	assert.equal(done({ ...DONE, about: null }).profile, false);
	const step = (f: SetupFacts) => setupSteps(f).find((s) => s.id === "addons")!;
	assert.match(step(NEW).detail, /Not installed: Bright Classes, Bright Career, Bright Markets\./);
	const noCss = step({ ...DONE, files: { ...all, "bright-career": ["main.js", "manifest.json"] } });
	assert.equal(noCss.done, false);
	assert.match(noCss.detail, /Not installed: Bright Career\./);
	const off = step({ ...DONE, enabled: ["bright-classes", "bright-career", "bright-anatomy"] });
	assert.equal(off.done, false);
	assert.match(off.detail, /switched off: Bright Markets\./);
	assert.equal(done({ ...DONE, applied: { ...DONE.applied, "bright-markets": false } }).starter, false);
	assert.equal(done({ ...DONE, starter: null }).starter, false);
	// An add-on that setup wrote nothing for has nothing to pick up, so it doesn't hold the step open.
	assert.equal(done({ ...DONE, starter: { ...DONE.starter, anatomy: { areaRules: [] } }, applied: { ...DONE.applied, "bright-anatomy": false } }).starter, true);
	assert.equal(done({ ...DONE, starter: { made: "2026-01-01", markets: { watch: ["MSFT"] } }, applied: { "bright-markets": true } }).starter, true);
	assert.equal(done({ ...DONE, canvas: false }).classes, false);
});

async function vault() {
	const root = path.join(await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "argo-web-"))), "vault");
	await fs.mkdir(path.join(root, ".obsidian"), { recursive: true });
	return { root, vault: await Vault.open(root) };
}
const file = (url: string) => { const [, repo, name] = /github\.com\/(.+)\/releases\/latest\/download\/(.+)$/.exec(url)!; const id = Object.keys(ADDON_REPOS).find((k) => ADDON_REPOS[k] === repo)!; return { id, name }; };
const fake = async (url: string) => { const { id, name } = file(url); return Buffer.from(name === "manifest.json" ? JSON.stringify({ id }) : `${id} ${name}`); };

test("add-ons: installs the missing ones from their own GitHub releases and switches them on", async () => {
	const { root, vault: v } = await vault();
	const plugins = path.join(root, ".obsidian", "plugins");
	await fs.mkdir(path.join(plugins, "bright-anatomy"), { recursive: true });
	for (const f of ["main.js", "manifest.json", "styles.css"]) await fs.writeFile(path.join(plugins, "bright-anatomy", f), "mine");
	await fs.writeFile(path.join(root, ".obsidian", "community-plugins.json"), '["calendar", "bright-anatomy"]');
	const asked: string[] = [];
	const out = await installAddons(v, (url) => { asked.push(url); return fake(url); });
	assert.deepEqual(out, { installed: ["bright-classes", "bright-career", "bright-markets"], failed: [] });
	assert.ok(asked.every((u) => /^https:\/\/github\.com\/RobinsonArgo\/Bright-(Classes|Career|Markets)\/releases\/latest\/download\/(main\.js|manifest\.json|styles\.css)$/.test(u)), asked.join("\n"));
	assert.equal(asked.length, 9);
	assert.equal(await fs.readFile(path.join(plugins, "bright-career", "main.js"), "utf8"), "bright-career main.js");
	assert.equal(await fs.readFile(path.join(plugins, "bright-anatomy", "main.js"), "utf8"), "mine", "one that is already there is left alone");
	assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, ".obsidian", "community-plugins.json"), "utf8")), ["calendar", "bright-anatomy", "bright-classes", "bright-career", "bright-markets"]);
	assert.deepEqual(await installAddons(v, () => { throw new Error("nothing left to download"); }), { installed: [], failed: [] });
});

test("add-ons: a failed or wrong download leaves nothing half-installed", async () => {
	const { root, vault: v } = await vault();
	const out = await installAddons(v, async (url) => {
		const { id, name } = file(url);
		if (id === "bright-career" && name === "styles.css") throw new Error("GitHub answered 404");
		if (id === "bright-markets" && name === "manifest.json") return Buffer.from('{"id":"something-else"}');
		return fake(url);
	});
	assert.deepEqual(out.installed, ["bright-classes", "bright-anatomy"]);
	assert.deepEqual(out.failed.map((f) => f.id), ["bright-career", "bright-markets"]);
	assert.deepEqual((await fs.readdir(path.join(root, ".obsidian", "plugins"))).sort(), ["bright-anatomy", "bright-classes"]);
	assert.deepEqual(JSON.parse(await fs.readFile(path.join(root, ".obsidian", "community-plugins.json"), "utf8")), ["bright-classes", "bright-anatomy"]);
});

test("watcher: a change in the vault's settings folder is reported as a settings change, other hidden folders are not", async () => {
	const { root, vault: v } = await vault();
	await fs.mkdir(path.join(root, ".git"));
	const w = new Watcher(v), seen: Change[] = [];
	w.on("change", (c) => seen.push(c));
	await w.start();
	// The system can take a moment to start watching a new folder, so write again until the change is seen.
	for (let i = 0; i < 20 && !seen.length; i++) {
		await fs.writeFile(path.join(root, ".git", "HEAD"), `x${i}`);
		await fs.writeFile(path.join(root, ".obsidian", "bookmarks.json"), `{ "n": ${i} }`);
		await new Promise((r) => setTimeout(r, 400));
	}
	await new Promise((r) => setTimeout(r, 300));
	w.stop();
	assert.ok(seen.length > 0, "the settings change was reported");
	assert.deepEqual([...new Set(seen.map((c) => JSON.stringify(c)))], [JSON.stringify({ type: "config", path: ".obsidian/bookmarks.json", kind: "file" })]);
});
