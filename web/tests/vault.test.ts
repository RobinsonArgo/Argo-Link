// File operations and the rule that nothing reaches outside the vault.
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { Vault, VaultError } from "../server/vault.ts";

async function setup() {
	const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "argo-web-")));
	const root = path.join(tmp, "vault");
	await fs.mkdir(path.join(root, "wiki"), { recursive: true });
	await fs.mkdir(path.join(root, ".obsidian"));
	await fs.writeFile(path.join(root, "Home.md"), "# Home\n");
	await fs.writeFile(path.join(root, "wiki", "Note.md"), "one\n");
	await fs.writeFile(path.join(root, ".obsidian", "app.json"), "{}");
	await fs.writeFile(path.join(tmp, "secret.txt"), "outside");
	return { tmp, root, vault: await Vault.open(root) };
}
const status = (n: number) => (e: unknown) => e instanceof VaultError && e.status === n;

test("lists visible files and folders, not hidden ones", async () => {
	const { vault } = await setup();
	assert.deepEqual((await vault.list()).map((e) => `${e.kind} ${e.path}`).sort(), ["file Home.md", "file wiki/Note.md", "folder wiki"]);
});

test("reads a file with its version, and a missing file is a 404", async () => {
	const { vault } = await setup();
	const f = await vault.read("wiki/Note.md");
	assert.equal(f.data.toString(), "one\n");
	assert.match(f.etag, /^"[0-9a-f]{32}"$/);
	await assert.rejects(vault.read("wiki/Nope.md"), status(404));
	await assert.rejects(vault.read("wiki"), status(400));
	assert.equal((await vault.read(".obsidian/app.json")).data.toString(), "{}");
});

test("writes a file, making folders as needed", async () => {
	const { vault, root } = await setup();
	const w = await vault.write("output/New/A.md", Buffer.from("hi"));
	assert.equal(await fs.readFile(path.join(root, "output/New/A.md"), "utf8"), "hi");
	assert.equal(w.etag, (await vault.read("output/New/A.md")).etag);
});

test("conflict: a write is refused when the file changed on disk since it was opened", async () => {
	const { vault, root } = await setup();
	const opened = await vault.read("wiki/Note.md");
	await fs.writeFile(path.join(root, "wiki/Note.md"), "changed in Obsidian\n");
	await assert.rejects(vault.write("wiki/Note.md", Buffer.from("mine"), { ifMatch: opened.etag }), status(412));
	assert.equal(await fs.readFile(path.join(root, "wiki/Note.md"), "utf8"), "changed in Obsidian\n");
	const now = await vault.read("wiki/Note.md");
	const saved = await vault.write("wiki/Note.md", Buffer.from("merged"), { ifMatch: now.etag });
	await vault.write("wiki/Note.md", Buffer.from("again"), { ifMatch: saved.etag });
	assert.equal(await fs.readFile(path.join(root, "wiki/Note.md"), "utf8"), "again");
});

test("conflict: a file deleted on disk, and a new file that already exists", async () => {
	const { vault, root } = await setup();
	const opened = await vault.read("wiki/Note.md");
	await fs.rm(path.join(root, "wiki/Note.md"));
	await assert.rejects(vault.write("wiki/Note.md", Buffer.from("mine"), { ifMatch: opened.etag }), status(412));
	await assert.rejects(vault.write("Home.md", Buffer.from("x"), { ifNew: true }), status(412));
	await vault.write("Fresh.md", Buffer.from("x"), { ifNew: true });
});

test("the same text written by someone else is not a conflict", async () => {
	const { vault, root } = await setup();
	const opened = await vault.read("wiki/Note.md");
	await fs.writeFile(path.join(root, "wiki/Note.md"), "one\n");
	await vault.write("wiki/Note.md", Buffer.from("two\n"), { ifMatch: opened.etag });
});

test("renames and moves, and won't replace an existing file", async () => {
	const { vault, root } = await setup();
	await vault.rename("wiki/Note.md", "wiki/Deep/Renamed.md");
	assert.equal(await fs.readFile(path.join(root, "wiki/Deep/Renamed.md"), "utf8"), "one\n");
	await assert.rejects(vault.rename("wiki/Deep/Renamed.md", "Home.md"), status(409));
	await assert.rejects(vault.rename("wiki/Gone.md", "X.md"), status(404));
	await vault.rename("Home.md", "home.md");
	assert.ok((await fs.readdir(root)).includes("home.md"));
});

test("deleting moves the file to .trash and keeps an earlier trashed copy", async () => {
	const { vault, root } = await setup();
	assert.equal(await vault.remove("wiki/Note.md"), ".trash/wiki/Note.md");
	await vault.write("wiki/Note.md", Buffer.from("second"));
	const again = await vault.remove("wiki/Note.md");
	assert.notEqual(again, ".trash/wiki/Note.md");
	assert.equal(await fs.readFile(path.join(root, ".trash/wiki/Note.md"), "utf8"), "one\n");
	assert.equal(await fs.readFile(path.join(root, again), "utf8"), "second");
	await assert.rejects(vault.remove("wiki/Note.md"), status(404));
});

test("refuses every path outside the vault", async () => {
	const { vault, tmp } = await setup();
	const outside = path.join(tmp, "secret.txt");
	for (const p of ["../secret.txt", "wiki/../../secret.txt", outside, "wiki/\0.md", "../vault-other/x.md"]) {
		await assert.rejects(vault.read(p), (e) => e instanceof VaultError && [400, 403].includes(e.status), p);
		await assert.rejects(vault.write(p, Buffer.from("x")), VaultError, p);
		await assert.rejects(vault.remove(p), VaultError, p);
		await assert.rejects(vault.rename("Home.md", p), VaultError, p);
		await assert.rejects(vault.rename(p, "Stolen.md"), VaultError, p);
		await assert.rejects(vault.mkdir(p), VaultError, p);
	}
	assert.equal(await fs.readFile(outside, "utf8"), "outside");
	assert.deepEqual(await fs.readdir(tmp), ["secret.txt", "vault"]);
});

test("refuses symlinks that lead outside, and leaves them out of the list", async () => {
	const { vault, root, tmp } = await setup();
	await fs.mkdir(path.join(tmp, "elsewhere"));
	await fs.symlink(path.join(tmp, "secret.txt"), path.join(root, "link.md"));
	await fs.symlink(path.join(tmp, "elsewhere"), path.join(root, "linkdir"));
	await fs.symlink(path.join(tmp, "not-there-yet.md"), path.join(root, "dangling.md"));
	await assert.rejects(vault.read("link.md"), status(403));
	await assert.rejects(vault.write("link.md", Buffer.from("x")), status(403));
	await assert.rejects(vault.write("linkdir/new.md", Buffer.from("x")), status(403));
	await assert.rejects(vault.write("linkdir/deep/er/new.md", Buffer.from("x")), status(403));
	await assert.rejects(vault.write("dangling.md", Buffer.from("x")), status(403));
	await assert.rejects(vault.rename("Home.md", "linkdir/Home.md"), status(403));
	await assert.rejects(vault.mkdir("linkdir/sub"), status(403));
	assert.equal(await fs.readFile(path.join(tmp, "secret.txt"), "utf8"), "outside");
	assert.deepEqual(await fs.readdir(path.join(tmp, "elsewhere")), []);
	assert.deepEqual((await fs.readdir(tmp)).sort(), ["elsewhere", "secret.txt", "vault"]);
	assert.ok(!(await vault.list()).some((e) => e.path.startsWith("link") || e.path.startsWith("dangling")));
});

test("a symlink that stays inside the vault works", async () => {
	const { vault, root } = await setup();
	await fs.symlink(path.join(root, "wiki", "Note.md"), path.join(root, "alias.md"));
	assert.equal((await vault.read("alias.md")).data.toString(), "one\n");
});

test("the vault folder itself can't be written, renamed or deleted", async () => {
	const { vault } = await setup();
	for (const p of ["", ".", "wiki/.."]) {
		await assert.rejects(vault.write(p, Buffer.from("x")), status(400));
		await assert.rejects(vault.remove(p), status(400));
		await assert.rejects(vault.rename(p, "x"), status(400));
	}
});
