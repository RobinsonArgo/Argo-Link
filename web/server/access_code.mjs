#!/usr/bin/env node
// Checks an Argo-Link access code with Node. Works offline and needs nothing but Node. Argo-Link Web uses it, and
// the Windows installer when Node is already there.
// The same rules are in access/access_code.py (for Python), with the full explanation; change them together.
//
//   node access_code.mjs --check        exit 0 if this computer may use Argo-Link
//   node access_code.mjs --save CODE    check a code and remember it for this user
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

export const GRACE_DAYS = 7; // a code still works this long after its month ends
export const WARN_DAYS = 7; // how long before the end the student is told to ask for the next one
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // no I, L, O or U: they are easy to misread
const DAY = 864e5;

// Where this user's code is kept: never in the vault.
export function userDir() {
	if (process.platform === "win32") return path.join(process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"), "Argo-Link");
	return path.join(os.homedir(), ".argo-link");
}
const privateKeyFile = () => path.join(os.homedir(), ".argo-link", "code-key.pem");

// The public key: the kit's own when run from the kit, else the copy the installer put in the user folder.
// Null when there is none (no lock).
export function publicKey(files = [path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "access", "public-key.pem"), path.join(userDir(), "access", "public-key.pem")]) {
	for (const f of files) {
		try { const key = crypto.createPublicKey(fs.readFileSync(f, "utf8")); if (key.asymmetricKeyType === "ed25519") return key; } catch { /* try the next place */ }
	}
	return null;
}

export function encode(data) {
	let bits = "";
	for (const b of data) bits += b.toString(2).padStart(8, "0");
	bits += "0".repeat((5 - (bits.length % 5)) % 5);
	return (bits.match(/.{5}/g) ?? []).map((g) => ALPHABET[parseInt(g, 2)]).join("");
}
function decode(text) {
	let bits = "";
	for (const c of text) { const i = ALPHABET.indexOf(c); if (i < 0) return null; bits += i.toString(2).padStart(5, "0"); }
	return Buffer.from((bits.slice(0, bits.length - (bits.length % 8)).match(/.{8}/g) ?? []).map((g) => parseInt(g, 2)));
}
export const message = (month) => Buffer.from(`argo-link:${month}`);
const tidy = (code) => String(code).replace(/\s+/g, "").toUpperCase();

// { month, signature } from what was typed or pasted: any capitals, spaces or line breaks; O, I, L read as 0, 1, 1.
export function parse(code) {
	const m = /^ARGO-?(\d{4})-?(\d{2})-?([0-9A-Z-]+)$/.exec(tidy(code));
	if (!m) return null;
	const body = m[3].replace(/-/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
	const signature = decode(body);
	if (!signature || signature.length !== 64 || encode(signature) !== body || +m[2] < 1 || +m[2] > 12) return null; // one spelling per code
	return { month: `${m[1]}-${m[2]}`, signature };
}

// The moment a month's code stops working: 7 days into the next month (UTC).
export function expires(month) {
	const [y, mo] = month.split("-").map(Number);
	return new Date(Date.UTC(y, mo, 1) + GRACE_DAYS * DAY); // month is 1-12, so (y, mo) is the first of the next month
}

// { ok, month, expires, reason } for one code.
export function check(code, key, now = new Date()) {
	const parsed = parse(code);
	if (!parsed) return { ok: false, reason: tidy(code).startsWith("ARGO") ? "That code isn't right. Check it against the one you were given." : "That isn't an Argo-Link code. It starts with ARGO- and the month." };
	if (!crypto.verify(null, message(parsed.month), key, parsed.signature)) return { ok: false, reason: "That code isn't right. Check it against the one you were given." };
	const end = expires(parsed.month);
	if (now >= end) return { ok: false, month: parsed.month, reason: `That code was for ${parsed.month} and has run out. Ask for this month's code.` };
	return { ok: true, month: parsed.month, expires: end };
}

// True on the computer that holds the private key matching this public key.
export function isOwner(key) {
	try {
		const mine = crypto.createPublicKey(crypto.createPrivateKey(fs.readFileSync(privateKeyFile(), "utf8")));
		return mine.export({ type: "spki", format: "der" }).equals(key.export({ type: "spki", format: "der" }));
	} catch { return false; }
}

// May this computer use Argo-Link right now? { ok, owner, month, expires, daysLeft, warn, reason }
export function status({ now = new Date(), key = publicKey(), dir = userDir() } = {}) {
	if (!key) return { ok: true, owner: false, warn: false, reason: "This copy of Argo-Link has no lock." };
	if (isOwner(key)) return { ok: true, owner: true, warn: false };
	let saved;
	try { saved = fs.readFileSync(path.join(dir, "code"), "utf8").trim(); } catch { return { ok: false, owner: false, warn: false, reason: "Argo-Link needs this month's access code." }; }
	const out = check(saved, key, now);
	if (!out.ok) return { ...out, owner: false, warn: false };
	const left = out.expires.getTime() - now.getTime();
	return { ok: true, owner: false, month: out.month, expires: out.expires.toISOString(), daysLeft: Math.ceil(left / DAY), warn: left <= WARN_DAYS * DAY };
}

// Checks a code and, if it works, remembers it for this user. Returns check()'s answer.
export function save(code, { now = new Date(), key = publicKey(), dir = userDir() } = {}) {
	if (!key) return { ok: true };
	const out = check(code, key, now);
	if (out.ok) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "code"), tidy(code) + "\n"); }
	return out;
}

// Only when run as its own command (this file is also built into the Argo-Link Web server's main.mjs).
if (path.basename(process.argv[1] ?? "") === "access_code.mjs") {
	const [mode, code] = process.argv.slice(2);
	if (mode === "--save") {
		const out = save(code ?? "");
		console.log(out.ok ? (out.expires ? `Code accepted, good through ${out.expires.toISOString().slice(0, 10)}.` : "OK") : out.reason);
		process.exit(out.ok ? 0 : 1);
	}
	const st = status();
	if (!st.ok) console.log(st.reason);
	else if (st.warn) console.log(`Your access code runs out in ${st.daysLeft} day${st.daysLeft === 1 ? "" : "s"}. Ask for next month's code.`);
	process.exit(st.ok ? 0 : 1);
}
