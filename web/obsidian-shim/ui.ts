// Obsidian's small UI pieces, as plain DOM with the same class names: Notice, Modal, Setting and its controls, Menu.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { App } from "./app.ts";
import { setIcon } from "./icons.ts";

export class Notice {
	noticeEl: HTMLElement;
	messageEl: HTMLElement;
	private timer = 0;
	constructor(message: string | DocumentFragment, duration = 5000) {
		const holder = document.querySelector(".notice-container") ?? document.body.createDiv({ cls: "notice-container" });
		this.noticeEl = holder.createDiv({ cls: "notice" });
		this.messageEl = this.noticeEl.createDiv({ cls: "notice-message" });
		this.setMessage(message);
		this.noticeEl.addEventListener("click", () => this.hide());
		if (duration > 0) this.timer = window.setTimeout(() => this.hide(), duration);
	}
	setMessage(message: string | DocumentFragment): this { this.messageEl.setText(message); return this; }
	hide(): void { window.clearTimeout(this.timer); this.noticeEl.remove(); }
}

const openModals: Modal[] = [];
document.addEventListener("keydown", (e) => {
	const top = openModals[openModals.length - 1];
	if (!top) return;
	if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); top.close(); }
	else top.scope.handle(e);
}, true);

// Keys that work only while a modal is open.
export class Scope {
	private keys: { mods: string[]; key: string; fn: (e: KeyboardEvent) => unknown }[] = [];
	register(mods: string[] | null, key: string | null, fn: (e: KeyboardEvent) => unknown): void { if (key) this.keys.push({ mods: mods ?? [], key, fn }); }
	handle(e: KeyboardEvent): void {
		for (const k of this.keys) {
			const mod = e.metaKey || e.ctrlKey;
			if (k.key.toLowerCase() !== e.key.toLowerCase() || k.mods.includes("Mod") !== mod || k.mods.includes("Shift") !== e.shiftKey || k.mods.includes("Alt") !== e.altKey) continue;
			if (k.fn(e) === false) { e.preventDefault(); e.stopPropagation(); }
		}
	}
}

export class Modal {
	app: App;
	scope = new Scope();
	containerEl: HTMLElement;
	modalEl: HTMLElement;
	titleEl: HTMLElement;
	contentEl: HTMLElement;
	shouldRestoreSelection = true;
	private before: Element | null = null;
	constructor(app: App) {
		this.app = app;
		this.containerEl = createDiv({ cls: "modal-container mod-dim" });
		this.containerEl.createDiv({ cls: "modal-bg" }).addEventListener("click", () => this.close());
		this.modalEl = this.containerEl.createDiv({ cls: "modal" });
		const x = this.modalEl.createDiv({ cls: "modal-close-button", attr: { "aria-label": "Close" } });
		setIcon(x, "x");
		x.addEventListener("click", () => this.close());
		this.titleEl = this.modalEl.createDiv({ cls: "modal-title" });
		this.contentEl = this.modalEl.createDiv({ cls: "modal-content" });
	}
	open(): void {
		this.before = document.activeElement;
		document.body.appendChild(this.containerEl);
		openModals.push(this);
		void this.onOpen();
	}
	close(): void {
		if (!openModals.includes(this)) return;
		openModals.splice(openModals.indexOf(this), 1);
		this.containerEl.remove();
		this.onClose();
		if (this.shouldRestoreSelection && this.before instanceof HTMLElement) this.before.focus();
	}
	onOpen(): void | Promise<void> {}
	onClose(): void {}
	setTitle(title: string): this { this.titleEl.setText(title); return this; }
	setContent(content: string | DocumentFragment): this { this.contentEl.setText(content); return this; }
}

class Control<T> {
	protected change: ((value: T) => unknown) | null = null;
	disabled = false;
	onChange(fn: (value: T) => unknown): this { this.change = fn; return this; }
	then(fn: (c: this) => unknown): this { fn(this); return this; }
}
export class TextComponent extends Control<string> {
	inputEl: HTMLInputElement | HTMLTextAreaElement;
	constructor(parent: HTMLElement, tag: "input" | "textarea" = "input") {
		super();
		this.inputEl = tag === "input" ? parent.createEl("input", { type: "text" }) : parent.createEl("textarea");
		this.inputEl.addEventListener("input", () => void this.change?.(this.inputEl.value));
	}
	getValue(): string { return this.inputEl.value; }
	setValue(v: string): this { this.inputEl.value = v ?? ""; return this; }
	setPlaceholder(v: string): this { this.inputEl.placeholder = v; return this; }
	setDisabled(d: boolean): this { this.inputEl.disabled = this.disabled = d; return this; }
}
export class TextAreaComponent extends TextComponent {
	constructor(parent: HTMLElement) { super(parent, "textarea"); }
}
export class SearchComponent extends TextComponent {
	constructor(parent: HTMLElement) { super(parent); this.inputEl.setAttribute("type", "search"); }
}
export class ToggleComponent extends Control<boolean> {
	toggleEl: HTMLElement;
	private on = false;
	constructor(parent: HTMLElement) {
		super();
		this.toggleEl = parent.createDiv({ cls: "checkbox-container", attr: { role: "switch", tabindex: "0" } });
		this.toggleEl.createEl("input", { type: "checkbox", attr: { tabindex: "-1" } });
		const flip = () => { if (!this.disabled) { this.setValue(!this.on); void this.change?.(this.on); } };
		this.toggleEl.addEventListener("click", (e) => { e.preventDefault(); flip(); });
		this.toggleEl.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); } });
	}
	getValue(): boolean { return this.on; }
	setValue(v: boolean): this {
		this.on = !!v;
		this.toggleEl.toggleClass("is-enabled", this.on);
		this.toggleEl.setAttribute("aria-checked", String(this.on));
		return this;
	}
	setTooltip(t: string): this { this.toggleEl.title = t; return this; }
	setDisabled(d: boolean): this { this.disabled = d; this.toggleEl.toggleClass("is-disabled", d); return this; }
}
export class DropdownComponent extends Control<string> {
	selectEl: HTMLSelectElement;
	constructor(parent: HTMLElement) {
		super();
		this.selectEl = parent.createEl("select", { cls: "dropdown" });
		this.selectEl.addEventListener("change", () => void this.change?.(this.selectEl.value));
	}
	addOption(value: string, display: string): this { this.selectEl.createEl("option", { value, text: display }); return this; }
	addOptions(o: Record<string, string>): this { for (const [v, d] of Object.entries(o)) this.addOption(v, d); return this; }
	getValue(): string { return this.selectEl.value; }
	setValue(v: string): this { this.selectEl.value = v; return this; }
	setDisabled(d: boolean): this { this.selectEl.disabled = this.disabled = d; return this; }
}
export class ButtonComponent extends Control<never> {
	buttonEl: HTMLButtonElement;
	constructor(parent: HTMLElement) { super(); this.buttonEl = parent.createEl("button"); }
	setButtonText(t: string): this { this.buttonEl.setText(t); return this; }
	setIcon(icon: string): this { setIcon(this.buttonEl, icon); return this; }
	setTooltip(t: string): this { this.buttonEl.title = t; this.buttonEl.setAttribute("aria-label", t); return this; }
	setCta(): this { this.buttonEl.addClass("mod-cta"); return this; }
	removeCta(): this { this.buttonEl.removeClass("mod-cta"); return this; }
	setWarning(): this { this.buttonEl.addClass("mod-warning"); return this; }
	setClass(c: string): this { this.buttonEl.addClass(c); return this; }
	setDisabled(d: boolean): this { this.buttonEl.disabled = this.disabled = d; return this; }
	onClick(fn: (e: MouseEvent) => unknown): this { this.buttonEl.addEventListener("click", (e) => void fn(e)); return this; }
}
export class ExtraButtonComponent extends Control<never> {
	extraSettingsEl: HTMLElement;
	constructor(parent: HTMLElement) {
		super();
		this.extraSettingsEl = parent.createDiv({ cls: "clickable-icon extra-setting-button", attr: { role: "button", tabindex: "0" } });
		setIcon(this.extraSettingsEl, "settings");
	}
	setIcon(icon: string): this { setIcon(this.extraSettingsEl, icon); return this; }
	setTooltip(t: string): this { this.extraSettingsEl.title = t; this.extraSettingsEl.setAttribute("aria-label", t); return this; }
	setDisabled(d: boolean): this { this.disabled = d; this.extraSettingsEl.toggleClass("is-disabled", d); return this; }
	onClick(fn: () => unknown): this { this.extraSettingsEl.addEventListener("click", () => { if (!this.disabled) void fn(); }); return this; }
}
export class SliderComponent extends Control<number> {
	sliderEl: HTMLInputElement;
	constructor(parent: HTMLElement) {
		super();
		this.sliderEl = parent.createEl("input", { cls: "slider", type: "range" });
		this.sliderEl.addEventListener("input", () => { this.showValue(); void this.change?.(this.getValue()); });
	}
	private tip = false;
	private showValue(): void { if (this.tip) this.sliderEl.title = this.sliderEl.value; }
	setLimits(min: number | null, max: number | null, step: number | "any"): this {
		if (min !== null) this.sliderEl.min = String(min);
		if (max !== null) this.sliderEl.max = String(max);
		this.sliderEl.step = String(step);
		return this;
	}
	getValue(): number { return Number(this.sliderEl.value); }
	setValue(v: number): this { this.sliderEl.value = String(v); this.showValue(); return this; }
	setDynamicTooltip(): this { this.tip = true; this.showValue(); return this; }
	setInstant(_instant: boolean): this { return this; }
	setDisabled(d: boolean): this { this.sliderEl.disabled = this.disabled = d; return this; }
}
export class ColorComponent extends Control<string> {
	colorPickerEl: HTMLInputElement;
	constructor(parent: HTMLElement) {
		super();
		this.colorPickerEl = parent.createEl("input", { type: "color" });
		this.colorPickerEl.addEventListener("input", () => void this.change?.(this.colorPickerEl.value));
	}
	getValue(): string { return this.colorPickerEl.value; }
	setValue(v: string): this { this.colorPickerEl.value = v; return this; }
}

// One row of a settings page: a name and description on the left, controls on the right.
export class Setting {
	settingEl: HTMLElement;
	infoEl: HTMLElement;
	nameEl: HTMLElement;
	descEl: HTMLElement;
	controlEl: HTMLElement;
	components: unknown[] = [];
	constructor(containerEl: HTMLElement) {
		this.settingEl = containerEl.createDiv({ cls: "setting-item" });
		this.infoEl = this.settingEl.createDiv({ cls: "setting-item-info" });
		this.nameEl = this.infoEl.createDiv({ cls: "setting-item-name" });
		this.descEl = this.infoEl.createDiv({ cls: "setting-item-description" });
		this.controlEl = this.settingEl.createDiv({ cls: "setting-item-control" });
	}
	setName(name: string | DocumentFragment): this { this.nameEl.setText(name); return this; }
	setDesc(desc: string | DocumentFragment): this { this.descEl.setText(desc); return this; }
	setHeading(): this { this.settingEl.addClass("setting-item-heading"); return this; }
	setClass(c: string): this { this.settingEl.addClass(c); return this; }
	setTooltip(t: string): this { this.settingEl.title = t; return this; }
	setDisabled(d: boolean): this { this.settingEl.toggleClass("is-disabled", d); for (const c of this.components) (c as any).setDisabled?.(d); return this; }
	clear(): this { this.controlEl.empty(); this.components = []; return this; }
	then(fn: (s: this) => unknown): this { fn(this); return this; }
	private with<T>(c: T, fn: (c: T) => unknown): this { this.components.push(c); fn(c); return this; }
	addText(fn: (c: TextComponent) => unknown): this { return this.with(new TextComponent(this.controlEl), fn); }
	addSearch(fn: (c: SearchComponent) => unknown): this { return this.with(new SearchComponent(this.controlEl), fn); }
	addTextArea(fn: (c: TextAreaComponent) => unknown): this { return this.with(new TextAreaComponent(this.controlEl), fn); }
	addToggle(fn: (c: ToggleComponent) => unknown): this { return this.with(new ToggleComponent(this.controlEl), fn); }
	addDropdown(fn: (c: DropdownComponent) => unknown): this { return this.with(new DropdownComponent(this.controlEl), fn); }
	addButton(fn: (c: ButtonComponent) => unknown): this { return this.with(new ButtonComponent(this.controlEl), fn); }
	addExtraButton(fn: (c: ExtraButtonComponent) => unknown): this { return this.with(new ExtraButtonComponent(this.controlEl), fn); }
	addSlider(fn: (c: SliderComponent) => unknown): this { return this.with(new SliderComponent(this.controlEl), fn); }
	addColorPicker(fn: (c: ColorComponent) => unknown): this { return this.with(new ColorComponent(this.controlEl), fn); }
}

export class MenuItem {
	dom: HTMLElement;
	private fn: ((e: MouseEvent) => unknown) | null = null;
	constructor(menu: Menu) {
		this.dom = menu.dom.createDiv({ cls: "menu-item" });
		this.dom.createDiv({ cls: "menu-item-icon" });
		this.dom.createDiv({ cls: "menu-item-title" });
		this.dom.addEventListener("click", (e) => { if (!this.dom.hasClass("is-disabled")) { menu.hide(); void this.fn?.(e); } });
	}
	setTitle(t: string | DocumentFragment): this { this.dom.find(".menu-item-title")!.setText(t); return this; }
	setIcon(icon: string | null): this { if (icon) setIcon(this.dom.find(".menu-item-icon")!, icon); return this; }
	setDisabled(d: boolean): this { this.dom.toggleClass("is-disabled", d); return this; }
	setWarning(w: boolean): this { this.dom.toggleClass("is-warning", w); return this; }
	setChecked(c: boolean | null): this { this.dom.toggleClass("mod-checked", !!c); return this; }
	setSection(_s: string): this { return this; }
	onClick(fn: (e: MouseEvent) => unknown): this { this.fn = fn; return this; }
}
// A right-click menu.
export class Menu {
	dom = createDiv({ cls: "menu" });
	private away = (e: Event) => { if (!this.dom.contains(e.target as Node)) this.hide(); };
	private hidden: (() => unknown) | null = null;
	addItem(fn: (item: MenuItem) => unknown): this { fn(new MenuItem(this)); return this; }
	addSeparator(): this { this.dom.createDiv({ cls: "menu-separator" }); return this; }
	showAtMouseEvent(e: MouseEvent): this { e.preventDefault(); return this.showAtPosition({ x: e.clientX, y: e.clientY }); }
	showAtPosition(p: { x: number; y: number }): this {
		document.body.appendChild(this.dom);
		const r = this.dom.getBoundingClientRect();
		this.dom.style.left = `${Math.max(4, Math.min(p.x, window.innerWidth - r.width - 4))}px`;
		this.dom.style.top = `${Math.max(4, Math.min(p.y, window.innerHeight - r.height - 4))}px`;
		window.setTimeout(() => { document.addEventListener("mousedown", this.away, true); document.addEventListener("keydown", this.esc, true); });
		return this;
	}
	private esc = (e: KeyboardEvent) => { if (e.key === "Escape") this.hide(); };
	hide(): this {
		document.removeEventListener("mousedown", this.away, true);
		document.removeEventListener("keydown", this.esc, true);
		this.dom.remove();
		void this.hidden?.();
		return this;
	}
	onHide(fn: () => unknown): void { this.hidden = fn; }
}
