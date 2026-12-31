// Turns titles and abstracts into sparse, weighted word vectors.

const STOP = new Set(("a an and are as at be been but by can could did do does for from had has have he her his how i if in into is it its " +
	"may might more most no nor not of on or our out over she should so some such than that the their them then there these they this those " +
	"through to too under up us very was we were what when where which while who will with within without would you your also both each " +
	"between during after before because about against all any only other same own here however thus therefore et al using used use").split(" "));

/** Words that describe a review rather than its subject. They are ignored in the review question. */
const REVIEW_WORDS = new Set(("systematic scoping review literature meta analysis metaanalysis study evidence based protocol relevant " +
	"include included exclude excluded criteria question paper article research").split(" "));

const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;
const WORD = /[\p{L}\p{N}]+/gu;

/** Remove markup that databases leave in titles and abstracts. */
export function plain(text) {
	return String(text ?? "")
		.replace(/<\/?[a-z][^<>]{0,200}>/gi, " ")
		.replace(/&(nbsp|amp|lt|gt|quot|#39|apos);/g, (m, n) => ({ nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'" }[n]))
		.replace(/\s+/g, " ")
		.trim();
}

/** Lower-case, without accents, so "Café" and "cafe" are the same word. */
export function fold(text) {
	return text.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase();
}

/** Singular and plural count as one word: therapies, therapy; effects, effect; analyses, analysis. */
export function singular(w) {
	if (w.length < 5 || !w.endsWith("s") || /(ss|us|is)$/.test(w)) return w;
	if (w.endsWith("ies")) return w.slice(0, -3) + "y";
	if (w.endsWith("yses")) return w.slice(0, -2) + "is";
	if (/(sses|shes|ches|xes|zes)$/.test(w)) return w.slice(0, -2);
	return w.slice(0, -1);
}

/** Words of a text. Chinese, Japanese and Korean runs are cut into pairs of characters. */
export function words(text) {
	const out = [];
	for (const m of fold(plain(text)).normalize("NFKC").matchAll(WORD)) {
		const w = m[0];
		if (CJK.test(w)) {
			if (w.length === 1) out.push(w);
			for (let i = 0; i + 1 < w.length; i++) out.push(w.slice(i, i + 2));
		}
		else if (w.length > 1 && !STOP.has(w)) {
			out.push(singular(w));
		}
	}
	return out;
}

const PAIR = 67108864; // 2^26: two word numbers fit into one exact number

/**
 * Word vectors of all records, in one compact matrix. Terms are single words and pairs of neighbours.
 * Rows have length 1. Terms found in one record only are left out: they cannot tell records apart.
 *
 * Use Corpus.build() for large sets, so the window stays responsive.
 */
export class Corpus {
	#words = new Map();
	#pairs = new Map();
	#names = [];
	#parts = []; // for a pair: its two words
	#df = [];
	#rows = [];

	constructor(records = []) {
		if (records.length) {
			for (const r of records) this.add(r);
			this.finish();
		}
	}

	/** @param {(done: number) => void} progress  called about 60 times a second, may return a promise */
	static async build(records, progress) {
		const corpus = new Corpus();
		let last = Date.now();
		for (let i = 0; i < records.length; i++) {
			corpus.add(records[i]);
			if (Date.now() - last > 16) {
				await progress(i + 1);
				last = Date.now();
			}
		}
		corpus.finish();
		return corpus;
	}

	#term(map, key, make) {
		let id = map.get(key);
		if (id === undefined && make) {
			id = this.#names.length;
			map.set(key, id);
			this.#names.push(typeof key === "string" ? key : null);
			this.#parts.push(typeof key === "string" ? null : [Math.floor(key / PAIR), key % PAIR]);
			this.#df.push(0);
		}
		return id;
	}

	#count(list, counts, make) {
		let before = -1;
		for (const w of list) {
			const id = this.#term(this.#words, w, make);
			if (id === undefined) { before = -1; continue; }
			counts.set(id, (counts.get(id) || 0) + 1);
			if (before >= 0) {
				const pair = this.#term(this.#pairs, before * PAIR + id, make);
				if (pair !== undefined) counts.set(pair, (counts.get(pair) || 0) + 1);
			}
			before = id;
		}
		return counts;
	}

	add(record) {
		const counts = new Map();
		this.#count(words(record.title), counts, true);
		this.#count(words(record.abstract), counts, true);
		for (const k of record.keywords || []) this.#count(words(k), counts, true);
		for (const id of counts.keys()) this.#df[id]++;
		this.#rows.push(counts);
	}

	finish() {
		const n = this.size = this.#rows.length, max = Math.max(2, n * 0.9);
		// Most terms occur in one record only. Drop them and number the rest again, words before pairs.
		const df = this.#df, keep = (id) => df[id] >= 2 && df[id] <= max;
		const isPart = new Uint8Array(df.length);
		for (const [key, id] of this.#pairs) if (keep(id)) { isPart[Math.floor(key / PAIR)] = 1; isPart[key % PAIR] = 1; }
		const renumber = new Int32Array(df.length).fill(-1), names = [], parts = [], idf = [], wordMap = new Map(), pairMap = new Map();
		const move = (id, name, part) => {
			renumber[id] = idf.length;
			names.push(name); parts.push(part);
			idf.push(keep(id) ? Math.log((1 + n) / (1 + df[id])) + 1 : 0);
		};
		for (const [w, id] of this.#words) if (keep(id) || isPart[id]) { move(id, w, null); wordMap.set(w, renumber[id]); }
		for (const [key, id] of this.#pairs) {
			if (!keep(id)) continue;
			const first = renumber[Math.floor(key / PAIR)], second = renumber[key % PAIR];
			move(id, null, [first, second]);
			pairMap.set(first * PAIR + second, renumber[id]);
		}
		this.#words = wordMap; this.#pairs = pairMap; this.#names = names; this.#parts = parts; this.#df = [];
		this.idf = Float64Array.from(idf);
		this.termCount = idf.length;

		let total = 0;
		for (const c of this.#rows) for (const id of c.keys()) if (keep(id)) total++;
		this.start = new Int32Array(n + 1);
		this.ids = new Int32Array(total);
		this.vals = new Float32Array(total);
		let at = 0;
		for (let i = 0; i < n; i++) {
			const counts = new Map();
			for (const [id, k] of this.#rows[i]) if (keep(id)) counts.set(renumber[id], k);
			const row = this.#weigh(counts);
			this.ids.set(row.ids, at);
			this.vals.set(row.vals, at);
			at += row.ids.length;
			this.start[i + 1] = at;
			this.#rows[i] = null;
		}
		this.#rows = [];
	}

	#weigh(counts) {
		const ids = [], vals = [];
		let sum = 0;
		for (const [id, n] of counts) {
			if (!this.idf[id]) continue;
			const v = (1 + Math.log(n)) * this.idf[id];
			ids.push(id); vals.push(v);
			sum += v * v;
		}
		const len = Math.sqrt(sum) || 1;
		return { ids: Int32Array.from(ids), vals: Float32Array.from(vals, (v) => v / len) };
	}

	name(id) {
		return this.#names[id] ?? this.#parts[id].map((p) => this.#names[p]).join(" ");
	}

	/** The review question as a word vector, or null when none of its words occur in the records. */
	question(text) {
		const row = this.#weigh(this.#count(words(text).filter((w) => !REVIEW_WORDS.has(w)), new Map(), false));
		return row.ids.length ? row : null;
	}

	/** Similarity (0 to 1) of every record to a vector made by question(). */
	similarity(vector) {
		const weights = new Float64Array(this.termCount);
		if (vector) vector.ids.forEach((id, k) => { weights[id] = vector.vals[k]; });
		return this.score(weights, 0);
	}

	score(weights, bias) {
		const out = new Float64Array(this.size);
		for (let i = 0; i < this.size; i++) {
			let s = bias;
			for (let p = this.start[i], e = this.start[i + 1]; p < e; p++) s += weights[this.ids[p]] * this.vals[p];
			out[i] = s;
		}
		return out;
	}
}
