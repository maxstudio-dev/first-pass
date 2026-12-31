// Small helpers for building the page. Text always goes in as text, never as markup.

import { fold, singular } from "./engine/text.mjs";

const HTML = "http://www.w3.org/1999/xhtml", SVG = "http://www.w3.org/2000/svg";

export function h(tag, props = {}, ...children) {
	const el = document.createElementNS(HTML, tag);
	for (const [k, v] of Object.entries(props || {})) {
		if (v == null || v === false) continue;
		if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
		else if (k === "value" || k === "checked" || k === "disabled" || k === "hidden") el[k] = v;
		else el.setAttribute(k, v === true ? "" : v);
	}
	el.append(...children.flat().filter((c) => c != null && c !== false));
	return el;
}

// Drawn on a 16 by 16 grid.
const ICONS = {
	file: "M4 1.75h5.25L12.5 5v9.25H4zM9 2v3.25h3.25",
	web: "M6.5 3.5H3V13h9.5V9.5M9 2.75h4.25V7M13 3L7.25 8.75",
	library: "M2.75 2.5v11M5.75 2.5v11M8.5 3l4 10.25",
	undo: "M5.5 3l-3 3 3 3M2.75 6h6.5a3.75 3.75 0 0 1 0 7.5H6",
	later: "M8 1.75a6.25 6.25 0 1 0 0 12.5a6.25 6.25 0 1 0 0-12.5M8 4.5V8l2.5 1.75",
	settings: "M2 4.75h5.75M11.75 4.75H14M9.75 2.75a2 2 0 1 0 0 4a2 2 0 1 0 0-4M2 11.25h2.25M8.25 11.25H14M6.25 9.25a2 2 0 1 0 0 4a2 2 0 1 0 0-4",
	copy: "M5.5 5.5h8v8h-8zM10.5 5.25V2.5h-8v8h2.75",
	search: "M7 2.25a4.75 4.75 0 1 0 0 9.5a4.75 4.75 0 1 0 0-9.5M10.5 10.5L14 14",
	folder: "M1.75 3.25h4.5L8 5.25h6.25v7.5H1.75z",
	back: "M9.75 3.25L5 8l4.75 4.75",
	up: "M3 10.5L8 5.5l5 5",
	down: "M3 5.5l5 5 5-5",
};

export function icon(name) {
	const svg = document.createElementNS(SVG, "svg"), path = document.createElementNS(SVG, "path");
	svg.setAttribute("viewBox", "0 0 16 16");
	svg.setAttribute("class", "icon");
	svg.setAttribute("aria-hidden", "true");
	path.setAttribute("d", ICONS[name]);
	svg.append(path);
	return svg;
}

export const num = (n) => Number(n).toLocaleString("en-US");
export const count = (n, one, many = one + "s") => `${num(n)} ${n === 1 ? one : many}`;

/** Text with some words marked. `wanted` holds folded singular words. */
export function marked(text, wanted) {
	if (!wanted?.size) return [text];
	const out = [];
	let last = 0;
	for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) {
		if (!wanted.has(singular(fold(m[0])))) continue;
		if (m.index > last) out.push(text.slice(last, m.index));
		out.push(h("mark", {}, m[0]));
		last = m.index + m[0].length;
	}
	out.push(text.slice(last));
	return out;
}
