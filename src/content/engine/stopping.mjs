// When has enough been read?
// The test of Callaghan and Müller-Hansen, "Statistical stopping criteria for automated screening in
// systematic reviews", Systematic Reviews 9:273 (2020). It asks: if records from some point on had been
// drawn at random, how surprising would it be to find so few relevant ones while many are still missing?

const LOG = [0, 0];
function logFactorial(n) {
	for (let i = LOG.length; i <= n; i++) LOG.push(LOG[i - 1] + Math.log(i));
	return LOG[n];
}
const logChoose = (n, k) => logFactorial(n) - logFactorial(k) - logFactorial(n - k);

/** Chance of at most k marked balls when n are drawn from an urn of N with K marked ones. */
export function hypergeometricCdf(k, N, K, n) {
	const low = Math.max(0, n - (N - K)), high = Math.min(n, K);
	if (k < low) return 0;
	if (k >= high) return 1;
	const all = logChoose(N, n);
	let sum = 0;
	for (let i = k, before = 0; i >= low; i--) {
		const term = Math.exp(logChoose(K, i) + logChoose(N - K, n - i) - all);
		sum += term;
		// Past the peak the terms only get smaller: stop when they no longer matter.
		if (term < before && term < sum * 1e-12) break;
		before = term;
	}
	return Math.min(1, sum);
}

/**
 * @param {ArrayLike<0|1>} found  decisions in reading order, 1 for relevant
 * @param {number} total          all records, read and unread
 * @param {number} recall         share of the relevant records that should have been found
 * @param {{read: number, relevant: number}} [earlier]  decisions whose order is not known. They count as
 *                                read, but the test never looks inside them.
 * @returns {number} p-value: below 0.05 means "at least this share has been found" is well supported
 */
export function stoppingP(found, total, recall = 0.95, earlier = { read: 0, relevant: 0 }) {
	const known = found.length, read = known + earlier.read;
	let relevant = earlier.relevant;
	for (let i = 0; i < known; i++) relevant += found[i];
	if (read >= total) return 0;
	if (!relevant) return 1;
	let since = 0, best = 1;
	for (let n = 1; n <= known; n++) {
		since += found[known - n];
		const urn = total - read + n;
		const missing = Math.floor(relevant / recall - (relevant - since) + 1);
		if (missing > urn) return 0;
		// Where hits are as frequent as in the rest, the value cannot be small. Skip the arithmetic.
		if (since > 5 && since > (n * missing) / urn) continue;
		const p = hypergeometricCdf(since, urn, missing, n);
		if (p < best) best = p;
	}
	return best;
}

/** How many more records in a row without a hit would be enough? null when only reading all of them is. */
export function readsToGo(found, total, recall = 0.95, earlier = { read: 0, relevant: 0 }, level = 0.05) {
	const left = total - found.length - earlier.read;
	const enough = (extra) => stoppingP(extra ? [...found, ...new Array(extra).fill(0)] : found, total, recall, earlier) < level;
	if (left <= 0 || enough(0)) return 0;
	let low = 0, high = left;
	while (high - low > 1) {
		const mid = (low + high) >> 1;
		if (enough(mid)) high = mid; else low = mid;
	}
	return high >= left ? null : high;
}

/** p for people: never rounded up to the limit it stayed below. */
export function showP(p) {
	if (p < 0.001) return "< 0.001";
	const t = p.toFixed(3);
	return p < 0.05 && t === "0.050" ? "< 0.05" : "= " + t;
}
