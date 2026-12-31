import test from "node:test";
import assert from "node:assert/strict";
import { Corpus, words, plain, singular } from "../src/content/engine/text.mjs";
import { train, reasons, shuffled } from "../src/content/engine/ranker.mjs";
import { Session, trainingDue } from "../src/content/engine/session.mjs";
import { hypergeometricCdf, stoppingP, readsToGo } from "../src/content/engine/stopping.mjs";
import { findDuplicates, cleanDoi } from "../src/content/engine/duplicates.mjs";
import { toTags, fromTags, isOurs, fromReviewAssistant, emptyState } from "../src/content/engine/tags.mjs";
import { countAll, flowSvg, toCsv, cell, methodsText } from "../src/content/engine/report.mjs";

const topics = {
	sleep: "insomnia sleep therapy cognitive behavioural treatment adults nights melatonin",
	fish: "salmon river temperature migration spawning habitat streams oxygen",
	steel: "steel corrosion alloy coating tensile fatigue welding strength",
};
function sample(n, seed = 3) {
	const names = Object.keys(topics), order = shuffled(n * 20, seed);
	return Array.from({ length: n }, (_, i) => {
		const kind = i % 10 === 0 ? "sleep" : names[1 + (i % 2)], w = topics[kind].split(" ");
		const pick = (k) => w[order[i * 20 + k] % w.length];
		return { title: `${pick(0)} ${pick(1)} report ${i}`, abstract: Array.from({ length: 14 }, (_, k) => pick(k + 2)).join(" "), kind };
	});
}

test("words: markup, accents, plurals, stop words and Asian text", () => {
	assert.equal(plain("<i>In vivo</i> &amp; <sub>2</sub>x"), "In vivo & 2 x");
	assert.deepEqual(words("The Therapies of Café-goers"), ["therapy", "cafe", "goer"]);
	assert.deepEqual(["analyses", "analysis", "virus", "stress", "biases", "class", "effects", "boxes", "gas"].map(singular), ["analysis", "analysis", "virus", "stress", "biase", "class", "effect", "box", "gas"]);
	assert.deepEqual(words("睡眠障害"), ["睡眠", "眠障", "障害"]);
	assert.deepEqual(words(null), []);
	assert.deepEqual(words("p < 0.05 and a > b"), ["05"]);
});

test("corpus: rows have length 1, single-use terms are dropped, building in steps gives the same", async () => {
	const recs = [...sample(60), { title: "", abstract: "" }, { title: "unrepeatable zyzzyva" }];
	const c = new Corpus(recs);
	assert.equal(c.size, 62);
	for (let i = 0; i < 60; i++) {
		let s = 0;
		for (let p = c.start[i]; p < c.start[i + 1]; p++) s += c.vals[p] ** 2;
		assert.ok(Math.abs(s - 1) < 1e-5);
	}
	assert.equal(c.start[61], c.start[60]);
	assert.equal(c.start[62], c.start[61]);
	assert.equal(c.question("zyzzyva"), null);
	const d = await Corpus.build(recs, async () => {});
	assert.deepEqual(d.ids, c.ids);
	assert.deepEqual(d.vals, c.vals);
	assert.ok([...Array(c.termCount).keys()].some((i) => c.name(i).includes(" ")));
});

test("learning puts the wanted topic first and can say why", () => {
	const recs = sample(200), c = new Corpus(recs), s = new Session(c, { question: "", seed: 5 });
	let read = 0, found = 0;
	while (found < 20) { const i = s.next(), y = recs[i].kind === "sleep"; s.decide(i, y ? 1 : -1); read++; found += y; }
	assert.ok(read < 45, `took ${read}`);
	const m = train(c, s.labels), why = reasons(c, m, 0);
	assert.ok(why.up.length > 0);
	assert.ok(why.up.every((r) => r.term.split(" ").some((w) => topics.sleep.includes(w.slice(0, 5)))), JSON.stringify(why.up));
});

test("session: question first, random mix until something is found, no repeats, undo, skip, removed", () => {
	const recs = sample(100), c = new Corpus(recs), s = new Session(c, { question: "systematic review of insomnia therapy", seed: 1 });
	assert.equal(recs[s.next()].kind, "sleep");
	const seen = new Set();
	for (let i; (i = s.next()) >= 0;) { assert.ok(!seen.has(i)); seen.add(i); s.decide(i, -1); }
	assert.equal(seen.size, 100);
	assert.equal(s.model, null);
	s.decide(4, 0);
	assert.equal(s.decided, 99);
	assert.equal(s.next(), 4);
	assert.equal(s.next(new Set([4])), -1);
	s.remove(4);
	assert.equal(s.next(), -1);
	s.remove(4, false);
	s.decide(4, 1);
	s.decide(4, 1);
	assert.equal(s.decided, 100);
	assert.equal(train(c, new Int8Array(100)), null);
	assert.ok(trainingDue(5, 1) && !trainingDue(500, 4) && trainingDue(500, 5));
});

test("the same decisions always give the same order", () => {
	const recs = sample(120), run = () => {
		const s = new Session(new Corpus(recs), { question: "salmon", seed: 9 }), o = [];
		for (let k = 0; k < 40; k++) { const i = s.next(); o.push(i); s.decide(i, recs[i].kind === "fish" ? 1 : -1); }
		return o;
	};
	assert.deepEqual(run(), run());
});

test("empty and tiny collections do not break", () => {
	assert.equal(new Session(new Corpus([]), {}).next(), -1);
	const s = new Session(new Corpus([{ title: "One paper" }]), { question: "one" });
	assert.equal(s.next(), 0);
	s.decide(0, 1);
	assert.equal(s.next(), -1);
});

test("hypergeometric values against known ones", () => {
	// scipy.stats.hypergeom.cdf(k, N, K, n)
	for (const [k, N, K, n, want] of [[0, 100, 5, 20, 0.31930944], [2, 500, 30, 100, 0.03972263], [3, 50, 10, 12, 0.82094352]]) {
		assert.ok(Math.abs(hypergeometricCdf(k, N, K, n) - want) < 1e-6, `${k} ${N} ${K} ${n}: ${hypergeometricCdf(k, N, K, n)}`);
	}
	assert.equal(hypergeometricCdf(5, 50, 5, 20), 1);
	assert.equal(hypergeometricCdf(0, 10, 8, 5), 0);
});

test("stopping: needs a finding, a long dry spell, and gives up nothing early", () => {
	assert.equal(stoppingP(new Array(500).fill(0), 1000), 1);
	const hits = [1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1];
	assert.ok(stoppingP(hits, 1000) > 0.05);
	const long = [...hits, ...new Array(950).fill(0)];
	assert.ok(stoppingP(long, 1000) < 0.05);
	assert.equal(stoppingP([1, 0, 0], 3), 0);
	const go = readsToGo(hits, 1000);
	assert.ok(stoppingP([...hits, ...new Array(go).fill(0)], 1000) < 0.05);
	assert.ok(stoppingP([...hits, ...new Array(go - 1).fill(0)], 1000) >= 0.05);
	assert.equal(readsToGo(long, 1000), 0);
	assert.equal(readsToGo([0, 0], 10), null);
	// decisions of unknown order count as read, but cannot be the dry spell
	assert.ok(stoppingP([], 1000, 0.95, { read: 960, relevant: 10 }) === 1);
	assert.ok(stoppingP(new Array(950).fill(0), 1000, 0.95, { read: 12, relevant: 10 }) < 0.05);
	// a lower goal is reached sooner
	assert.ok(readsToGo(hits, 1000, 0.8) < readsToGo(hits, 1000, 0.95));
});

test("duplicates: DOI, title and year, not a preprint with its own DOI", () => {
	assert.equal(cleanDoi("https://doi.org/10.1000/ABC.1."), "10.1000/abc.1");
	const t = "Effects of melatonin on sleep in older adults";
	assert.deepEqual([...findDuplicates([
		{ title: t, year: "2019", doi: "10.1000/x1" }, { title: "Other words here entirely now", doi: "https://doi.org/10.1000/X1" },
		{ title: t.toUpperCase() + ".", year: "2020" }, { title: t, year: "2012" }, { title: t, year: "2019", doi: "10.2000/y" },
		{ title: "Editorial" }, { title: "Editorial" }, { title: "" }, { title: "" },
	])], [-1, 0, 0, -1, -1, -1, -1, -1, -1]);
});

test("tags: there and back, two reviews side by side, reasons with odd characters", () => {
	const s = { title: "exclude", titleReason: "wrong: population (adults)", full: null, fullReason: "" };
	for (const label of ["", "Sleep"]) assert.deepEqual(fromTags(label, toTags(label, s)), s);
	assert.deepEqual(toTags("", { ...emptyState(), title: "include", full: "exclude", fullReason: "No control group" }), ["Screening: include", "Full text: exclude", "Full text reason: No control group"]);
	assert.deepEqual(fromTags("Sleep", ["Screening: include"]), emptyState());
	assert.deepEqual(fromTags("", ["Sleep \u00b7 Screening: include"]), emptyState());
	assert.ok(isOurs("", "Screening reason: x") && !isOurs("", "Screening tests") && !isOurs("", "Full text available"));
	assert.equal(fromTags("", ["Screening: exclude", "Screening: include"]).title, "include");
	assert.deepEqual(toTags("", emptyState()), []);
});

test("decisions of Zotero Review Assistant are understood", () => {
	const f = (...t) => { const s = fromReviewAssistant(t); return s && [s.title, s.titleReason, s.full, s.fullReason]; };
	assert.deepEqual(f("#Status: Included"), ["include", "", null, ""]);
	assert.deepEqual(f("#Status: Excluded", "#Status: Comments: animals"), ["exclude", "animals", null, ""]);
	assert.deepEqual(f("#Status: Unsure"), ["maybe", "", null, ""]);
	assert.deepEqual(f("#Status: Excluded", "#Status: PRISMA: Identification: Duplicated"), ["duplicate", "", null, ""]);
	assert.deepEqual(f("#Status: PRISMA: Eligibility: Not Eligible: No data"), ["include", "", "exclude", "No data"]);
	assert.equal(f("#Status: Pending"), null);
	assert.equal(f("sleep"), null);
});

const st = (title, full = null, fullReason = "", titleReason = "") => ({ title, titleReason, full, fullReason });

test("PRISMA numbers add up", () => {
	const states = [st("include", "include"), st("include", "exclude", "No data"), st("maybe", "exclude", "No data"), st("include", "not available"), st("maybe", "exclude"),
		...Array(10).fill(st("exclude")), st("duplicate"), ...Array(4).fill(st(null))];
	const c = countAll(states, { removedBefore: 7, registers: 3, otherRemoved: 1 }, true);
	assert.equal(c.databases + c.registers, c.duplicates + c.automation + c.otherRemoved + c.screened);
	assert.equal(c.screened, c.exclude + c.sought);
	assert.equal(c.sought, c.full.missing + c.assessed);
	assert.equal(c.assessed, c.full.include + c.reasons.reduce((a, r) => a + r.n, 0));
	assert.deepEqual(c.reasons, [{ reason: "No data", n: 2 }, { reason: "No reason recorded", n: 1 }]);
	assert.equal(c.draft, false);
	const d = countAll(states, { databases: "5" });
	assert.equal(d.draft, true);
	assert.equal(d.automation, 0);
	assert.equal(d.notes.length, 2);
	assert.equal(countAll([], {}).databases, 0);
	assert.equal(countAll([st("include")], { databases: "-4", removedBefore: "x" }).databases, 0);
});

test("flow diagram: every number, escaped text, wrapped long reasons", () => {
	const svg = flowSvg(countAll([st("include", "exclude", '<script>"a" & b</script> ' + "x".repeat(90)), st("include", "include")], {}, false));
	assert.ok(svg.includes("Studies included in review (n = 1)"));
	assert.ok(!svg.includes("<script"));
	assert.ok(svg.includes("&lt;script&gt;"));
	for (const m of svg.matchAll(/<text[^>]*>([^<]*)</g)) assert.ok(m[1].replace(/&\w+;|&#39;/g, "x").length <= 44, m[1]);
	assert.ok(!svg.includes("Draft"));
	assert.ok(flowSvg(countAll([st(null)])).includes("Draft"));
});

test("CSV: quotes, line breaks, formulas", () => {
	assert.equal(cell('a "b", c'), '"a ""b"", c"');
	assert.equal(cell("=1+1"), "'=1+1");
	assert.equal(cell("two\nlines"), '"two\nlines"');
	assert.equal(cell(null), "");
	assert.equal(toCsv([["a", 1]]), "\ufeffa,1\r\n");
});

test("methods text claims the test only when it was passed", () => {
	const c = countAll([st("include", "include"), st("exclude"), st(null)], {}, true), base = { zotero: "11.0", version: "1.0.0", order: "learned", stopped: true, recall: 0.95 };
	assert.match(methodsText(c, { ...base, p: 0.01 }), /indicated that at least 95%/);
	assert.match(methodsText(c, { ...base, p: 0.4 }), /did not support/);
	assert.match(methodsText(c, { ...base, p: 1, order: "random" }), /random order/);
});

test("p is never shown as the limit it stayed below", async () => {
	const { showP } = await import("../src/content/engine/stopping.mjs");
	assert.deepEqual([0.0496, 0.0312, 0.00004, 0.05, 0.2].map(showP), ["< 0.05", "= 0.031", "< 0.001", "= 0.050", "= 0.200"]);
});
