// Tabs for files that aren't notes: pictures, PDFs, audio and video, and a plain look at anything else.
import { fileUrl } from "../obsidian-shim/api.ts";
import type { TFile } from "../obsidian-shim/vault.ts";
import { FileView } from "../obsidian-shim/workspace.ts";

const IMAGE = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"], AUDIO = ["mp3", "m4a", "wav", "ogg", "flac"], VIDEO = ["mp4", "mov", "webm", "mkv"];
const TEXT = /^(txt|json|canvas|base|csv|py|js|ts|sh|ps1|cmd|html|css|yml|yaml|xml|log|tex|bib)$/;

export class MediaView extends FileView {
	icon = "image";
	getViewType(): string { return "media"; }
	getDisplayText(): string { return this.file?.name ?? "File"; }
	onLoadFile(file: TFile): void {
		const el = this.contentEl, ext = file.extension.toLowerCase(), url = this.app.vault.getResourcePath(file);
		el.empty();
		el.addClass("media-view");
		if (IMAGE.includes(ext)) el.createEl("img", { attr: { src: url, alt: file.name } });
		else if (AUDIO.includes(ext)) el.createEl("audio", { attr: { src: url, controls: "" } });
		else if (VIDEO.includes(ext)) el.createEl("video", { attr: { src: url, controls: "" } });
		else if (ext === "pdf") el.createEl("iframe", { cls: "pdf-frame", attr: { src: fileUrl(file.path), title: file.name } });
		else if (TEXT.test(ext) && file.stat.size < 2_000_000) {
			el.createDiv({ cls: "file-note", text: `Argo-Link Web shows .${ext} files as plain text. Edit them in Obsidian or another app.` });
			const pre = el.createEl("pre", { cls: "file-text" });
			void this.app.vault.adapter.read(file.path).then((t) => pre.setText(t));
		} else {
			const box = el.createDiv({ cls: "empty-state-container" });
			box.createDiv({ cls: "empty-state-title", text: file.name });
			box.createDiv({ text: `Argo-Link Web can't show .${ext} files.` });
			box.createEl("a", { text: "Download it", href: url, attr: { download: file.name } });
		}
	}
}
export const MEDIA_EXTENSIONS = [...IMAGE, ...AUDIO, ...VIDEO, "pdf"];
