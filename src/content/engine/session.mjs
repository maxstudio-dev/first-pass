// The reading order: what to show next, given everything decided so far.

import { train, reasons, shuffled } from "./ranker.mjs";

/** Retrain after every decision at first, then a little less often: late decisions change less. */
export function trainingDue(decided, sinceTraining) {
	return sinceTraining >= Math.max(1, Math.floor(decided / 100));
}

export class Session {
	/** @param {{question?: string, seed?: number}} options */
	constructor(corpus, options = {}) {
		this.corpus = corpus;
		this.options = options;
		this.labels = new Int8Array(corpus.size);
		this.gone = new Uint8Array(corpus.size);
		this.decided = 0;
		this.since = Infinity;
		this.model = null;
		this.scores = null;
		this.setQuestion(options.question || "");
	}

	setQuestion(text) {
		this.question = text;
		const mixed = this.mixed = shuffled(this.corpus.size, this.options.seed || 1);
		this.known = this.corpus.question(text);
		const start = this.corpus.similarity(this.known);
		// Without any matching word the order is random, which is a fair way to begin.
		for (let k = 0; k < mixed.length; k++) start[mixed[k]] += k * 1e-9;
		this.startScores = start;
		this.scores = null;
	}

	/** label: 1 relevant, -1 not relevant, 0 back to unread */
	decide(i, label) {
		if (this.labels[i] === label) return;
		if (!this.labels[i]) this.decided++;
		if (!label) this.decided--;
		this.labels[i] = label;
		this.since++;
	}

	/** Take a record out of the reading order without learning from it, such as a duplicate. */
	remove(i, gone = true) {
		this.gone[i] = gone ? 1 : 0;
	}

	refresh(force = false) {
		if (!force && this.scores && !trainingDue(this.decided, this.since)) return;
		this.model = train(this.corpus, this.labels, this.options);
		this.scores = this.model ? this.corpus.score(this.model.weights, this.model.bias) : this.startScores;
		this.since = 0;
	}

	/** @returns {number} index of the record to read next, or -1. `skip` holds records put off for now. */
	next(skip) {
		this.refresh();
		// Until the first relevant record turns up, every second one comes at random: the question may be worded
		// in a way that keeps missing them.
		if (!this.model && this.known && this.decided % 2) {
			for (const i of this.mixed) if (!this.labels[i] && !this.gone[i] && !(skip && skip.has(i))) return i;
			return -1;
		}
		let best = -1;
		for (let i = 0; i < this.scores.length; i++) {
			if (this.labels[i] || this.gone[i] || (skip && skip.has(i))) continue;
			if (best < 0 || this.scores[i] > this.scores[best]) best = i;
		}
		return best;
	}

	why(i) {
		return this.model ? reasons(this.corpus, this.model, i) : null;
	}
}
