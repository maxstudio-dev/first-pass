// Flow diagram, methods text, table and result collections.

import { h, icon, count, num } from "./dom.mjs";
import { countAll, flowSvg, toCsv, methodsText } from "./engine/report.mjs";
import { readingOrder, TITLE, FULL } from "./store.mjs";

const FIELDS = [
	["databases", "Records from databases", "auto"],
	["registers", "Records from registers", "0"],
	["removedBefore", "Duplicates removed earlier", "0"],
	["otherRemoved", "Removed for other reasons", "0"],
	["studies", "Studies, if not one per report", "auto"],
];

export function resultGroups(app) {
	const pick = (test) => [...app.living()].filter((i) => test(app.states[i])).map((i) => app.papers[i]);
	return [
		["First Pass: included", pick((s) => s.full === "include" || (!s.full && s.title === "include"))],
		["First Pass: maybe", pick((s) => s.title === "maybe" && !s.full)],
		["First Pass: excluded", pick((s) => s.title === "exclude" || s.full === "exclude")],
		["First Pass: full text not available", pick((s) => s.full === "not available")],
		["First Pass: duplicates", pick((s) => s.title === "duplicate")],
	];
}

export function tableRows(app) {
	const order = new Map([...readingOrder(app.review.log, TITLE).entries()].map(([k, t], n) => [k, [n + 1, t]])), full = readingOrder(app.review.log, FULL);
	return [["Read as number", "Decision", "Reason", "Decided at", "Full-text decision", "Full-text reason", "Full text decided at", "Title", "Authors", "Year", "Journal", "DOI", "Zotero key"],
		...[...app.living()].map((i) => {
			const p = app.papers[i], s = app.states[i], [n, t] = order.get(p.key) || ["", ""];
			return [s.title ? n : "", s.title || "not read", s.titleReason, s.title ? t : "", s.full || "", s.fullReason, s.full ? full.get(p.key) || "" : "", p.title, p.authors.join("; "), p.year, p.journal, p.doi, p.key];
		})];
}

export function reportView(app) {
	const { review, store } = app;
	const figure = h("div", { class: "figure" }), notes = h("p", { class: "draft" }), methods = h("p", { class: "methods" }), done = h("p", { class: "done soft", role: "status" });
	let svg = "", counts;
	const stop = app.stopping();
	function update() {
		counts = countAll([...app.living()].map((i) => app.states[i]), review.numbers, review.stopped);
		svg = flowSvg(counts);
		const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
		const img = h("img", { src: url, alt: `PRISMA flow diagram. ${counts.screened} records screened, ${counts.exclude} excluded, ${counts.assessed} full texts assessed, ${counts.reports} included.` });
		img.addEventListener("load", () => URL.revokeObjectURL(url));
		figure.replaceChildren(img);
		notes.replaceChildren(h("strong", {}, "Draft. "), counts.notes.join(" "));
		notes.hidden = !counts.notes.length;
		methods.textContent = methodsText(counts, { zotero: app.zotero, version: app.version, order: review.order, stopped: review.stopped, recall: stop.recall, p: stop.p });
	}
	const field = ([key, label, hint]) => {
		const input = h("input", { type: "number", min: 0, step: 1, id: "n-" + key, placeholder: hint, oninput: (e) => {
			review.numbers[key] = e.target.value;
			store.saveReview(review).catch((x) => app.fail(x));
			update();
		} });
		input.value = review.numbers[key] ?? "";
		return h("div", { class: "field" }, h("label", { for: "n-" + key }, label), input);
	};
	const save = (name, kind, make) => async () => {
		try {
			const path = await store.askPath(window, name, kind);
			if (!path) return;
			const data = await make();
			if (typeof data === "string") await IOUtils.writeUTF8(path, data); else await IOUtils.write(path, data);
			done.textContent = "Saved: " + PathUtils.filename(path);
		}
		catch (e) { app.fail(e, "The file could not be saved."); }
	};
	const file = store.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim().slice(0, 80) || "Review";
	const groups = resultGroups(app).filter(([, p]) => p.length);
	update();
	const copied = h("button", { type: "button", onclick: () => { copy(methods.textContent); copied.lastChild.textContent = "Copied"; setTimeout(() => { copied.lastChild.textContent = "Copy"; }, 1600); } }, icon("copy"), "Copy");
	const collect = async () => {
		if (!app.confirm("Make subcollections of the results?", `Under \u201c${store.name}\u201d:\n${groups.map(([n, p]) => `${n} (${num(p.length)})`).join("\n")}`, "Make them")) return;
		try { const made = await store.makeCollections(resultGroups(app)); done.textContent = `${count(made.length, "subcollection")} up to date.`; }
		catch (e) { app.fail(e, "The subcollections could not be made."); }
	};
	return [h("div", { class: "report" },
		h("div", { class: "numbers" },
			h("section", {}, h("h2", {}, "Export"),
				h("div", { class: "out" }, h("span", {}, "Flow diagram"), h("div", {},
					h("button", { type: "button", "aria-label": "Save the flow diagram as SVG", onclick: save(`${file} flow diagram.svg`, "SVG image", () => svg) }, "SVG"),
					h("button", { type: "button", "aria-label": "Save the flow diagram as PNG", onclick: save(`${file} flow diagram.png`, "PNG image", () => toPng(svg)) }, "PNG")),
				h("span", {}, "Table of all decisions"), h("div", {}, h("button", { type: "button", "aria-label": "Save all decisions as CSV", onclick: save(`${file} decisions.csv`, "CSV table", () => toCsv(tableRows(app))) }, "CSV"))),
				done),
			h("section", {}, h("h2", {}, "Numbers from before Zotero"), h("p", { class: "soft", style: "margin:.25rem 0 .7rem" }, "First Pass counts the rest."), ...FIELDS.map(field)),
			h("section", {}, h("h2", {}, "Results in Zotero"), h("p", { class: "soft", style: "margin:.25rem 0 .8rem" }, "Sorts the papers into subcollections by result. They stay in this collection too. Nothing is copied or deleted."),
				h("button", { type: "button", disabled: !groups.length || !store.editable, onclick: collect }, icon("folder"), "Make subcollections\u2026"))),
		h("div", { class: "page" }, notes, figure,
			h("div", { class: "text" }, h("div", {}, h("h2", {}, "Methods text"), copied), methods),
			h("p", { class: "source soft" }, "Diagram after the PRISMA 2020 statement: Page MJ, et al. BMJ 2021;372:n71. Check the text against what you did before you use it.")))];
}

function copy(text) {
	Components.classes["@mozilla.org/widget/clipboardhelper;1"].getService(Components.interfaces.nsIClipboardHelper).copyString(text);
}

async function toPng(svg) {
	const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
	try {
		await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("The diagram could not be drawn.")); img.src = url; });
		const canvas = h("canvas"), scale = 3;
		canvas.width = img.naturalWidth * scale; canvas.height = img.naturalHeight * scale;
		canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
		const blob = await new Promise((ok) => canvas.toBlob(ok, "image/png"));
		return new Uint8Array(await blob.arrayBuffer());
	}
	finally { URL.revokeObjectURL(url); }
}
