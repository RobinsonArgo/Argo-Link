// The monthly access code: which codes work and when, and the server staying shut until one is saved.
import assert from "node:assert/strict";
import * as crypto from "node:crypto";
import * as fs from "node:fs/promises";
import type { AddressInfo } from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import * as access from "../server/access_code.mjs";
import { createApp, type Gate } from "../server/main.ts";

const pair = () => crypto.generateKeyPairSync("ed25519");
const codeFor = (key: crypto.KeyObject, month: string) => `ARGO-${month}-${access.encode(crypto.sign(null, access.message(month), key)).match(/.{1,5}/g)!.join("-")}`;
const at = (iso: string) => new Date(iso);
const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), "argo-access-"));
const { publicKey: PUB, privateKey: PRIV } = pair();

test("a code works for its month and 7 days more", () => {
	const dec = codeFor(PRIV, "2026-12"), nov = codeFor(PRIV, "2026-11");
	assert.match(dec, /^ARGO-2026-12(-[0-9A-HJKMNP-TV-Z]{5}){20}-[0-9A-HJKMNP-TV-Z]{3}$/);
	assert.equal(access.check(dec, PUB, at("2026-12-15T12:00:00Z")).ok, true);
	assert.equal(access.check(dec, PUB, at("2026-12-01T00:00:00Z")).month, "2026-12");
	assert.equal(access.check(nov, PUB, at("2026-12-07T23:59:59Z")).ok, true, "last month's code, inside the 7 days");
	const late = access.check(nov, PUB, at("2026-12-08T00:00:00Z"));
	assert.equal(late.ok, false, "last month's code, after the 7 days");
	assert.match(late.reason!, /run out/);
	assert.equal(access.check(codeFor(PRIV, "2027-01"), PUB, at("2026-12-26T00:00:00Z")).ok, true, "next month's code can be entered early");
	assert.equal(access.expires("2026-12").toISOString(), "2027-01-08T00:00:00.000Z", "December rolls into the next year");
});

test("a changed code, another month's signature, or someone else's key all fail", () => {
	const good = codeFor(PRIV, "2026-12"), now = at("2026-12-15T12:00:00Z");
	for (const i of [13, 40, good.length - 1]) {
		const swapped = good.slice(0, i) + (good[i] === "7" ? "8" : "7") + good.slice(i + 1);
		assert.equal(access.check(swapped, PUB, now).ok, false, `character ${i} changed`);
	}
	assert.equal(access.check(good.replace("2026-12", "2027-01"), PUB, now).ok, false, "the month can't be edited");
	assert.equal(access.check(codeFor(pair().privateKey, "2026-12"), PUB, now).ok, false, "signed by a different key");
	for (const junk of ["", "hello", "ARGO-2026-12", "ARGO-2026-13-" + "0".repeat(103)]) assert.equal(access.check(junk, PUB, now).ok, false, junk);
	assert.equal(access.check(` ${good.toLowerCase().replace(/-/g, " - ")}\n`, PUB, now).ok, true, "pasted with spaces, in small letters");
});

test("a permanent code never runs out, and can't be forged from a monthly one", async () => {
	const forever = (key: crypto.KeyObject, n: string) => `ARGO-FOREVER-${n}-${access.encode(crypto.sign(null, access.message(`forever:${n}`), key)).match(/.{1,5}/g)!.join("-")}`;
	const code = forever(PRIV, "0007"), later = at("2040-01-01T00:00:00Z");
	assert.equal(access.check(code, PUB, later).ok, true);
	assert.equal(access.check(code.replace("-0007-", "-0008-"), PUB, later).ok, false, "its number can't be edited");
	assert.equal(access.check(forever(pair().privateKey, "0007"), PUB, later).ok, false, "signed by a different key");
	assert.equal(access.check(codeFor(PRIV, "2026-12").replace("ARGO-2026-12-", "ARGO-FOREVER-2026-"), PUB, at("2026-12-15T00:00:00Z")).ok, false);
	const dir = await tmp(), home = process.env.HOME;
	process.env.HOME = await tmp();
	try {
		assert.equal(access.save(code, { key: PUB, dir, now: later }).ok, true);
		assert.deepEqual(access.status({ key: PUB, dir, now: later }), { ok: true, owner: false, month: "forever", warn: false });
	} finally { process.env.HOME = home; }
});

test("locked without a code, open with one, and a warning in the last week", async () => {
	const dir = await tmp(), home = process.env.HOME;
	process.env.HOME = await tmp(); // a user folder with no private key in it
	try {
		const opts = { key: PUB, dir, now: at("2026-12-15T12:00:00Z") };
		assert.deepEqual(access.status(opts), { ok: false, owner: false, warn: false, reason: "Argo-Link needs an access code." });
		assert.equal(access.save("ARGO-2026-12-NOPE", opts).ok, false);
		assert.equal(access.status(opts).ok, false, "a code that doesn't work isn't kept");
		assert.equal(access.save(codeFor(PRIV, "2026-12").toLowerCase(), opts).ok, true);
		assert.equal((await fs.readFile(path.join(dir, "code"), "utf8")).trim(), codeFor(PRIV, "2026-12"));
		const mid = access.status(opts);
		assert.deepEqual([mid.ok, mid.owner, mid.warn, mid.month, mid.daysLeft], [true, false, false, "2026-12", 24]);
		const last = access.status({ ...opts, now: at("2027-01-02T00:00:00Z") });
		assert.deepEqual([last.ok, last.warn, last.daysLeft], [true, true, 6]);
		assert.equal(access.status({ ...opts, now: at("2027-01-08T00:00:01Z") }).ok, false);
		assert.equal(access.status({ ...opts, key: null }).ok, true, "a kit with no public key has no lock");
	} finally { process.env.HOME = home; }
});

test("the computer that holds the matching private key never needs a code", async () => {
	const home = process.env.HOME, fake = await tmp(), dir = await tmp();
	process.env.HOME = fake;
	try {
		await fs.mkdir(path.join(fake, ".argo-link"));
		const file = path.join(fake, ".argo-link", "code-key.pem");
		await fs.writeFile(file, "");
		assert.equal(access.status({ key: PUB, dir }).ok, false, "an empty file by that name isn't a key");
		await fs.writeFile(file, pair().privateKey.export({ type: "pkcs8", format: "pem" }));
		assert.equal(access.status({ key: PUB, dir }).ok, false, "someone else's private key doesn't unlock it");
		await fs.writeFile(file, PRIV.export({ type: "pkcs8", format: "pem" }));
		assert.deepEqual(access.status({ key: PUB, dir }), { ok: true, owner: true, warn: false });
	} finally { process.env.HOME = home; }
});

test("server: nothing but the code screen until a code is saved", async () => {
	const root = path.join(await fs.realpath(await tmp()), "vault"), dir = await tmp();
	await fs.mkdir(root);
	await fs.writeFile(path.join(root, "Secret.md"), "my notes");
	const home = process.env.HOME;
	process.env.HOME = await tmp();
	const gate: Gate = { status: () => access.status({ key: PUB, dir }), save: (code) => access.save(code, { key: PUB, dir }) };
	const { server } = await createApp(root, gate);
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	try {
		assert.equal((await fetch(base + "/")).status, 200, "the page itself loads, so it can ask for the code");
		assert.equal((await (await fetch(base + "/api/access")).json()).ok, false);
		for (const [method, url] of [["GET", "/api/tree"], ["GET", "/api/notes"], ["GET", "/api/file?path=Secret.md"], ["PUT", "/api/file?path=New.md"], ["GET", "/api/term"], ["POST", "/api/term/start"], ["POST", "/api/fetch"], ["POST", "/api/addons/install"], ["GET", "/api/events"]]) {
			const r = await fetch(base + url, { method, body: method === "GET" ? undefined : "{}" });
			assert.equal(r.status, 403, `${method} ${url}`);
			assert.equal((await r.json()).locked, true);
		}
		const bad = await fetch(base + "/api/access", { method: "POST", body: JSON.stringify({ code: codeFor(pair().privateKey, new Date().toISOString().slice(0, 7)) }) });
		assert.equal(bad.status, 400);
		assert.equal((await fetch(base + "/api/tree")).status, 403);
		const good = await fetch(base + "/api/access", { method: "POST", body: JSON.stringify({ code: codeFor(PRIV, new Date().toISOString().slice(0, 7)) }) });
		assert.equal(good.status, 200);
		assert.equal((await good.json()).ok, true);
		assert.equal(await (await fetch(base + "/api/file?path=Secret.md")).text(), "my notes");
	} finally {
		process.env.HOME = home;
		await new Promise((r) => server.close(r));
	}
});
