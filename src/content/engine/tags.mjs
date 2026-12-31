// Decisions are kept as ordinary Zotero tags. They sync, show in the tag selector and outlive this plugin.

export const TITLE = "title", FULL = "full";
const HEAD = { [TITLE]: "Screening", [FULL]: "Full text" };
export const DECISIONS = {
	[TITLE]: ["include", "maybe", "exclude", "duplicate"],
	[FULL]: ["include", "exclude", "not available"],
};

const start = (label) => (label ? label.trim() + " \u00b7 " : "");

export function emptyState() {
	return { title: null, titleReason: "", full: null, fullReason: "" };
}

/** All tags for a state. */
export function toTags(label, state) {
	const out = [];
	for (const stage of [TITLE, FULL]) {
		if (!state[stage]) continue;
		out.push(`${start(label)}${HEAD[stage]}: ${state[stage]}`);
		const reason = state[stage + "Reason"];
		if (state[stage] === "exclude" && reason) out.push(`${start(label)}${HEAD[stage]} reason: ${reason}`);
	}
	return out;
}

/** Is this tag one of ours, for this review? */
export function isOurs(label, tag) {
	return Object.values(HEAD).some((h) => tag.startsWith(`${start(label)}${h}: `) || tag.startsWith(`${start(label)}${h} reason: `));
}

/** Read the state back from an item's tags. With contradictory tags the more careful one wins: include, maybe, exclude. */
export function fromTags(label, tags) {
	const state = emptyState();
	for (const stage of [TITLE, FULL]) {
		const head = `${start(label)}${HEAD[stage]}`;
		state[stage] = DECISIONS[stage].find((d) => tags.includes(`${head}: ${d}`)) || null;
		if (state[stage] === "exclude") {
			const r = tags.find((t) => t.startsWith(`${head} reason: `));
			if (r) state[stage + "Reason"] = r.slice(head.length + 9);
		}
	}
	return state;
}

/** Tags of the older plugin "Zotero Review Assistant" with its standard settings. */
export function fromReviewAssistant(tags) {
	const has = (t) => tags.includes(t), state = emptyState(), P = "#Status: PRISMA: ";
	const comment = tags.find((t) => t.startsWith("#Status: Comments: "))?.slice(19) || "";
	const custom = tags.find((t) => t.startsWith(P + "Eligibility: Not Eligible: "))?.slice((P + "Eligibility: Not Eligible: ").length) || "";
	if (has(P + "Identification: Duplicated")) { state.title = "duplicate"; return state; }
	if (has(P + "Included: Study") || has(P + "Included: Report")) { state.title = state.full = "include"; return state; }
	if (has(P + "Retrieval: Not Retrieved")) { state.title = "include"; state.full = "not available"; return state; }
	if (custom || tags.some((t) => t.startsWith(P + "Eligibility: Not Eligible"))) {
		return { title: "include", titleReason: "", full: "exclude", fullReason: custom || comment };
	}
	if (has(P + "Screening: Excluded Before Screening") || has("#Status: Excluded")) { state.title = "exclude"; state.titleReason = comment; return state; }
	if (has("#Status: Included")) { state.title = "include"; return state; }
	if (has("#Status: Unsure")) { state.title = "maybe"; return state; }
	return null;
}
