// Starts the Bright add-ons that are installed and switched on in this vault. Each one is the very same main.js
// Obsidian runs, read from the vault's plugins folder; where it asks for "obsidian" it gets Argo-Link Web's own
// version of that toolkit. So an add-on update in Obsidian is an update here too.
// Other add-ons (ones that don't come with Argo-Link) start the same way, but only after the student says yes to
// each one on this computer; the server keeps that answer and checks it (server/extras.ts).
import type { App, PluginManifest } from "../obsidian-shim/app.ts";
import * as obsidian from "../obsidian-shim/index.ts";
import { ADDONS } from "./logic.ts";

interface Extra { id: string; name: string; programs: string[]; hash: string; approved: boolean }

async function post(url: string, data: unknown): Promise<any> {
	const res = await fetch(url, { method: "POST", body: JSON.stringify(data) });
	const out = await res.json().catch(() => null);
	if (!res.ok) throw new Error(out?.error ?? res.statusText);
	return out;
}

async function start(app: App, id: string, extra = false): Promise<void> {
	const a = app.vault.adapter, dir = `${app.vault.configDir}/plugins`;
	try {
		const manifest = JSON.parse(await a.read(`${dir}/${id}/manifest.json`)) as PluginManifest;
		const css = await a.read(`${dir}/${id}/styles.css`).catch(() => null);
		if (css !== null) document.head.createEl("style", { text: css, attr: { "data-addon-css": id } });
		const wrapped = (await import(`/api/plugin?id=${id}`)) as { default: (module: { exports: any }, exports: any, require: (name: string) => unknown) => void };
		const module = { exports: {} as any };
		wrapped.default(module, module.exports, (name) => {
			if (name === "obsidian") return obsidian;
			// An approved other add-on asks the server to run one of the programs its manifest names.
			if (name === "argo-link" && extra) return { run: (q: { program: string; args?: string[]; cwd?: string; timeout?: number }) => post("/api/extras/run", { ...q, id }) };
			throw new Error(`"${name}" only exists in the desktop app`);
		});
		await app.loadPlugin(module.exports.default ?? module.exports, manifest);
	} catch (e) {
		console.error(`Add-on ${id} failed to load`, e);
		new obsidian.Notice(`${id} couldn't load: ${e instanceof Error ? e.message : String(e)}`, 10000);
	}
}

class AskExtra extends obsidian.Modal {
	private x: Extra;
	private yes: () => void;
	constructor(app: App, x: Extra, yes: () => void) { super(app); this.x = x; this.yes = yes; }
	onOpen(): void {
		const x = this.x, c = this.contentEl;
		this.setTitle(`Turn on ${x.name} here?`);
		c.createEl("p", { text: `${x.name} is installed in this vault. It doesn't come with Argo-Link, so it starts here only if you say so.` });
		c.createEl("p", { text: `It will be able to read and change this vault${x.programs.length ? `, and to run these programs on this computer: ${x.programs.join(", ")}` : ""}. Say yes only if you put it here yourself, or got it from someone you trust.` });
		new obsidian.Setting(c)
			.addButton((b) => b.setButtonText("Not now").onClick(() => { localStorage.setItem(`argo-extra-no:${x.id}`, x.hash); this.close(); }))
			.addButton((b) => b.setButtonText("Turn on").setCta().onClick(() => { this.close(); this.yes(); }));
	}
	onClose(): void { this.contentEl.empty(); }
}

export async function loadAddons(app: App): Promise<void> {
	const a = app.vault.adapter, dir = `${app.vault.configDir}/plugins`;
	let on: string[] = [];
	try { on = JSON.parse(await a.read(`${app.vault.configDir}/community-plugins.json`)); } catch { /* no add-ons in this vault */ }
	for (const id of ADDONS.map((x) => x.id).filter((x) => on.includes(x))) {
		// Switched on but not downloaded yet (a new vault): the Setup screen offers to install it.
		if (await a.exists(`${dir}/${id}/main.js`)) await start(app, id);
	}
	const extras = (await fetch("/api/extras").then((r) => (r.ok ? r.json() : []), () => [])) as Extra[];
	const ask = (x: Extra) => new AskExtra(app, x, () => {
		void post("/api/extras/approve", { id: x.id, hash: x.hash }).then(() => start(app, x.id, true), (e) => new obsidian.Notice(String(e.message ?? e), 10000));
	}).open();
	for (const x of extras) {
		if (x.approved) { await start(app, x.id, true); continue; }
		// Asked once per version; after a "Not now", the command below asks again.
		if (localStorage.getItem(`argo-extra-no:${x.id}`) !== x.hash) ask(x);
		app.commands.addCommand({ id: `extras:ask-${x.id}`, name: `Turn on ${x.name}`, callback: () => { if (!app.plugins.plugins[x.id]) ask(x); } });
	}
}
