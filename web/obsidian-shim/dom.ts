// The helpers Obsidian adds to every element (createDiv, empty, toggleClass...) and a few globals.
// Importing this file installs them once.
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface ElInfo {
	cls?: string | string[];
	text?: string | DocumentFragment;
	attr?: Record<string, string | number | boolean | null>;
	title?: string;
	parent?: Node;
	value?: string;
	type?: string;
	prepend?: boolean;
	placeholder?: string;
	href?: string;
}

const SVG = "http://www.w3.org/2000/svg";

function make(tag: string, o: ElInfo | string | undefined, cb: ((el: any) => void) | undefined, parent: Node | null, svg = false): any {
	const el: any = svg ? document.createElementNS(SVG, tag) : document.createElement(tag);
	const info: ElInfo = typeof o === "string" ? { cls: o } : o ?? {};
	if (info.cls) el.classList.add(...(Array.isArray(info.cls) ? info.cls : info.cls.split(/\s+/)).filter(Boolean));
	if (info.text !== undefined) el.append(info.text);
	if (info.attr) for (const [k, v] of Object.entries(info.attr)) if (v !== null) el.setAttribute(k, String(v));
	if (info.title !== undefined) el.title = info.title;
	if (info.value !== undefined) el.value = info.value;
	if (info.type !== undefined) el.setAttribute("type", info.type);
	if (info.placeholder !== undefined) el.placeholder = info.placeholder;
	if (info.href !== undefined) el.setAttribute("href", info.href);
	const to = info.parent ?? parent;
	if (to) info.prepend ? to.insertBefore(el, to.firstChild) : to.appendChild(el);
	cb?.(el);
	return el;
}

function add(proto: object, methods: Record<string, (this: any, ...args: any[]) => any>): void {
	for (const [name, value] of Object.entries(methods)) {
		if (!(name in proto)) Object.defineProperty(proto, name, { value, writable: true, configurable: true, enumerable: false });
	}
}

add(Node.prototype, {
	createEl(tag: string, o?: ElInfo | string, cb?: (el: any) => void) { return make(tag, o, cb, this); },
	createDiv(o?: ElInfo | string, cb?: (el: any) => void) { return make("div", o, cb, this); },
	createSpan(o?: ElInfo | string, cb?: (el: any) => void) { return make("span", o, cb, this); },
	createSvg(tag: string, o?: ElInfo | string, cb?: (el: any) => void) { return make(tag, o, cb, this, true); },
	empty() { while (this.lastChild) this.removeChild(this.lastChild); },
	detach() { this.parentNode?.removeChild(this); },
	appendText(text: string) { this.appendChild(document.createTextNode(text)); },
	insertAfter(node: Node, child: Node | null) { this.insertBefore(node, child ? child.nextSibling : this.firstChild); return node; },
});
Object.defineProperty(Node.prototype, "doc", { get() { return this.ownerDocument ?? document; }, configurable: true });
Object.defineProperty(Node.prototype, "win", { get() { return window; }, configurable: true });
(Node.prototype as any).instanceOf ??= function (this: Node, type: any) { return this instanceof type; };

add(Element.prototype, {
	addClass(...c: string[]) { this.classList.add(...c.filter(Boolean)); },
	addClasses(c: string[]) { this.classList.add(...c.filter(Boolean)); },
	removeClass(...c: string[]) { this.classList.remove(...c.filter(Boolean)); },
	removeClasses(c: string[]) { this.classList.remove(...c.filter(Boolean)); },
	toggleClass(c: string | string[], on: boolean) { for (const x of Array.isArray(c) ? c : [c]) this.classList.toggle(x, !!on); },
	hasClass(c: string) { return this.classList.contains(c); },
	setText(text: string | DocumentFragment) { this.replaceChildren(text); },
	getText() { return this.textContent ?? ""; },
	setAttr(name: string, value: string | number | boolean | null) { value === null ? this.removeAttribute(name) : this.setAttribute(name, String(value)); },
	setAttrs(o: Record<string, string | number | boolean | null>) { for (const [k, v] of Object.entries(o)) (this as any).setAttr(k, v); },
	getAttr(name: string) { return this.getAttribute(name); },
	find(sel: string) { return this.querySelector(sel); },
	findAll(sel: string) { return Array.from(this.querySelectorAll(sel)); },
	findAllSelf(sel: string) { return [...(this.matches(sel) ? [this] : []), ...this.querySelectorAll(sel)]; },
});

add(HTMLElement.prototype, {
	show() { if (this.style.display === "none") this.style.display = this.dataset.shownDisplay ?? ""; },
	hide() { if (this.style.display !== "none") { this.dataset.shownDisplay = this.style.display; this.style.display = "none"; } },
	toggle(on: boolean) { on ? this.show() : this.hide(); },
	toggleVisibility(on: boolean) { this.style.visibility = on ? "" : "hidden"; },
	isShown() { return !!this.offsetParent; },
	setCssStyles(styles: Record<string, string>) { Object.assign(this.style, styles); },
	setCssProps(props: Record<string, string>) { for (const [k, v] of Object.entries(props)) this.style.setProperty(k, v); },
	onClickEvent(fn: (e: MouseEvent) => void, opts?: AddEventListenerOptions) { this.addEventListener("click", fn, opts); this.addEventListener("auxclick", fn, opts); },
	trigger(type: string) { this.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })); },
});
add(SVGElement.prototype, {
	setCssStyles(styles: Record<string, string>) { Object.assign(this.style, styles); },
	setCssProps(props: Record<string, string>) { for (const [k, v] of Object.entries(props)) this.style.setProperty(k, v); },
});

add(Array.prototype, {
	contains(x: unknown) { return this.includes(x); },
	first() { return this[0]; },
	last() { return this[this.length - 1]; },
	remove(x: unknown) { for (let i = this.length - 1; i >= 0; i--) if (this[i] === x) this.splice(i, 1); },
	unique() { return [...new Set(this)]; },
});
add(String.prototype, { contains(x: string) { return this.includes(x); } });
add(Math as object, { clamp(v: number, min: number, max: number) { return Math.min(Math.max(v, min), max); } });

const g = globalThis as any;
g.createEl ??= (tag: string, o?: ElInfo | string, cb?: (el: any) => void) => make(tag, o, cb, null);
g.createDiv ??= (o?: ElInfo | string, cb?: (el: any) => void) => make("div", o, cb, null);
g.createSpan ??= (o?: ElInfo | string, cb?: (el: any) => void) => make("span", o, cb, null);
g.createSvg ??= (tag: string, o?: ElInfo | string, cb?: (el: any) => void) => make(tag, o, cb, null, true);
g.createFragment ??= (cb?: (f: DocumentFragment) => void) => { const f = document.createDocumentFragment(); cb?.(f); return f; };
g.activeDocument ??= document;
g.activeWindow ??= window;
g.sleep ??= (ms: number) => new Promise((r) => setTimeout(r, ms));

declare global {
	interface Node {
		createEl<K extends keyof HTMLElementTagNameMap>(tag: K, o?: ElInfo | string, cb?: (el: HTMLElementTagNameMap[K]) => void): HTMLElementTagNameMap[K];
		createDiv(o?: ElInfo | string, cb?: (el: HTMLDivElement) => void): HTMLDivElement;
		createSpan(o?: ElInfo | string, cb?: (el: HTMLSpanElement) => void): HTMLSpanElement;
		createSvg<K extends keyof SVGElementTagNameMap>(tag: K, o?: ElInfo | string, cb?: (el: SVGElementTagNameMap[K]) => void): SVGElementTagNameMap[K];
		empty(): void;
		detach(): void;
		appendText(text: string): void;
		instanceOf<T>(type: new () => T): this is T;
	}
	interface Element {
		addClass(...c: string[]): void;
		removeClass(...c: string[]): void;
		toggleClass(c: string | string[], on: boolean): void;
		hasClass(c: string): boolean;
		setText(text: string | DocumentFragment): void;
		setAttr(name: string, value: string | number | boolean | null): void;
		getAttr(name: string): string | null;
		find(sel: string): HTMLElement | null;
		findAll(sel: string): HTMLElement[];
	}
	interface HTMLElement {
		show(): void;
		hide(): void;
		toggle(on: boolean): void;
		isShown(): boolean;
		setCssStyles(styles: Record<string, string>): void;
		setCssProps(props: Record<string, string>): void;
	}
	function createEl<K extends keyof HTMLElementTagNameMap>(tag: K, o?: ElInfo | string, cb?: (el: HTMLElementTagNameMap[K]) => void): HTMLElementTagNameMap[K];
	function createDiv(o?: ElInfo | string, cb?: (el: HTMLDivElement) => void): HTMLDivElement;
	function createSpan(o?: ElInfo | string, cb?: (el: HTMLSpanElement) => void): HTMLSpanElement;
	function createFragment(cb?: (f: DocumentFragment) => void): DocumentFragment;
	function sleep(ms: number): Promise<void>;
}
