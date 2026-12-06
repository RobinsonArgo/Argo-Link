// Starts the Bright add-ons that are installed and switched on in this vault. Each one is the very same main.js
// Obsidian runs, read from the vault's plugins folder; where it asks for "obsidian" it gets Argo-Link Web's own
// version of that toolkit. So an add-on update in Obsidian is an update here too.
import type { App, PluginManifest } from "../obsidian-shim/app.ts";
import * as obsidian from "../obsidian-shim/index.ts";
import { ADDONS } from "./logic.ts";

export async function loadAddons(app: App): Promise<void> {
	const a = app.vault.adapter, dir = `${app.vault.configDir}/plugins`;
	let on: string[] = [];
	try { on = JSON.parse(await a.read(`${app.vault.configDir}/community-plugins.json`)); } catch { /* no add-ons in this vault */ }
	for (const id of ADDONS.map((x) => x.id).filter((x) => on.includes(x))) {
		// Switched on but not downloaded yet (a new vault): the Setup screen offers to install it.
		if (!(await a.exists(`${dir}/${id}/main.js`))) continue;
		try {
			const manifest = JSON.parse(await a.read(`${dir}/${id}/manifest.json`)) as PluginManifest;
			const css = await a.read(`${dir}/${id}/styles.css`).catch(() => null);
			if (css !== null) document.head.createEl("style", { text: css, attr: { "data-addon-css": id } });
			const wrapped = (await import(`/api/plugin?id=${id}`)) as { default: (module: { exports: any }, exports: any, require: (name: string) => unknown) => void };
			const module = { exports: {} as any };
			wrapped.default(module, module.exports, (name) => {
				if (name === "obsidian") return obsidian;
				throw new Error(`"${name}" only exists in the desktop app`);
			});
			await app.loadPlugin(module.exports.default ?? module.exports, manifest);
		} catch (e) {
			console.error(`Add-on ${id} failed to load`, e);
			new obsidian.Notice(`${id} couldn't load: ${e instanceof Error ? e.message : String(e)}`, 10000);
		}
	}
}
