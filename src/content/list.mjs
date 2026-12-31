// All papers with their decisions. Only the visible rows exist, so ten thousand papers scroll smoothly.

import { h, icon, num } from "./dom.mjs";
import { fold } from "./engine/text.mjs";
import { TITLE, FULL } from "./store.mjs";
import { WORD, kindOf } from "./readview.mjs";

const FILTERS = {
	all: ["All decisions", () => true],
	unread: ["Not read yet", (s) => !s.title],
	include: ["Included by title and abstract", (s) => s.title === "include"],
	maybe: ["Maybe", (s) => s.title === "maybe"],
	exclude: ["Excluded by title and abstract", (s) => s.title === "exclude"],
	duplicate: ["Duplicates", (s) => s.title === "duplicate"],
	full: ["In the review after full text", (s) => s.full === "include"],
	fullout: ["Excluded after full text", (s) => s.full === "exclude"],
	missing: ["Full text not available", (s) => s.full === "not available"],
};

export function describeState(s) {
	if (s.full) return { text: { include: "In the review", exclude: "Excluded, full text", "not available": "No full text" }[s.full], cls: kindOf(s.full), reason: s.fullReason };
	return s.title ? { text: WORD[s.title], cls: s.title === "duplicate" ? "soft" : s.title, reason: s.titleReason } : { text: "Not read yet", cls: "soft", reason: "" };
}

const RANK = { include: 1, maybe: 2, exclude: 3, duplicate: 4 }, FULL_RANK = { include: 0, exclude: 0.4, "not available": 0.5 };
const COLUMNS = [
	["state", "Decision", (app, i) => { const s = app.states[i]; return s.full ? FULL_RANK[s.full] : RANK[s.title] ?? 5; }],
	["title", "Title", (app, i) => app.papers[i].title],
	["author", "Authors", (app, i) => app.papers[i].authors[0] ?? ""],
	["year", "Year", (app, i) => +app.papers[i].year || 0],
	["reason", "Reason", (app, i) => describeState(app.states[i]).reason || ""],
];

export function listView(app) {
	const ROW = Math.round(parseFloat(getComputedStyle(document.documentElement).fontSize) * 2.4);
	app.filter ||= "all";
	app.search ||= "";
	const list = h("div", { class: "list", tabindex: "0", role: "listbox", "aria-label": "Papers", style: `--row:${ROW}px` }), inner = h("div", { style: "position:relative" }), shown = h("span", { class: "soft" });
	list.append(inner);
	let rows = [];
	const texts = app.searchTexts ||= app.papers.map((p) => fold([p.title, p.authors.join(" "), p.year, p.journal].join(" ")));

	const open = (i) => { if (i !== undefined) app.openPaper(i, app.states[i].full ? FULL : TITLE); };
	function draw() {
		const from = Math.max(0, Math.floor(list.scrollTop / ROW) - 5), to = Math.min(rows.length, from + Math.ceil(list.clientHeight / ROW) + 12);
		inner.replaceChildren(...rows.slice(from, to).map((i, k) => {
			const p = app.papers[i], d = describeState(app.states[i]), at = from + k;
			return h("div", { class: "row" + (at === app.listAt ? " at" : ""), id: "row" + at, role: "option", "aria-selected": String(at === app.listAt), style: `top:${at * ROW}px`, onclick: () => { app.listAt = at; open(i); } },
				h("span", { class: d.cls }, d.text), h("span", { title: p.title }, p.title), h("span", {}, p.authors.slice(0, 2).join(", ")), h("span", {}, p.year), h("span", { class: "soft", title: d.reason }, d.reason));
		}));
		list.setAttribute("aria-activedescendant", rows.length ? "row" + app.listAt : "");
	}
	const order = app.sort ||= { by: "", down: false }, heads = h("div", { class: "cols" });
	const words = new Intl.Collator("en", { sensitivity: "base", numeric: true });
	function drawHeads() {
		heads.replaceChildren(...COLUMNS.map(([key, name]) => {
			const on = order.by === key;
			return h("button", { type: "button", "data-sort": on ? (order.down ? "down" : "up") : null, "aria-label": `Sort by ${name.toLowerCase()}${on ? (order.down ? ", descending" : ", ascending") : ""}`, onclick: () => {
				// Up, down, then back to the order of the collection.
				if (!on) { order.by = key; order.down = false; } else if (!order.down) order.down = true; else order.by = "";
				drawHeads(); fill();
				heads.children[COLUMNS.findIndex(([k]) => k === key)].focus();
			} }, name, on && icon(order.down ? "down" : "up"));
		}));
	}
	drawHeads();
	function fill(keep) {
		const parts = fold(app.search).split(/\s+/).filter(Boolean), test = FILTERS[app.filter][1];
		rows = [...app.living()].filter((i) => test(app.states[i]) && parts.every((w) => texts[i].includes(w)));
		const column = COLUMNS.find(([k]) => k === order.by);
		if (column) {
			const values = new Map(rows.map((i) => [i, column[2](app, i)])), sign = order.down ? -1 : 1;
			// Empty cells go last in both directions.
			rows.sort((a, b) => { const x = values.get(a), y = values.get(b); return (x === "") - (y === "") || sign * (typeof x === "number" ? x - y : words.compare(x, y)) || a - b; });
		}
		if (!keep) { app.listAt = 0; list.scrollTop = 0; }
		app.listAt = Math.min(app.listAt || 0, Math.max(0, rows.length - 1));
		inner.style.height = rows.length * ROW + "px";
		shown.textContent = `${num(rows.length)} of ${num([...app.living()].length)} papers`;
		if (rows.length) draw(); else inner.replaceChildren(h("p", { class: "empty" }, "No papers match."));
	}
	const pick = h("select", { id: "show", "aria-label": "Show", onchange: (e) => { app.filter = e.target.value; fill(); } }, ...Object.entries(FILTERS).map(([k, [name]]) => h("option", { value: k }, name)));
	pick.value = app.filter;
	const search = h("input", { type: "search", id: "search", placeholder: "Title, author, year or journal", "aria-label": "Search", oninput: (e) => { app.search = e.target.value; fill(); } });
	search.value = app.search;
	list.addEventListener("scroll", () => rows.length && draw());
	list.addEventListener("keydown", (e) => {
		const page = Math.max(1, Math.floor(list.clientHeight / ROW) - 1), to = { ArrowDown: app.listAt + 1, ArrowUp: app.listAt - 1, PageDown: app.listAt + page, PageUp: app.listAt - page, Home: 0, End: rows.length - 1 }[e.key];
		if (e.key === "Enter") { e.preventDefault(); open(rows[app.listAt]); }
		if (to === undefined || !rows.length) return;
		e.preventDefault();
		app.listAt = Math.max(0, Math.min(rows.length - 1, to));
		const top = app.listAt * ROW;
		if (top < list.scrollTop) list.scrollTop = top; else if (top + ROW > list.scrollTop + list.clientHeight) list.scrollTop = top + ROW - list.clientHeight;
		draw();
	});
	const back = app.listScroll || 0;
	list.addEventListener("scroll", () => { app.listScroll = list.scrollTop; });
	requestAnimationFrame(() => { if (!list.isConnected) return; fill(true); list.scrollTop = back; draw0(); if (document.activeElement === document.body) list.focus({ preventScroll: true }); });
	const draw0 = () => rows.length && draw();
	return [h("div", { class: "listbar" }, h("div", { class: "search" }, icon("search"), search), pick, shown, h("span", { class: "soft" }, "Open a paper to change its decision")), heads, list];
}
