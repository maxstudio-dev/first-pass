// The reading page: one paper, what is known about it, and the decisions.

import { plain } from "./engine/text.mjs";
import { showP } from "./engine/stopping.mjs";
import { TITLE, FULL } from "./store.mjs";
import { h, icon, num, count, marked } from "./dom.mjs";

export const WORD = { include: "Included", maybe: "Maybe", exclude: "Excluded", duplicate: "Duplicate", "not available": "Not available" };
export const kindOf = (decision) => (decision === "not available" ? "missing" : decision);

export function readView(app) {
	app.sheet = h("article", { class: "sheet", tabindex: "-1" });
	app.side = h("aside", { "aria-label": "About this paper and the review" });
	app.foot = h("footer");
	return [h("div", { class: "read" }, app.sheet, app.side), app.foot];
}

/* ---- the paper ---- */

const PARTS = "BACKGROUND|INTRODUCTION|CONTEXT|OBJECTIVES?|AIMS?|PURPOSE|METHODS?|MATERIALS|DESIGN|SETTING|PARTICIPANTS|PATIENTS|INTERVENTIONS?|RESULTS|FINDINGS|CONCLUSIONS?|INTERPRETATION|FUNDING|LIMITATIONS";
const BREAK = new RegExp(`([.!?)\\]])\\s+(${PARTS})(:| AND )`, "g"), LABEL = /^(\p{Lu}[\p{Lu} /&,-]{2,40}):\s*/u;

/** Paragraphs of an abstract. Structured abstracts get one for each part, also when they arrive as a single block. */
export function abstractParts(text) {
	return text.replace(/\r\n?/g, "\n").split(/\n+/).map(plain).filter(Boolean).join("\n").replace(BREAK, "$1\n$2$3").split("\n").map((t) => {
		const label = t.match(LABEL);
		return label ? { label: label[1], text: t.slice(label[0].length) } : { label: "", text: t };
	});
}

export function fillSheet(app) {
	const i = app.current, p = app.papers[i], { sheet, stage, store } = app;
	if (!p) { sheet.replaceChildren(finished(app)); return; }
	const s = app.states[i], up = app.why()?.up ?? [];
	const wanted = new Set(app.review.highlight === false ? [] : up.flatMap((t) => t.term.split(" ")));
	const by = [p.authors.slice(0, 3).join(", ") + (p.authors.length > 3 ? " et al." : ""), p.journal, p.year].filter(Boolean).join(" \u00b7 ");
	const twin = app.twins[i] >= 0 && !app.gone[app.twins[i]] ? app.twins[i] : -1;
	const open = (name, label, act, title) => h("button", { type: "button", class: "plain", onclick: act, title }, icon(name), label);

	const files = h("span"), web = webAddress(p);
	app.files = [];
	store.files(p).then((list) => {
		if (app.current !== i) return;
		app.files = list;
		files.replaceChildren(...list.slice(0, 3).map((f, k) => {
			const b = open("file", `Open ${f.type}`, () => store.openFile(f.id), f.title);
			if (!k) { b.append(h("kbd", { "aria-hidden": "true" }, "O")); b.setAttribute("aria-keyshortcuts", "O"); }
			return b;
		}));
		files.hidden = !list.length;
		if (stage === FULL && !list.length) files.replaceWith(h("p", { class: "soft", style: "margin-inline-end:.8rem" }, "No file attached in Zotero."));
	}).catch((e) => app.zoteroLog(e));

	sheet.replaceChildren(...[
		app.pinned && h("p", { class: "back" }, h("button", { class: "plain", type: "button", onclick: () => app.backToList() }, icon("back"), "All papers")),
		s[stage] && h("div", {}, h("span", { class: "state " + kindOf(s[stage]) }, WORD[s[stage]] + (s[stage + "Reason"] ? ": " + s[stage + "Reason"] : ""))),
		h("h2", { dir: "auto" }, ...marked(p.title, wanted)),
		h("p", { class: "by", dir: "auto" }, by || "No authors, journal or year"),
		h("div", { class: "open" }, files,
			web && open("web", p.doi ? "Open DOI" : "Open web page", () => store.openWeb(web), web),
			open("library", "Show in Zotero", () => store.show(p))),
		twin >= 0 && h("p", { class: "twin" }, `Looks like a repeat of \u201c${app.papers[twin].title}\u201d${app.papers[twin].year ? ` (${app.papers[twin].year})` : ""}, ${app.states[twin].title ? WORD[app.states[twin].title].toLowerCase() : "not read yet"}.`),
		p.abstract ? h("div", { class: "abstract", dir: "auto" }, ...abstractParts(p.abstract).map((a) => h("p", {}, a.label && h("b", {}, a.label + " "), ...marked(a.text, wanted))))
			: h("p", { class: "none" }, "No abstract in Zotero. Judge this paper by its title, or open it."),
	].filter(Boolean));
	sheet.scrollTop = 0;
	sheet.focus({ preventScroll: true });
}

function webAddress(p) {
	if (p.doi) return "https://doi.org/" + encodeURI(p.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, ""));
	return /^https?:\/\//i.test(p.url) ? p.url : "";
}

function finished(app) {
	const n = app.numbers(), page = (title, text, button) => h("div", { class: "done" }, h("h2", {}, title), h("p", {}, text), button);
	if (app.stage === FULL) {
		return n.full
			? page("Every full text has a decision", `${num(n.fullIn)} included, ${num(n.fullOut)} excluded, ${num(n.fullMissing)} not available.`, h("button", { class: "main", onclick: () => app.go(FULL, "report") }, "See the report"))
			: page("Nothing to read here yet", "Papers you include or mark as maybe by title and abstract appear in this step.", h("button", { onclick: () => app.go(TITLE) }, "Go to title and abstract"));
	}
	if (!app.papers.length) return page("This collection has no papers", "Import your search results into it, then open this window again.");
	return page("You have read every paper", `${num(n.include)} included, ${num(n.maybe)} maybe, ${num(n.exclude)} excluded.`, h("button", { class: "main", onclick: () => app.go(FULL) }, "Go on to full texts"));
}

/* ---- the panel on the right ---- */

export function fillSide(app, n) {
	const parts = app.stage === FULL ? fullProgress(app, n) : [n.unread && enough(app), app.current >= 0 && !app.pinned && whyNext(app)];
	app.side.replaceChildren(...[...parts, lastDecision(app)].filter(Boolean));
}

const meter = (value, label) => h("div", { class: "meter", role: "img", "aria-label": label }, h("div", { style: `width:${Math.min(100, Math.max(0, value * 100)).toFixed(1)}%` }));

function fullProgress(app, n) {
	const done = n.full - n.fullOpen, line = (a, b, cls) => h("tr", {}, h("td", { class: cls }, a), h("td", {}, num(b)));
	return [
		n.full && h("section", {}, h("h2", {}, "Full texts"), h("p", { class: "answer" }, `${num(done)} of ${num(n.full)} decided`), meter(done / n.full, `${done} of ${n.full} decided`),
			h("table", {}, line("Included", n.fullIn, "include"), line("Excluded", n.fullOut, "exclude"), line("Not available", n.fullMissing, "missing"))),
		app.review.stopped && n.unread > 0 && h("section", {}, h("h2", {}, "Title and abstract"), h("p", { class: "soft", style: "margin:.3rem 0 .8rem" }, `You ended this step with ${count(n.unread, "paper")} unread.`),
			h("button", { onclick: () => app.stop(false) }, "Read on")),
	];
}

function enough(app) {
	const s = app.stopping(), share = `${Math.round(s.recall * 100)}%`, yes = s.p < 0.05;
	const box = h("section", {}, h("h2", {}, "Read enough?"));
	if (!s.relevant) box.append(h("p", { class: "answer" }, "Too early to say"), h("p", { class: "soft" }, "Nothing is included yet."));
	else if (yes) box.append(h("p", { class: "answer include" }, "Probably yes"), h("p", {}, `At least ${share} of the relevant papers are probably among those you read (p ${showP(s.p)}). This is a statistical test, not a guarantee.`));
	else if (s.togo === null) box.append(h("p", { class: "answer" }, "Not yet"), h("p", { class: "soft" }, `With so few relevant papers found, only reading them all can show that you have ${share}.`));
	else {
		const text = s.run ? `${num(s.run)} in a row without a relevant paper. ${num(s.togo)} more would support that you have found at least ${share}.`
			: `${count(s.togo, "paper")} in a row without a relevant one would support that you have found at least ${share}.`;
		box.append(h("p", { class: "answer" }, "Not yet"), meter(s.run / (s.run + s.togo), text), h("p", { class: "soft" }, text));
	}
	const pick = h("select", { onchange: (e) => { app.review.recall = +e.target.value; app.keep(); app.refresh(); } },
		...[0.9, 0.95, 0.99].map((r) => h("option", { value: r }, `${Math.round(r * 100)}%`)));
	pick.value = String(s.recall);
	box.append(h("div", { class: "aim" }, h("label", {}, "Aim to find", pick), h("button", { class: yes ? "main" : "", disabled: !s.relevant, onclick: () => app.askStop(s) }, "Stop here\u2026")));
	return box;
}

function whyNext(app) {
	const box = h("section", {}, h("h2", {}, "Why this paper is next")), why = app.why(), say = (t) => h("p", { class: "soft", style: "margin-top:.3rem" }, t);
	if (app.review.order !== "learned") box.append(say("Papers come in random order. You can change this in Settings."));
	else if (!why) {
		const random = !app.session.known || app.session.decided % 2;
		box.append(say((random ? "Picked at random, to find relevant papers that your question does not describe." : "Its words match your question.") + " Learning starts with the first paper you include and the first you exclude."));
	}
	else {
		const words = (terms, cls) => h("ul", { class: "words " + cls }, ...terms.map((t) => h("li", {}, h("span", {}, t.term))));
		box.append(say("Words it shares with papers you included"), why.up.length ? words(why.up, "up") : h("p", { class: "words" }, "None"));
		if (why.down.length) box.append(say("Words from papers you excluded"), words(why.down.slice(0, 4), "down"));
		box.append(h("label", { class: "check" }, h("input", { type: "checkbox", checked: app.review.highlight !== false, onchange: (e) => { app.review.highlight = e.target.checked; app.keep(); app.refresh(); } }), "Mark the first group in the text"));
	}
	return box;
}

function lastDecision(app) {
	const last = app.history.at(-1);
	if (!last) return null;
	const s = app.states[last.i], reason = s[last.stage + "Reason"];
	if (!s[last.stage]) return null;
	return h("section", {}, h("h2", {}, "Last decision"), h("p", { class: kindOf(s[last.stage]), style: "margin-top:.3rem" }, WORD[s[last.stage]] + (reason ? ": " + reason : "")),
		h("p", { class: "last soft", title: app.papers[last.i].title }, app.papers[last.i].title));
}

/* ---- the decisions ---- */

export function fillFooter(app) {
	const keycap = (k) => h("kbd", { "aria-hidden": "true" }, k);
	const undo = () => h("button", { type: "button", class: "plain", disabled: !app.history.length, onclick: () => app.undo(), "aria-keyshortcuts": "U" }, icon("undo"), "Undo", keycap("U"));
	if (app.current < 0) { app.foot.replaceChildren(...(app.history.length ? [h("div", { class: "decide" }, h("span", { class: "gap" }), undo())] : [])); return; }
	const off = !app.store.editable, full = app.stage === FULL;
	const b = (cls, label, key, act) => h("button", { type: "button", class: cls, disabled: off, onclick: act, "aria-keyshortcuts": key }, label, keycap(key));
	app.foot.replaceChildren(h("div", { class: "decide" },
		b("big include", "Include", "I", () => app.decide("include")),
		full ? null : b("big maybe", "Maybe", "M", () => app.decide("maybe")),
		b("big exclude", "Exclude", "E", () => app.decide("exclude")),
		full ? b("big missing", "Not available", "N", () => app.decide("not available")) : b("plain", "Duplicate", "D", () => app.decide("duplicate")),
		h("span", { class: "gap" }),
		app.pinned ? null : h("button", { type: "button", class: "plain", onclick: () => app.skip(), "aria-keyshortcuts": "L" }, icon("later"), "Later", keycap("L")),
		undo()),
	app.review.reasons.length ? h("div", { class: "why", role: "group", "aria-label": "Exclude with a reason" }, h("span", { class: "soft" }, full ? "Reason to exclude" : "Exclude with a reason"),
		...app.review.reasons.slice(0, 9).map((r, k) => h("button", { type: "button", class: "plain", disabled: off, onclick: () => app.decide("exclude", r), "aria-keyshortcuts": String(k + 1) }, keycap(String(k + 1)), r))) : "");
}
