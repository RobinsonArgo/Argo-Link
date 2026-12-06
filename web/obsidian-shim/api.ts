// Talks to the Argo-Link Web server on this computer. Every file the app touches goes through here.

export interface Entry {
	path: string;
	kind: "file" | "folder";
	mtime: number;
	size: number;
}
export interface Change extends Partial<Entry> {
	type: "create" | "modify" | "delete" | "rename" | "config";
	path: string;
	kind: "file" | "folder";
	from?: string;
}
export interface Saved {
	etag: string;
	mtime: number;
}

export class ApiError extends Error {
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

const q = (path: string) => `?path=${encodeURIComponent(path)}`;
export const fileUrl = (path: string) => `/api/file${q(path)}`;

async function call(url: string, init?: RequestInit): Promise<Response> {
	const res = await fetch(url, init);
	if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? res.statusText);
	return res;
}
const post = (url: string, data: unknown) => call(url, { method: "POST", body: JSON.stringify(data) });

export const api = {
	info: async () => (await call("/api/info")).json() as Promise<{ name: string; root: string }>,
	tree: async () => (await call("/api/tree")).json() as Promise<Entry[]>,
	notes: async () => (await call("/api/notes")).json() as Promise<(Entry & { text: string; etag: string })[]>,
	stat: async (path: string) => (await call(`/api/stat${q(path)}`)).json() as Promise<Entry>,
	dir: async (path: string) => (await call(`/api/dir${q(path)}`)).json() as Promise<{ files: string[]; folders: string[] }>,
	async read(path: string): Promise<{ text: string; etag: string; mtime: number }> {
		const res = await call(fileUrl(path));
		return { text: await res.text(), etag: res.headers.get("etag") ?? "", mtime: Number(res.headers.get("x-mtime")) };
	},
	readBinary: async (path: string) => (await call(fileUrl(path))).arrayBuffer(),
	// ifMatch: save only if the file on disk is still the version that was opened. ifNew: only if nothing is there yet.
	async write(path: string, data: string | ArrayBuffer, opts: { ifMatch?: string; ifNew?: boolean } = {}): Promise<Saved> {
		const headers: Record<string, string> = {};
		if (opts.ifMatch) headers["if-match"] = opts.ifMatch;
		if (opts.ifNew) headers["if-none-match"] = "*";
		return (await call(fileUrl(path), { method: "PUT", body: data, headers })).json() as Promise<Saved>;
	},
	remove: async (path: string) => void (await call(fileUrl(path), { method: "DELETE" })),
	mkdir: async (path: string) => void (await post("/api/mkdir", { path })),
	rename: async (from: string, to: string) => void (await post("/api/rename", { from, to })),
	// Calls back for every change in the vault folder, whoever made it. Reconnects by itself.
	watch(onChange: (c: Change) => void, onState?: (connected: boolean) => void): EventSource {
		const es = new EventSource("/api/events");
		es.onmessage = (e) => onChange(JSON.parse(e.data as string) as Change);
		es.onopen = () => onState?.(true);
		es.onerror = () => onState?.(false);
		return es;
	},
};
