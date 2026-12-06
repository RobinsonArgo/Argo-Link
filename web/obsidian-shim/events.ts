// Obsidian's Events (on / off / trigger) and Component (things that clean up after themselves).
/* eslint-disable @typescript-eslint/no-explicit-any */

export interface EventRef {
	source: Events;
	name: string;
	fn: (...args: any[]) => unknown;
	ctx?: unknown;
}

export class Events {
	private refs: EventRef[] = [];

	on(name: string, fn: (...args: any[]) => unknown, ctx?: unknown): EventRef {
		const ref = { source: this, name, fn, ctx };
		this.refs.push(ref);
		return ref;
	}
	off(name: string, fn: (...args: any[]) => unknown): void {
		this.refs = this.refs.filter((r) => !(r.name === name && r.fn === fn));
	}
	offref(ref: EventRef): void {
		this.refs = this.refs.filter((r) => r !== ref);
	}
	trigger(name: string, ...args: unknown[]): void {
		for (const r of [...this.refs]) {
			if (r.name !== name) continue;
			// One listener's mistake must not stop the others (or the app).
			try { r.fn.apply(r.ctx, args); } catch (e) { console.error(e); }
		}
	}
}

export class Component {
	private loaded = false;
	private children: Component[] = [];
	private cleanups: (() => void)[] = [];
	// Resolves when onload() has finished (add-ons load their settings in it).
	loading: Promise<void> = Promise.resolve();

	load(): void {
		if (this.loaded) return;
		this.loaded = true;
		this.loading = Promise.resolve(this.onload());
		for (const c of this.children) c.load();
	}
	onload(): void | Promise<void> {}
	unload(): void {
		if (!this.loaded) return;
		this.loaded = false;
		for (const c of this.children.splice(0)) c.unload();
		for (const fn of this.cleanups.splice(0).reverse()) { try { fn(); } catch (e) { console.error(e); } }
		this.onunload();
	}
	onunload(): void {}
	addChild<T extends Component>(c: T): T {
		this.children.push(c);
		if (this.loaded) c.load();
		return c;
	}
	removeChild<T extends Component>(c: T): T {
		this.children = this.children.filter((x) => x !== c);
		c.unload();
		return c;
	}
	register(fn: () => void): void { this.cleanups.push(fn); }
	registerEvent(ref: EventRef): void { this.register(() => ref.source.offref(ref)); }
	registerDomEvent(el: EventTarget, type: string, fn: (e: any) => unknown, opts?: boolean | AddEventListenerOptions): void {
		el.addEventListener(type, fn, opts);
		this.register(() => el.removeEventListener(type, fn, opts));
	}
	registerInterval(id: number): number {
		this.register(() => window.clearInterval(id));
		return id;
	}
}
