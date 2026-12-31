import { Corpus } from "./engine/text.mjs";
import { Session } from "./engine/session.mjs";
import { stoppingP, readsToGo } from "./engine/stopping.mjs";
import { findDuplicates } from "./engine/duplicates.mjs";
import { Store, readingOrder, TITLE, FULL, emptyState } from "./store.mjs";
import { h, icon, num, count } from "./dom.mjs";
import { readView, fillSheet, fillSide, fillFooter, WORD } from "./readview.mjs";
import { drawStrip } from "./strip.mjs";
import { setupView } from "./setup.mjs";
import { listView } from "./list.mjs";
import { reportView } from "./reportview.mjs";

const { Zotero, collectionID, version } = window.arguments[0];
const root = document.getElementById("app"), live = document.getElementById("live");

class App {
	constructor() {
		this.version = version;
		this.zotero = Zotero.version;
		this.store = new Store(Zotero, collectionID);
		this.stage = TITLE;
		this.view = "read";
		this.history = [];
		this.skipped = new Set();
		this.saving = new Map(); // paper id: decisions Zotero has not saved yet
		document.title = `${this.store.name} \u2013 First Pass`;
	}

	/* ---- start ---- */

	async start() {
		this.message("Reading the collection\u2026");
		await this.store.library.waitForDataLoad?.("item");
		const review = await this.store.readReview();
		if (!review) { await this.setup(this.store.newReview(), true); return; }
		this.review = review;
		await this.load();
	}

	message(text, value) {
		root.replaceChildren(h("div", { class: "middle" }, h("div", { class: "wait" }, h("p", { role: "status" }, text), value == null ? h("progress") : h("progress", { max: 1, value }))));
	}

	async setup(review, first) {
		const papers = await this.store.readPapers(true);
		root.replaceChildren(...setupView(this, review, papers, first, async (importOlder) => {
			this.review = review;
			await this.store.saveReview(review);
			await this.load(importOlder);
		}));
		root.querySelector("textarea")?.focus();
	}

	/** Read all papers, restore decisions from their tags, build the index. */
	async load(importOlder = false) {
		const { store, review } = this;
		this.message("Reading the collection\u2026");
		await store.queue;
		this.papers = await store.readPapers(review.subcollections, async (n) => { this.message(`Reading ${num(n)} papers\u2026`); await pause(); });
		this.at = new Map(this.papers.map((p, i) => [p.id, i]));
		this.gone = new Uint8Array(this.papers.length);
		this.states = this.papers.map((p) => store.state(p, review.label));
		if (importOlder) {
			const found = [];
			this.papers.forEach((p, i) => {
				const s = this.states[i].title ? null : store.olderDecision(p);
				if (s) { this.states[i] = s; found.push([p, s]); }
			});
			await store.writeMany(found, review.label, async (n) => { this.message(`Taking over decisions: ${num(n)} of ${num(found.length)}`, n / found.length); await pause(); });
		}
		this.twins = findDuplicates(this.papers);
		const corpus = await Corpus.build(this.papers.map((p) => ({ title: p.title, abstract: p.abstract, keywords: store.keywords(p, review.label) })),
			async (n) => { this.message(`Comparing the words of ${num(this.papers.length)} papers\u2026`, n / this.papers.length); await pause(); });
		this.session = new Session(corpus, { question: review.question, seed: review.seed });
		this.states.forEach((s, i) => this.teach(i, s));
		store.close();
		store.watch((event, type, ids) => this.outside(event, type, ids));
		this.stale = 0;
		this.history = [];
		this.skipped.clear();
		if (review.stopped && this.stage === TITLE) this.stage = FULL;
		this.pick();
		this.render();
	}

	teach(i, s) {
		this.session.remove(i, s.title === "duplicate" || !!this.gone[i]);
		this.session.decide(i, s.title === "include" || s.title === "maybe" ? 1 : s.title === "exclude" ? -1 : 0);
	}

	/* ---- numbers ---- */

	/** Papers that count: not trashed since the start. */
	*living() { for (let i = 0; i < this.papers.length; i++) if (!this.gone[i]) yield i; }

	numbers() {
		const n = { total: 0, unread: 0, include: 0, maybe: 0, exclude: 0, duplicate: 0, full: 0, fullOpen: 0, fullIn: 0, fullOut: 0, fullMissing: 0 };
		for (const i of this.living()) {
			const s = this.states[i];
			if (s.title === "duplicate") { n.duplicate++; continue; }
			n.total++;
			if (!s.title) { n.unread++; continue; }
			n[s.title]++;
			if (s.title === "exclude") continue;
			n.full++;
			if (!s.full) n.fullOpen++; else if (s.full === "include") n.fullIn++; else if (s.full === "exclude") n.fullOut++; else n.fullMissing++;
		}
		n.read = n.total - n.unread;
		return n;
	}

	/** Decisions in reading order. Those from another computer or tool come first: their order is not known. */
	sequence() {
		const order = readingOrder(this.review.log, TITLE), known = [], earlier = [];
		const byKey = new Map(this.papers.map((p, i) => [p.key, i]));
		for (const i of this.living()) {
			const t = this.states[i].title;
			if (t && t !== "duplicate" && !order.has(this.papers[i].key)) earlier.push(t);
		}
		for (const key of order.keys()) {
			const i = byKey.get(key), t = i === undefined || this.gone[i] ? null : this.states[i].title;
			if (t && t !== "duplicate") known.push(t);
		}
		return { known, earlier };
	}

	stopping() {
		const { known, earlier } = this.sequence(), n = this.numbers(), hit = (t) => (t === "exclude" ? 0 : 1);
		const before = { read: earlier.length, relevant: earlier.reduce((a, t) => a + hit(t), 0) }, found = known.map(hit), recall = this.review.recall;
		const p = stoppingP(found, n.total, recall, before);
		const run = found.length - 1 - found.lastIndexOf(1);
		return { p, recall, relevant: n.include + n.maybe, run, unread: n.unread, togo: p < 0.05 || !n.unread ? 0 : readsToGo(found, n.total, recall, before) };
	}

	/* ---- moving through papers ---- */

	queueFull() {
		const order = [...readingOrder(this.review.log, TITLE).keys()], rank = new Map(order.map((k, r) => [k, r]));
		return [...this.living()].filter((i) => ["include", "maybe"].includes(this.states[i].title))
			.sort((a, b) => (rank.get(this.papers[a].key) ?? -1) - (rank.get(this.papers[b].key) ?? -1) || a - b);
	}

	pick() {
		this.pinned = false;
		const next = () => {
			if (this.stage === FULL) return this.queueFull().find((i) => !this.states[i].full && !this.skipped.has(i)) ?? -1;
			if (this.review.order === "learned") return this.session.next(this.skipped);
			return this.session.mixed.find((i) => !this.states[i].title && !this.gone[i] && !this.skipped.has(i)) ?? -1;
		};
		this.current = next();
		if (this.current < 0 && this.skipped.size) { this.skipped.clear(); this.current = next(); }
	}

	go(stage, view = "read") {
		if (stage !== this.stage) { this.skipped.clear(); this.stage = stage; this.pick(); }
		else if (view === "read" && (this.view !== "read" || this.pinned)) this.pick();
		this.view = view;
		this.render();
	}

	openPaper(i, stage) {
		this.stage = stage;
		this.view = "read";
		this.current = i;
		this.pinned = true;
		this.render();
	}

	/* ---- decisions ---- */

	decide(decision, reason = "") {
		const i = this.current, stage = this.stage;
		if (i < 0 || this.view !== "read" || !this.store.editable) return;
		if (stage === FULL && decision === "exclude" && !reason) {
			this.say("Choose the reason first. The flow diagram needs one for every excluded full text.");
			root.querySelector(".why button")?.focus();
			return;
		}
		const before = this.states[i], after = { ...before, [stage]: decision, [stage + "Reason"]: reason };
		// Without an included title there is no full-text stage for this paper.
		if (stage === TITLE && (decision === "exclude" || decision === "duplicate")) { after.full = null; after.fullReason = ""; }
		this.history.push({ i, stage, before });
		this.set(i, stage, after);
		const back = this.pinned;
		this.pick();
		if (back) { this.view = "list"; this.render(); return; }
		this.refresh();
		this.say(`${WORD[decision]}${reason ? ", " + reason : ""}. ${this.current < 0 ? "No more papers in this step." : "Next: " + this.papers[this.current].title}`);
	}

	set(i, stage, state) {
		this.states[i] = state;
		this.review.log.push({ k: this.papers[i].key, s: stage, d: state[stage], r: state[stage + "Reason"] || undefined, t: new Date().toISOString() });
		this.teach(i, state);
		this.save(i, state);
	}

	save(i, state) {
		this.store.saveReview(this.review).catch((e) => this.fail(e));
		const { saving } = this, paper = this.papers[i];
		saving.set(paper.id, (saving.get(paper.id) || 0) + 1);
		const settled = () => { const n = saving.get(paper.id) - 1; if (n) saving.set(paper.id, n); else saving.delete(paper.id); return !n; };
		this.store.write(paper, this.review.label, state).then(settled, (e) => {
			// Zotero did not take it. Show what is really stored, unless a newer decision is on its way.
			if (settled()) {
				this.states[i] = this.store.state(paper, this.review.label);
				this.teach(i, this.states[i]);
			}
			this.fail(e, `The decision on \u201c${paper.title}\u201d was not saved.`);
			this.refresh();
		});
	}

	undo() {
		const last = this.history.pop();
		if (!last) return;
		this.stage = last.stage;
		this.set(last.i, last.stage, last.before);
		this.current = last.i;
		this.pinned = false;
		this.view = "read";
		this.render();
		this.say(`Taken back: ${this.papers[last.i].title}`);
	}

	skip() {
		if (this.current < 0 || this.pinned) return;
		this.skipped.add(this.current);
		this.pick();
		this.refresh();
		if (this.current >= 0) this.say(`Put off. Next: ${this.papers[this.current].title}`);
	}

	stop(on) {
		this.review.stopped = on;
		this.keep();
		this.go(on ? FULL : TITLE);
	}

	/** Something changed in Zotero itself: a tag, a deleted paper, a new one. */
	async outside(event, type, ids) {
		if (type === "collection-item") {
			if (event !== "add") return;
			const mine = ids.map((x) => String(x).split("-").map(Number)).filter(([c, id]) => c === collectionID && !this.at.has(id));
			if (mine.length) { this.stale += mine.length; this.update(); }
			return;
		}
		const hit = ids.map((id) => this.at.get(Number(id))).filter((i) => i !== undefined);
		if (!hit.length) return;
		await this.store.queue;
		let changed = false;
		for (const i of hit) {
			const paper = this.papers[i], item = event === "delete" ? null : Zotero.Items.get(paper.id), gone = !item || item.deleted ? 1 : 0;
			if (gone !== this.gone[i]) { this.gone[i] = gone; this.teach(i, this.states[i]); changed = true; }
			// While a newer decision waits to be saved, the tags are behind what is on the screen.
			if (gone || this.saving.has(paper.id)) continue;
			paper.tags = item.getTags().map((t) => t.tag);
			const now = this.store.state(paper, this.review.label), was = this.states[i];
			for (const stage of [TITLE, FULL]) {
				if (now[stage] === was[stage] && now[stage + "Reason"] === was[stage + "Reason"]) continue;
				this.review.log.push({ k: paper.key, s: stage, d: now[stage], r: now[stage + "Reason"] || undefined, t: new Date().toISOString() });
				changed = true;
			}
			this.states[i] = now;
			this.teach(i, now);
		}
		if (!changed) return;
		this.store.saveReview(this.review).catch((e) => this.fail(e));
		if (!this.pinned && (this.current < 0 || this.gone[this.current] || this.states[this.current][this.stage])) this.pick();
		if (this.pinned && this.gone[this.current]) this.pick();
		this.update();
	}

	/* ---- page ---- */

	say(text) { live.textContent = ""; live.textContent = text; }

	fail(error, text = "Something went wrong.") {
		Zotero.logError(error);
		this.problem = `${text} ${error?.message || error}`;
		this.render();
		this.say(this.problem);
	}

	/** Save the review's own file; decisions themselves are tags. */
	keep() { this.store.saveReview(this.review).catch((e) => this.fail(e)); }

	zoteroLog(error) { Zotero.logError(error); }

	/** Draw again after a change from outside, unless the settings are open. They draw the page when they close. */
	update() { if (this.canvas?.isConnected) this.render(); }

	render() {
		if (!this.papers) return;
		const field = document.activeElement, held = field?.id && root.contains(field) ? { id: field.id, from: field.selectionStart, to: field.selectionEnd } : null;
		this.tabs = {};
		const tab = (key, label, on, act) => { this.tabs[key] = h("span", { class: "n" }); return h("button", { type: "button", "aria-current": on ? "page" : null, onclick: act }, label, this.tabs[key]); };
		const reading = this.view === "read" && !this.pinned;
		const top = h("header", {}, h("h1", { title: this.store.name }, this.store.name),
			h("nav", { class: "tabs", "aria-label": "Steps" },
				tab("title", "Title and abstract", reading && this.stage === TITLE, () => this.go(TITLE)),
				tab("full", "Full text", reading && this.stage === FULL, () => this.go(FULL)),
				tab("list", "All papers", this.view === "list" || (this.view === "read" && this.pinned), () => this.backToList()),
				tab("report", "Report", this.view === "report", () => this.go(this.stage, "report"))),
			h("button", { type: "button", class: "plain tool", onclick: () => this.setup(this.review, false) }, icon("settings"), "Settings"));
		this.canvas = h("canvas", { role: "img" });
		this.stripText = h("div", { class: "key" });
		const notice = (cls, text, label, act, role) => h("div", { class: "notice " + cls, role }, h("span", {}, text), label && h("button", { type: "button", class: "link", onclick: act }, label));
		const notes = [
			this.problem && notice("bad", this.problem, "Close", () => { this.problem = ""; this.render(); }, "alert"),
			!this.store.editable && notice("", "You can read this group library but not change it, so decisions cannot be saved here."),
			this.stale && notice("", `${count(this.stale, "paper was", "papers were")} added to this collection.`, "Bring them in", () => this.load()),
		].filter(Boolean);
		const body = this.view === "list" ? listView(this) : this.view === "report" ? reportView(this) : readView(this);
		root.replaceChildren(top, ...notes, h("div", { class: "strip" }, this.canvas, this.stripText), ...body);
		this.refresh();
		// Someone may be typing.
		const again = held && document.getElementById(held.id);
		if (!again) return;
		again.focus({ preventScroll: true });
		if (held.from != null) again.setSelectionRange(held.from, held.to);
	}

	/** Update what changes with every decision. */
	refresh() {
		if (!this.papers || !this.canvas) return;
		const n = this.numbers();
		this.drawStrip(n);
		this.tabs.title.textContent = `${num(n.read)}/${num(n.total)}`;
		this.tabs.full.textContent = n.full ? `${num(n.full - n.fullOpen)}/${num(n.full)}` : "";
		this.canvas.setAttribute("aria-label", `${n.read} of ${n.total} papers read, in reading order: ${n.include} included, ${n.maybe} maybe, ${n.exclude} excluded`);
		const key = (color, height, text) => h("li", { style: `--c:var(${color});--h:${height}em` }, text);
		this.stripText.replaceChildren(h("span", {}, `${num(n.read)} of ${num(n.total)} papers read, in the order you read them`),
			h("ul", {}, key("--include", 1, `${num(n.include)} included`), key("--maybe", 0.68, `${num(n.maybe)} maybe`), key("--out", 0.36, `${num(n.exclude)} excluded`),
				n.duplicate ? h("li", { class: "bare" }, count(n.duplicate, "duplicate")) : null));
		if (this.view === "read") { fillSheet(this); fillSide(this, n); fillFooter(this); }
	}

	drawStrip(n = this.numbers()) {
		if (!this.canvas?.isConnected) return;
		const { known, earlier } = this.sequence();
		drawStrip(this.canvas, [...earlier, ...known], n.total);
	}

	backToList() { this.pinned = false; this.go(this.stage, "list"); }

	find() {
		if (this.view !== "list") this.backToList();
		const field = document.getElementById("search");
		field.focus();
		field.select();
	}

	why() {
		if (this.current < 0 || this.stage !== TITLE || this.review.order !== "learned") return null;
		return this.session.why(this.current);
	}

	askStop(s) {
		const text = (s.p < 0.05 ? "" : "The test does not support stopping yet, so relevant papers may be missed.\n\n") +
			`${count(s.unread, "paper")} will stay unread. In the flow diagram they are counted as set aside by an automation tool, as PRISMA 2020 asks. You can read on at any time.`;
		if (this.confirm("Stop title and abstract screening here?", text, "Stop here")) this.stop(true);
	}

	confirm(title, text, yes) {
		const p = Services.prompt, flags = p.BUTTON_POS_0 * p.BUTTON_TITLE_IS_STRING + p.BUTTON_POS_1 * p.BUTTON_TITLE_CANCEL;
		return p.confirmEx(window, "First Pass", title + "\n\n" + text, flags, yes, null, null, null, {}) === 0;
	}

	key(e) {
		const accel = (Zotero.isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey, typing = /^(input|textarea|select)$/i.test(e.target.localName) && e.target.type !== "checkbox";
		if (accel && !e.repeat) {
			// A window of its own has no menu, so these keys need to be handled here.
			const k = latin(e), act = k === "w" ? closeWindow : k === "z" && !typing && this.canvas?.isConnected ? () => this.undo()
				: k === "f" && this.papers && this.canvas?.isConnected ? () => this.find() : null;
			if (act) { e.preventDefault(); act(); }
			return;
		}
		if (e.key === "Escape" && this.pinned && this.view === "read") { e.preventDefault(); this.backToList(); return; }
		if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !this.papers || !this.canvas?.isConnected) return;
		if (typing || this.view !== "read") return;
		const k = latin(e), full = this.stage === FULL;
		const act = { i: () => this.decide("include"), e: () => this.decide("exclude"), u: () => this.undo(), l: () => this.skip(), o: () => this.files?.[0] && this.store.openFile(this.files[0].id),
			...(full ? { n: () => this.decide("not available") } : { m: () => this.decide("maybe"), d: () => this.decide("duplicate") }) }[k]
			|| (/^[1-9]$/.test(k) && this.review.reasons[k - 1] ? () => this.decide("exclude", this.review.reasons[k - 1]) : null);
		if (act) { e.preventDefault(); act(); }
	}
}

/** The key by its place when the keyboard is not a Latin one, or has its digits behind Shift as in France. */
function latin(e) {
	const k = e.key.toLowerCase();
	return /^[a-z0-9]$/.test(k) || e.shiftKey ? k : e.code.match(/^(?:Key|Digit|Numpad)([A-Z0-9])$/)?.[1].toLowerCase() ?? k;
}

const pause = () => new Promise((r) => setTimeout(r));

const app = window.firstPass = new App();
window.addEventListener("keydown", (e) => app.key(e));
window.addEventListener("resize", () => app.papers && app.drawStrip());
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => app.papers && app.drawStrip());

/** Follow the text size chosen in Zotero's settings. */
function textSize() {
	document.documentElement.style.fontSize = `${13 * Math.min(2, Math.max(0.8, Number(Zotero.Prefs.get("fontSize")) || 1))}px`;
	if (app.canvas?.isConnected && app.view === "list") app.render();
}
const sizeWatch = Zotero.Prefs.registerObserver("fontSize", textSize);
textSize();

function closeWindow() {
	if (window.dispatchEvent(new Event("close", { cancelable: true }))) window.close();
}
window.addEventListener("close", (e) => {
	// Let the last decision reach Zotero before the window goes away.
	if ((!app.store.pending && !app.saving.size) || app.closing) return;
	e.preventDefault();
	app.closing = true;
	Promise.allSettled([app.store.queue, app.store.flush()]).then(() => window.close());
});
window.addEventListener("unload", () => {
	app.store.close();
	Zotero.Prefs.unregisterObserver(sizeWatch);
	Zotero.Prefs.set("firstPass.window", JSON.stringify(window.windowState === 3 ? { width: window.outerWidth, height: window.outerHeight } : { full: window.windowState !== 2 }));
});
app.ready = app.start().catch((e) => {
	Zotero.logError(e);
	root.replaceChildren(h("div", { class: "middle" }, h("div", { class: "form" }, h("h1", {}, "First Pass could not open this collection."), h("p", {}, String(e?.message || e)), h("p", { class: "soft" }, "Close this window and try again. If it keeps happening, write to maxstudio.plugins@gmail.com."))));
});
