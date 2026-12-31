// Replays published reviews from the SYNERGY dataset (CC0, doi:10.34894/HE6NAQ).
// node test/bench.mjs <folder with json files> [--opt '{"C":0.2}'] [--stop] name name ...
import fs from "node:fs";
import path from "node:path";
import { Corpus } from "../src/content/engine/text.mjs";
import { Session } from "../src/content/engine/session.mjs";
import { stoppingP } from "../src/content/engine/stopping.mjs";

const args = process.argv.slice(2), dir = args.shift();
let opt = {}, stop = false;
const names = [];
while (args.length) {
	const a = args.shift();
	if (a === "--opt") opt = JSON.parse(args.shift()); else if (a === "--stop") stop = true; else names.push(a);
}
for (const n of names) {
	const recs = JSON.parse(fs.readFileSync(path.join(dir, n + ".json"), "utf8"));
	const question = JSON.parse(fs.readFileSync(path.join(dir, "titles.json"), "utf8"))[n] || "";
	const t0 = performance.now();
	const corpus = new Corpus(recs.map((r) => ({ title: r.t, abstract: r.a })));
	const built = performance.now() - t0;
	const s = new Session(corpus, { question, seed: 7, ...opt });
	const total = recs.reduce((a, r) => a + r.l, 0), found = [];
	let hit = 0, at95 = 0, at100 = 0, at10 = 0, first = 0, slow = 0, sum = 0, stopAt = 0, stopRecall = 0;
	const goal = Math.ceil(total * 0.95);
	while (found.length < recs.length) {
		const t = performance.now();
		const i = s.next();
		const took = performance.now() - t; sum += took; if (took > slow) slow = took;
		s.decide(i, recs[i].l ? 1 : -1);
		found.push(recs[i].l); hit += recs[i].l;
		if (hit && !first) first = found.length;
		if (!at95 && hit >= goal) at95 = found.length;
		if (found.length === Math.ceil(recs.length / 10)) at10 = hit / total;
		if (stop && !stopAt && found.length % 25 === 0 && stoppingP(found, recs.length) < 0.05) { stopAt = found.length; stopRecall = hit / total; }
		if (hit === total && (!stop || stopAt)) { at100 ||= found.length; break; }
		if (hit === total) at100 ||= found.length;
	}
	console.log(JSON.stringify({ n, size: recs.length, incl: total, first, read95: +(at95 / recs.length).toFixed(3), read100: +(at100 / recs.length).toFixed(3),
		recall10: +at10.toFixed(3), build: Math.round(built), avg: +(sum / found.length).toFixed(1), max: Math.round(slow),
		...(stop ? { stopAt: +((stopAt || recs.length) / recs.length).toFixed(3), stopRecall: +(stopAt ? stopRecall : 1).toFixed(3) } : {}) }));
}
