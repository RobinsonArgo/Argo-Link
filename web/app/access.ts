// The monthly access code: the screen that asks for it before the vault opens, and the reminder to ask for the
// next one. The server does the checking (offline, against the kit's public key) and keeps the code in the
// student's user folder, not the vault.
import type { App } from "../obsidian-shim/app.ts";
import { Modal, Notice } from "../obsidian-shim/ui.ts";

export interface Access { ok: boolean; owner?: boolean; warn?: boolean; daysLeft?: number; month?: string; reason?: string }

export async function getAccess(): Promise<Access> {
	const r = await fetch("/api/access").catch(() => null);
	return r?.ok ? ((await r.json()) as Access) : { ok: true }; // a server from before access codes has no lock
}
async function sendCode(code: string): Promise<{ access?: Access; error?: string }> {
	const r = await fetch("/api/access", { method: "POST", body: JSON.stringify({ code }) });
	const out = await r.json().catch(() => ({}));
	return r.ok ? { access: out as Access } : { error: (out as { error?: string }).error ?? "That code didn't work." };
}

// The box to paste a code into. Calls done() once a code is accepted.
function codeForm(into: HTMLElement, button: string, done: (a: Access) => void): HTMLTextAreaElement {
	const box = into.createEl("textarea", { cls: "access-code", attr: { rows: "4", spellcheck: "false", placeholder: "123 456   or   ARGO-2027-01-XXXXX-…", "aria-label": "Access code" } });
	const error = into.createDiv({ cls: "access-error" });
	const go = into.createEl("button", { text: button, cls: "mod-cta" });
	const send = async () => {
		if (!box.value.trim()) return;
		go.disabled = true;
		const out = await sendCode(box.value).catch(() => ({ error: "Couldn't reach Argo-Link Web on this computer." }) as { access?: Access; error?: string });
		go.disabled = false;
		if (out.access?.ok) done(out.access);
		else error.setText(out.error ?? out.access?.reason ?? "That code didn't work.");
	};
	go.addEventListener("click", () => void send());
	box.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void send(); } });
	return box;
}

// Shown instead of the app until a code is accepted.
export function codeScreen(first: Access): Promise<Access> {
	return new Promise((done) => {
		const screen = document.body.createDiv({ cls: "access-screen" });
		const card = screen.createDiv({ cls: "access-card" });
		card.createEl("h1", { text: "Argo-Link" });
		card.createEl("p", { text: first.reason ?? "Argo-Link needs an access code." });
		card.createEl("p", { cls: "access-note", text: "Type the 6-digit code, or paste the long one that starts with ARGO-. It's checked on this computer and kept in your user folder, not in your notes. It opens Argo-Link for the month and one week more." });
		codeForm(card, "Unlock", (a) => { screen.remove(); done(a); }).focus();
	});
}

// Once the app is open: a way to enter the next code, and a reminder in the last week.
export function accessReminder(app: App, access: Access): void {
	const item = app.statusBarEl.createDiv({ cls: "status-bar-item mod-clickable access-reminder" });
	const enter = () => {
		const m = new Modal(app);
		m.setTitle("Enter an access code");
		m.contentEl.createEl("p", { text: "Enter your new code here: 6 digits, or the long one that starts with ARGO-. The one you have keeps working until it runs out." });
		codeForm(m.contentEl, "Save code", (a) => { m.close(); show(a); new Notice(a.month === "forever" ? "Code accepted. It doesn't run out." : `Code accepted for ${a.month}.`); }).focus();
		m.open();
	};
	const show = (a: Access) => {
		item.setText(a.warn ? `Ask for next month's code · ${a.daysLeft} day${a.daysLeft === 1 ? "" : "s"} left` : "");
		item.toggle(!!a.warn);
	};
	item.addEventListener("click", enter);
	show(access);
	if (access.warn) new Notice(`Your access code runs out in ${access.daysLeft} day${access.daysLeft === 1 ? "" : "s"}. Ask for next month's code, then click the reminder at the bottom to enter it.`, 12000);
	if (!access.owner) app.commands.addCommand({ id: "app:access-code", name: "Enter an access code", callback: enter });
}
