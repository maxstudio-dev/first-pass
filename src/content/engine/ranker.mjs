// Learns from include and exclude decisions which unread records look most like the included ones.
// A linear support vector machine, trained by dual coordinate descent (Hsieh et al., 2008).

export const DEFAULTS = { C: 0.03, balance: 9.8, rounds: 60, tolerance: 0.01 };

/** Small repeatable random numbers, so the same decisions always give the same order. */
export function random(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function shuffled(n, seed) {
	const next = random(seed), a = Array.from({ length: n }, (_, i) => i);
	for (let i = n - 1; i > 0; i--) {
		const j = Math.floor(next() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

/**
 * @param {Corpus} corpus
 * @param {Int8Array} labels  1 relevant, -1 not relevant, 0 unread
 * @returns {{weights: Float64Array, bias: number} | null}  null without both kinds of decisions
 */
export function train(corpus, labels, options = {}) {
	const { C, balance, rounds, tolerance } = { ...DEFAULTS, ...options };
	const rows = [];
	let pos = 0;
	for (let i = 0; i < labels.length; i++) {
		if (!labels[i]) continue;
		if (labels[i] > 0) pos++;
		const a = corpus.start[i], b = corpus.start[i + 1];
		rows.push({ y: labels[i], ids: corpus.ids.subarray(a, b), vals: corpus.vals.subarray(a, b), weight: 1 });
	}
	const neg = rows.length - pos;
	if (!neg || !pos) return null;
	// Included records are few, so each one counts for more. Weights average 1 over all decisions.
	const wPos = (rows.length * balance) / (balance * pos + neg), wNeg = wPos / balance;
	for (const r of rows) r.weight = r.y > 0 ? wPos : wNeg;

	const w = new Float64Array(corpus.termCount);
	let b = 0;
	for (const r of rows) {
		r.alpha = 0;
		r.diag = 1 / (2 * C * r.weight);
		r.q = 1 + r.diag;
		for (let p = 0; p < r.vals.length; p++) r.q += r.vals[p] * r.vals[p];
	}
	const order = rows.slice(), next = random(rows.length);
	for (let round = 0; round < rounds; round++) {
		for (let i = order.length - 1; i > 0; i--) {
			const j = Math.floor(next() * (i + 1)), t = order[i];
			order[i] = order[j]; order[j] = t;
		}
		let worst = 0;
		for (const r of order) {
			const { ids, vals, y } = r;
			let s = b;
			for (let p = 0; p < ids.length; p++) s += w[ids[p]] * vals[p];
			const g = y * s - 1 + r.diag * r.alpha;
			const pg = r.alpha === 0 ? Math.min(g, 0) : g;
			if (Math.abs(pg) > worst) worst = Math.abs(pg);
			if (pg === 0) continue;
			const old = r.alpha;
			r.alpha = Math.max(old - g / r.q, 0);
			const d = (r.alpha - old) * y;
			if (d) {
				for (let p = 0; p < ids.length; p++) w[ids[p]] += d * vals[p];
				b += d;
			}
		}
		if (worst < tolerance) break;
	}
	return { weights: w, bias: b };
}

/** The words that move one record up or down the most, for the "why is this next" line. */
export function reasons(corpus, model, row, count = 6) {
	const parts = [];
	for (let p = corpus.start[row]; p < corpus.start[row + 1]; p++) {
		const v = model.weights[corpus.ids[p]] * corpus.vals[p];
		if (v) parts.push({ term: corpus.name(corpus.ids[p]), value: v });
	}
	parts.sort((a, b) => b.value - a.value);
	const pick = (list) => {
		const out = [];
		for (const x of list) {
			// "sleep quality" already says "sleep": do not list a word and its pair.
			if (out.some((o) => o.term.split(" ").some((t) => x.term.split(" ").includes(t)))) continue;
			out.push(x);
			if (out.length === count) break;
		}
		return out;
	};
	return { up: pick(parts.filter((x) => x.value > 0)), down: pick(parts.filter((x) => x.value < 0).reverse()) };
}
