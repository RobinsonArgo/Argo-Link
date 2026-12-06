// Every file operation on the vault goes through here, so nothing can reach outside the vault folder.
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";

export class VaultError extends Error {
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

export interface Entry {
	path: string;
	kind: "file" | "folder";
	mtime: number;
	size: number;
}

const code = (e: unknown) => (e as NodeJS.ErrnoException).code;
const missing = (e: unknown) => code(e) === "ENOENT" || code(e) === "ENOTDIR";
export const etagOf = (data: Buffer) => `"${createHash("sha256").update(data).digest("hex").slice(0, 32)}"`;
// Hidden names (.obsidian, .git, .trash, .claude) stay out of the file list and the watcher, as in Obsidian.
export const hidden = (rel: string) => rel.split("/").some((part) => part.startsWith(".")) || rel.split("/").includes("node_modules");

export class Vault {
	root: string;

	private constructor(root: string) {
		this.root = root;
	}

	static async open(dir: string): Promise<Vault> {
		return new Vault(await fs.realpath(dir));
	}

	private inside(real: string): boolean {
		return real === this.root || real.startsWith(this.root + path.sep);
	}

	// Turns a vault path ("wiki/Note.md") into a real one. Refuses "..", absolute paths and symlinks that lead outside.
	async resolve(rel: string): Promise<string> {
		if (typeof rel !== "string" || rel.includes("\0")) throw new VaultError(400, "Bad path");
		const abs = path.resolve(this.root, rel);
		if (!this.inside(abs)) throw new VaultError(403, "That path is outside the vault");
		const rest: string[] = [];
		let at = abs;
		for (;;) {
			const there = await fs.lstat(at).then(() => true, (e) => { if (missing(e)) return false; throw e; });
			if (there) {
				// A symlink whose target is gone still counts: writing "through" it would create the target.
				const real = await fs.realpath(at).catch(() => null);
				if (!real || !this.inside(real)) throw new VaultError(403, "That path is outside the vault");
				return path.join(real, ...rest);
			}
			rest.unshift(path.basename(at));
			at = path.dirname(at);
		}
	}

	private async notRoot(rel: string): Promise<string> {
		const abs = await this.resolve(rel);
		if (abs === this.root) throw new VaultError(400, "That is the vault folder itself");
		return abs;
	}

	// Every visible file and folder under a folder. Symlinks are left out.
	async list(rel = ""): Promise<Entry[]> {
		const out: Entry[] = [];
		const walk = async (dir: string, prefix: string) => {
			for (const d of await fs.readdir(dir, { withFileTypes: true })) {
				const p = prefix + d.name;
				if (hidden(d.name) || !(d.isFile() || d.isDirectory())) continue;
				const st = await fs.stat(path.join(dir, d.name));
				out.push({ path: p, kind: d.isDirectory() ? "folder" : "file", mtime: st.mtimeMs, size: st.size });
				if (d.isDirectory()) await walk(path.join(dir, d.name), p + "/");
			}
		};
		await walk(await this.resolve(rel), rel ? rel + "/" : "");
		return out;
	}

	// Every note's text in one answer, so the app can build its link index and search without 800 requests.
	async notes(): Promise<(Entry & { text: string; etag: string })[]> {
		const md = (await this.list()).filter((e) => e.kind === "file" && e.path.toLowerCase().endsWith(".md"));
		return Promise.all(md.map(async (e) => {
			const data = await fs.readFile(path.join(this.root, e.path));
			return { ...e, text: data.toString("utf8"), etag: etagOf(data) };
		}));
	}

	// One file or folder, hidden ones included (the add-ons keep their settings under the vault's config folder).
	async stat(rel: string): Promise<Entry> {
		const st = await fs.stat(await this.resolve(rel)).catch((e) => { if (missing(e)) throw new VaultError(404, "No such file"); throw e; });
		return { path: rel, kind: st.isDirectory() ? "folder" : "file", mtime: st.mtimeMs, size: st.size };
	}

	// What is directly inside one folder, hidden names included.
	async dir(rel: string): Promise<{ files: string[]; folders: string[] }> {
		const abs = await this.resolve(rel);
		const all = await fs.readdir(abs, { withFileTypes: true }).catch((e) => { if (missing(e)) throw new VaultError(404, "No such folder"); throw e; });
		const at = (name: string) => (rel ? `${rel.replace(/\/+$/, "")}/${name}` : name);
		return { files: all.filter((d) => d.isFile()).map((d) => at(d.name)), folders: all.filter((d) => d.isDirectory()).map((d) => at(d.name)) };
	}

	async read(rel: string): Promise<{ data: Buffer; etag: string; mtime: number }> {
		const abs = await this.resolve(rel);
		try {
			const data = await fs.readFile(abs);
			return { data, etag: etagOf(data), mtime: (await fs.stat(abs)).mtimeMs };
		} catch (e) {
			if (missing(e)) throw new VaultError(404, "No such file");
			if (code(e) === "EISDIR") throw new VaultError(400, "That is a folder");
			throw e;
		}
	}

	// ifMatch: write only if the file on disk still has this version (the one the editor opened).
	// ifNew: write only if there is no file yet. With neither, the write replaces whatever is there.
	async write(rel: string, data: Buffer, opts: { ifMatch?: string; ifNew?: boolean } = {}): Promise<{ etag: string; mtime: number }> {
		const abs = await this.notRoot(rel);
		if (opts.ifMatch || opts.ifNew) {
			const now = await fs.readFile(abs).then(etagOf, (e) => { if (missing(e)) return null; throw e; });
			if (opts.ifNew ? now !== null : now !== opts.ifMatch) {
				throw new VaultError(412, now === null ? "The file was deleted on disk" : opts.ifNew ? "A file with that name already exists" : "The file changed on disk since it was opened");
			}
		}
		await fs.mkdir(path.dirname(abs), { recursive: true });
		await fs.writeFile(abs, data);
		return { etag: etagOf(data), mtime: (await fs.stat(abs)).mtimeMs };
	}

	async mkdir(rel: string): Promise<void> {
		await fs.mkdir(await this.notRoot(rel), { recursive: true });
	}

	async rename(from: string, to: string): Promise<void> {
		const a = await this.notRoot(from);
		await this.notRoot(to);
		// Resolve the destination's folder and keep the new name as typed: resolving the whole path would turn
		// "home.md" back into the existing "Home.md" on Mac and Windows.
		const typed = path.resolve(this.root, to);
		const b = path.join(await this.resolve(path.relative(this.root, path.dirname(typed))), path.basename(typed));
		if (!(await fs.lstat(a).catch(() => null))) throw new VaultError(404, "No such file");
		// A change of capitals only ("note.md" to "Note.md") is the same file on Mac and Windows, so it's allowed.
		if (a.toLowerCase() !== b.toLowerCase() && (await fs.lstat(b).catch(() => null))) throw new VaultError(409, "Something with that name already exists");
		await fs.mkdir(path.dirname(b), { recursive: true });
		await fs.rename(a, b);
	}

	// Deleting moves the file into the vault's .trash folder (Obsidian's own convention), so it can be put back.
	async remove(rel: string): Promise<string> {
		const abs = await this.notRoot(rel);
		if (!(await fs.lstat(abs).catch(() => null))) throw new VaultError(404, "No such file");
		const name = path.relative(this.root, abs);
		let dest = path.join(this.root, ".trash", name);
		if (await fs.lstat(dest).catch(() => null)) {
			const ext = path.extname(dest);
			dest = `${dest.slice(0, dest.length - ext.length)} ${Date.now()}${ext}`;
		}
		await fs.mkdir(path.dirname(dest), { recursive: true });
		await fs.rename(abs, dest);
		return path.relative(this.root, dest).split(path.sep).join("/");
	}
}
