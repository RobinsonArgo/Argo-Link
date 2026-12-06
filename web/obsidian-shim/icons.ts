// Obsidian's icons are Lucide icons, named like "book-open". setIcon draws one into an element.
import { icons } from "lucide";

const SVG = "http://www.w3.org/2000/svg";
const custom = new Map<string, string>();
const pascal = (name: string) => name.split("-").map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join("");

// Add-ons can register their own icon: the inside of an SVG drawn on a 100 x 100 canvas.
export function addIcon(id: string, svgContent: string): void { custom.set(id, svgContent); }

export function getIcon(id: string): SVGSVGElement | null {
	const name = id.replace(/^lucide-/, "");
	const svg = document.createElementNS(SVG, "svg");
	svg.setAttribute("xmlns", SVG);
	svg.setAttribute("width", "24");
	svg.setAttribute("height", "24");
	svg.classList.add("svg-icon", `lucide-${name}`);
	const own = custom.get(id);
	if (own !== undefined) {
		svg.setAttribute("viewBox", "0 0 100 100");
		svg.innerHTML = own; // written by the add-on itself, not by a note
		return svg;
	}
	const node = (icons as Record<string, [string, Record<string, string | number>][]>)[pascal(name)];
	if (!node) return null;
	svg.setAttribute("viewBox", "0 0 24 24");
	for (const [k, v] of Object.entries({ fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" })) svg.setAttribute(k, v);
	for (const [tag, attrs] of node) {
		const child = document.createElementNS(SVG, tag);
		for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, String(v));
		svg.appendChild(child);
	}
	return svg;
}
export function getIconIds(): string[] { return [...custom.keys()]; }
export function setIcon(el: HTMLElement, id: string): void {
	el.replaceChildren();
	const svg = getIcon(id);
	if (svg) el.appendChild(svg);
}
