// Other add-ons: which ones may join, the student's yes, and what an approved one may run.
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../server/main.ts";

let tmp: string, root: string, base: string, server: http.Server;
const plugins = () => path.join(root, ".obsidian", "plugins");
const get = async (url: string) => { const r = await fetch(base + url); return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : await r.text() }; };
const post = async (url: string, data: unknown) => { const r = await fetch(base + url, { method: "POST", body: JSON.stringify(data) }); return { status: r.status, body: await r.json() }; };
async function addon(id: string, manifest: object, code = "module.exports = class {};") {
	await fs.mkdir(path.join(plugins(), id), { recursive: true });
	await fs.writeFile(path.join(plugins(), id, "manifest.json"), JSON.stringify({ id, name: id, version: "1.0.0", ...manifest }));
	await fs.writeFile(path.join(plugins(), id, "main.js"), code);
}

before(async () => {
	tmp = await fs.mkdtemp(path.join(os.tmpdir(), "argo-extras-"));
	root = path.join(tmp, "vault");
	process.env.ARGO_LINK_ADDONS = path.join(tmp, "home", "addons.json");
	await fs.mkdir(plugins(), { recursive: true });
	await addon("club-list", { argoLinkWeb: { programs: ["node", "bad name; rm"] } });
	await addon("switched-off", { argoLinkWeb: {} });
	await addon("plain-plugin", {});
	await addon("bright-career", { argoLinkWeb: { programs: ["node"] } });
	await fs.writeFile(path.join(root, ".obsidian", "community-plugins.json"), JSON.stringify(["club-list", "plain-plugin", "bright-career", "../escape"]));
	server = (await createApp(root)).server;
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	root = (await get("/api/info")).body.root; // the real path, as the server keys its answers
});
after(async () => { server.close(); delete process.env.ARGO_LINK_ADDONS; await fs.rm(tmp, { recursive: true, force: true }); });

test("only a switched-on add-on that asks is listed, and it starts unapproved", async () => {
	const { body } = await get("/api/extras");
	assert.deepEqual(body.map((x: any) => [x.id, x.programs, x.approved]), [["club-list", ["node"], false]]);
	assert.equal((await get("/api/plugin?id=club-list")).status, 404);
	assert.equal((await post("/api/extras/run", { id: "club-list", program: "node", args: ["-e", "1"] })).status, 403);
});

test("the student's yes is for this exact code, and is kept outside the vault", async () => {
	const [x] = (await get("/api/extras")).body;
	assert.equal((await post("/api/extras/approve", { id: "club-list", hash: "0".repeat(64) })).status, 409);
	assert.equal((await post("/api/extras/approve", { id: "plain-plugin", hash: x.hash })).status, 409);
	assert.equal((await post("/api/extras/approve", { id: "club-list", hash: x.hash })).status, 200);
	assert.equal(JSON.parse(await fs.readFile(process.env.ARGO_LINK_ADDONS!, "utf8"))[root]["club-list"], x.hash);
	assert.deepEqual(await fs.readdir(path.join(plugins(), "club-list")), ["main.js", "manifest.json"]);
	const served = await get("/api/plugin?id=club-list");
	assert.equal(served.status, 200);
	assert.match(served.body as string, /module\.exports = class/);
});

test("an approved add-on runs only the programs its manifest names", async () => {
	const ran = await post("/api/extras/run", { id: "club-list", program: "node", args: ["-e", "console.log(process.cwd() === process.argv[1])", root] });
	assert.deepEqual([ran.status, ran.body.code, ran.body.out.trim()], [200, 0, "true"]);
	const failed = await post("/api/extras/run", { id: "club-list", program: "node", args: ["-e", "process.exit(3)"] });
	assert.equal(failed.body.code, 3);
	for (const program of ["sh", "/bin/sh", "bad name; rm"]) assert.equal((await post("/api/extras/run", { id: "club-list", program, args: [] })).status, 403, program);
	assert.equal((await post("/api/extras/run", { id: "club-list", program: "node", cwd: path.join(tmp, "nowhere") })).status, 404);
	assert.equal((await post("/api/extras/run", { id: "bright-career", program: "node", args: [] })).status, 403);
});

test("a changed add-on has to be approved again", async () => {
	await addon("club-list", { argoLinkWeb: { programs: ["node"] } }, "module.exports = class { changed() {} };");
	assert.equal((await get("/api/extras")).body[0].approved, false);
	assert.equal((await get("/api/plugin?id=club-list")).status, 404);
	assert.equal((await post("/api/extras/run", { id: "club-list", program: "node", args: ["-e", "1"] })).status, 403);
});
