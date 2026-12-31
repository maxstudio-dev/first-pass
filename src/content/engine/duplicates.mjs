// Finds records that are probably the same paper twice. It only points them out, a person decides.

import { fold, plain } from "./text.mjs";

export function cleanDoi(text) {
	const m = /10\.\d{4,9}\/\S+/.exec(String(text || "").toLowerCase());
	return m ? m[0].replace(/[.,;)\]]+$/, "") : "";
}

const squeeze = (text) => fold(plain(text)).replace(/[^\p{L}\p{N}]+/gu, "");

/** @returns {Int32Array} for each record the index of the earlier one it repeats, or -1 */
export function findDuplicates(records) {
	const out = new Int32Array(records.length).fill(-1), dois = new Map(), titles = new Map();
	records.forEach((r, i) => {
		const doi = cleanDoi(r.doi), title = squeeze(r.title), year = parseInt(r.year, 10) || 0;
		let twin = doi && dois.has(doi) ? dois.get(doi) : -1;
		if (twin < 0 && title.length >= 20) {
			for (const j of titles.get(title) || []) {
				const o = records[j], y = parseInt(o.year, 10) || 0, d = cleanDoi(o.doi);
				if (year && y && Math.abs(year - y) > 1) continue;
				// Two different DOIs: a preprint or an erratum, not a repeated record.
				if (doi && d && doi !== d) continue;
				twin = j;
				break;
			}
		}
		if (twin >= 0) { out[i] = twin; return; }
		if (doi) dois.set(doi, i);
		if (title.length >= 20) titles.set(title, [...(titles.get(title) || []), i]);
	});
	return out;
}
