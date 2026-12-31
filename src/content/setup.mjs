// The first page, and later the settings.

import { h, count, num } from "./dom.mjs";

export function setupView(app, review, papers, first, done) {
	const { store } = app;
	const own = new Set(store.collection.getChildItems(true));
	const inside = () => (sub?.checked ? papers : papers.filter((p) => own.has(p.id)));
	const older = papers.filter((p) => store.olderDecision(p) && !store.state(p, review.label).title).length;
	const facts = h("p", { class: "facts soft" });
	const question = h("textarea", { id: "question", rows: 4, "aria-describedby": "question-help", placeholder: "For example: Does cognitive behavioural therapy improve sleep in adults with insomnia? Randomised trials only." });
	question.value = review.question;
	const reasons = h("textarea", { id: "reasons", rows: 6, "aria-describedby": "reasons-help" });
	reasons.value = review.reasons.join("\n");
	const label = h("input", { type: "text", id: "label", value: review.label, placeholder: "Leave empty for one review", maxlength: 40, "aria-describedby": "label-help" });
	const learned = h("input", { type: "radio", name: "order", id: "learned", checked: review.order === "learned" });
	const random = h("input", { type: "radio", name: "order", id: "random", checked: review.order !== "learned" });
	const sub = store.hasSubcollections ? h("input", { type: "checkbox", id: "sub", checked: review.subcollections, onchange: () => describe() }) : null;
	const take = first && older ? h("input", { type: "checkbox", id: "older", checked: true }) : null;
	const problem = h("p", { class: "problem", role: "alert", hidden: true });
	const refuse = (text, field) => { problem.textContent = text; problem.hidden = false; field.closest(".row2").lastElementChild.append(problem); field.focus(); };

	function describe() {
		const list = inside(), bare = list.filter((p) => !p.abstract).length, decided = list.filter((p) => store.state(p, review.label).title).length;
		facts.textContent = !list.length ? "This collection has no papers yet. Import your search results into it first."
			: `${count(list.length, "paper")}${bare ? `, ${num(bare)} of them without an abstract` : ""}.` +
				(first && decided ? ` ${count(decided, "paper")} already carry decisions from First Pass. They will be used.` : "");
	}
	describe();

	const start = h("button", { type: "submit", form: "setup", class: "main", disabled: first && !papers.length }, first ? "Start screening" : "Save");
	const row = (id, name, help, ...fields) => h("div", { class: "row2" }, h("div", {}, h("label", { class: "head", for: id }, name), help && h("p", { class: "soft", id: id + "-help" }, help)), h("div", {}, ...fields));
	const choice = (input, text, more) => h("label", { class: "choice" }, input, h("span", {}, text, more && h("small", {}, more)));
	const form = h("form", { class: "form", id: "setup", onsubmit: async (e) => {
		e.preventDefault();
		const list = [...new Set(reasons.value.split("\n").map((r) => r.replace(/\s+/g, " ").trim()).filter(Boolean))];
		if (list.length > 9) { refuse("Use up to nine reasons, so that each has its own number key.", reasons); return; }
		const name = label.value.replace(/\s+/g, " ").trim();
		if (/[:\u00b7]/.test(name)) { refuse("The name cannot contain a colon or a middle dot.", label); return; }
		start.disabled = true;
		review.question = question.value.trim();
		review.reasons = list;
		review.order = learned.checked ? "learned" : "random";
		review.subcollections = !!sub?.checked;
		if (first) review.label = name;
		try { await done(!!take?.checked); }
		catch (x) { start.disabled = false; app.zoteroLog(x); refuse(`That did not work. ${x?.message || x}`, question); }
	} },
	h("h1", {}, first ? `Screen \u201c${store.name}\u201d` : "Settings"), facts,
	row("question", "What are you looking for?", "Your question or inclusion criteria. It sets the order until you have included a paper. After that, your decisions do.", question),
	h("fieldset", { class: "row2", "aria-labelledby": "order-head" }, h("div", {}, h("span", { class: "head", id: "order-head" }, "Order of the papers")),
		h("div", {}, choice(learned, "Most likely first", "Learns from every decision you make. It never decides for you."), choice(random, "Random"))),
	row("reasons", "Reasons to exclude", "One per line, up to nine. Keys 1 to 9 exclude a paper with that reason.", reasons),
	(sub || take) && h("div", { class: "row2", role: "group", "aria-label": "Papers" }, h("div", {}, h("span", { class: "head" }, "Papers")),
		h("div", {}, sub && choice(sub, "Include papers from subcollections"), take && choice(take, `Take over ${count(older, "decision")} made with Zotero Review Assistant`, "Its tags stay as they are."))),
	first && row("label", "Name for the tags", "Only needed when the same papers are screened for more than one review.", label));
	return [h("div", { class: "middle" }, form),
		h("div", { class: "bottom" }, h("div", {},
			h("p", {}, first ? "Decisions are saved as tags in Zotero, such as \u201cScreening: include\u201d. Nothing is sent anywhere." : ""),
			!first && h("button", { type: "button", onclick: () => app.render() }, "Cancel"), start))];
}
