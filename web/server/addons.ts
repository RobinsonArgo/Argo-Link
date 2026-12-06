// Installs the Bright add-ons into the vault's plugins folder, the way Obsidian does: the three files of each
// add-on's latest release on GitHub. Nothing else is ever downloaded, and the page can't choose the address.
import type { Vault } from "./vault.ts";

export const ADDON_REPOS: Record<string, string> = {
	"bright-classes": "RobinsonArgo/Bright-Classes",
	"bright-career": "RobinsonArgo/Bright-Career",
	"bright-markets": "RobinsonArgo/Bright-Markets",
	"bright-anatomy": "RobinsonArgo/Bright-Anatomy",
};
const FILES = ["main.js", "manifest.json", "styles.css"];
const PLUGINS = ".obsidian/plugins", SWITCHED_ON = ".obsidian/community-plugins.json";

export type Get = (url: string) => Promise<Buffer>;

async function download(url: string): Promise<Buffer> {
	const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
	// GitHub hands a release file over from its own storage address.
	if (!/(^|\.)(github\.com|githubusercontent\.com)$/.test(new URL(res.url).hostname)) throw new Error("The download left GitHub");
	if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
	const data = Buffer.from(await res.arrayBuffer());
	if (data.length > 30e6) throw new Error("The file is far bigger than an add-on should be");
	return data;
}

export async function installAddons(vault: Vault, get: Get = download): Promise<{ installed: string[]; failed: { id: string; error: string }[] }> {
	const has = (rel: string) => vault.stat(rel).then(() => true, () => false);
	const installed: string[] = [], failed: { id: string; error: string }[] = [];
	for (const [id, repo] of Object.entries(ADDON_REPOS)) {
		const dir = `${PLUGINS}/${id}`;
		if ((await Promise.all(FILES.map((f) => has(`${dir}/${f}`)))).every(Boolean)) continue;
		try {
			// All three first, so a download that fails halfway leaves nothing half-installed.
			const got = await Promise.all(FILES.map((f) => get(`https://github.com/${repo}/releases/latest/download/${f}`)));
			if (JSON.parse(got[1].toString()).id !== id) throw new Error("That release is for a different add-on");
			for (const [i, f] of FILES.entries()) await vault.write(`${dir}/${f}`, got[i]);
			installed.push(id);
		} catch (e) {
			failed.push({ id, error: e instanceof Error ? e.message : String(e) });
		}
	}
	// Switch on every add-on that is there, keeping whatever else the vault has switched on.
	let on: string[] = [];
	try { on = JSON.parse((await vault.read(SWITCHED_ON)).data.toString()); } catch { /* no list yet */ }
	const add: string[] = [];
	for (const id of Object.keys(ADDON_REPOS)) if (!on.includes(id) && (await has(`${PLUGINS}/${id}/main.js`))) add.push(id);
	if (add.length) await vault.write(SWITCHED_ON, Buffer.from(JSON.stringify([...on, ...add], null, 2) + "\n"));
	return { installed, failed };
}
