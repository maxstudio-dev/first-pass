// Numbers, flow diagram, table and methods text.

import { showP } from "./stopping.mjs";

const n0 = (v) => (Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : 0);

/**
 * @param {Array<{title, titleReason, full, fullReason}>} states  one per record in the review
 * @param {object} typed  numbers only the reviewer knows:
 *   databases, registers, removedBefore (duplicates deleted earlier), otherRemoved, studies
 * @param {boolean} stopped  the reviewer ended title screening on purpose with records unread
 */
export function countAll(states, typed = {}, stopped = false) {
	const c = { records: states.length, unread: 0, duplicate: 0, include: 0, maybe: 0, exclude: 0 };
	const full = { include: 0, exclude: 0, missing: 0, open: 0 }, reasons = new Map(), titleReasons = new Map();
	for (const s of states) {
		if (!s.title) { c.unread++; continue; }
		c[s.title]++;
		if (s.title === "exclude" && s.titleReason) titleReasons.set(s.titleReason, (titleReasons.get(s.titleReason) || 0) + 1);
		if (s.title !== "include" && s.title !== "maybe") continue;
		if (s.full === "include") full.include++;
		else if (s.full === "exclude") {
			full.exclude++;
			const r = s.fullReason || "No reason recorded";
			reasons.set(r, (reasons.get(r) || 0) + 1);
		}
		else if (s.full === "not available") full.missing++;
		else full.open++;
	}
	const byCount = (m) => [...m].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n || a.reason.localeCompare(b.reason));
	const removedBefore = n0(typed.removedBefore), otherRemoved = n0(typed.otherRemoved), registers = n0(typed.registers);
	const expected = states.length + removedBefore + otherRemoved;
	const databases = typed.databases === "" || typed.databases == null ? Math.max(0, expected - registers) : n0(typed.databases);
	const notes = [], have = (n) => `${n} ${n === 1 ? "paper has" : "papers have"}`;
	if (c.unread && !stopped) notes.push(`${have(c.unread)} no decision yet.`);
	if (full.open) notes.push(`${have(full.open)} no full-text decision yet.`);
	if (databases + registers !== expected) {
		notes.push(`Databases and registers add up to ${databases + registers}, but ${expected} records are accounted for.`);
	}
	return {
		...c, full, reasons: byCount(reasons), titleReasons: byCount(titleReasons), databases, registers,
		duplicates: c.duplicate + removedBefore, automation: stopped ? c.unread : 0, otherRemoved,
		screened: c.include + c.maybe + c.exclude, sought: c.include + c.maybe,
		assessed: full.include + full.exclude, studies: typed.studies === "" || typed.studies == null ? full.include : n0(typed.studies),
		reports: full.include, draft: notes.length > 0, notes,
	};
}

const esc = (t) => String(t).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]))
	// Characters that are not allowed in XML at all would make the file unreadable.
	.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");

function wrap(text, width) {
	const lines = [];
	let line = "";
	for (let w of String(text).split(/\s+/)) {
		while (w.length > width) { if (line) { lines.push(line); line = ""; } lines.push(w.slice(0, width)); w = w.slice(width); }
		if (line && (line + " " + w).length > width) { lines.push(line); line = w; } else line = line ? line + " " + w : w;
	}
	if (line) lines.push(line);
	return lines;
}

/** PRISMA 2020 flow diagram for a new review of databases and registers, as SVG text. */
export function flowSvg(c) {
	const L = 60, W = 300, R = 420, LH = 16, PAD = 10, out = [];
	const box = (x, y, rows, minHeight = 0) => {
		const lines = rows.flatMap((r) => { const ind = r.startsWith("  ") ? 12 : 0; return wrap(r.trim(), ind ? 42 : 44).map((t, i) => ({ t, x: ind + (i && !ind ? 12 : 0) })); });
		const h = Math.max(minHeight, lines.length * LH + PAD * 2 - 4);
		out.push(`<rect x="${x}" y="${y}" width="${W}" height="${h}" fill="#fff" stroke="#222"/>`);
		lines.forEach((l, i) => out.push(`<text x="${x + PAD + l.x}" y="${y + PAD + 11 + i * LH}">${esc(l.t)}</text>`));
		return h;
	};
	const arrow = (x1, y1, x2, y2) => out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#222" marker-end="url(#tip)"/>`);
	const band = (y, h, name) => out.push(`<rect x="10" y="${y}" width="28" height="${h}" rx="4" fill="#dfe6ee"/><text transform="translate(29 ${y + h / 2}) rotate(-90)" text-anchor="middle" font-weight="bold">${name}</text>`);
	const step = (y, left, right) => {
		const h1 = box(L, y, left), h2 = right ? box(R, y, right) : 0, h = Math.max(h1, h2);
		if (right) arrow(L + W, y + Math.min(h1, h2) / 2, R - 2, y + Math.min(h1, h2) / 2);
		return { h1, h, next: y + h + 30 };
	};
	const down = (a, y, next) => arrow(L + W / 2, y + a.h1, L + W / 2, next - 2);

	let y = 14;
	const s1 = step(y, ["Records identified from:", `  Databases (n = ${c.databases})`, `  Registers (n = ${c.registers})`],
		["Records removed before screening:", `  Duplicate records removed (n = ${c.duplicates})`, `  Records marked as ineligible by automation tools (n = ${c.automation})`,
			`  Records removed for other reasons (n = ${c.otherRemoved})`]);
	band(y, s1.h, "Identification"); down(s1, y, s1.next); y = s1.next;
	const top = y;
	const s2 = step(y, [`Records screened (n = ${c.screened})`], [`Records excluded (n = ${c.exclude})`]); down(s2, y, s2.next); y = s2.next;
	const s3 = step(y, [`Reports sought for retrieval (n = ${c.sought})`], [`Reports not retrieved (n = ${c.full.missing})`]); down(s3, y, s3.next); y = s3.next;
	const s4 = step(y, [`Reports assessed for eligibility (n = ${c.assessed})`],
		c.reasons.length ? ["Reports excluded:", ...c.reasons.map((r) => `  ${r.reason} (n = ${r.n})`)] : ["Reports excluded (n = 0)"]);
	down(s4, y, s4.next); band(top, y + s4.h - top, "Screening"); y = s4.next;
	const h = box(L, y, [`Studies included in review (n = ${c.studies})`, `Reports of included studies (n = ${c.reports})`]);
	band(y, Math.max(h, 64), "Included"); y += Math.max(h, 64) + 12;
	if (c.draft) { out.push(`<text x="${L}" y="${y + 12}" fill="#8a1c1c" font-weight="bold">Draft: screening is not complete.</text>`); y += 22; }
	const width = R + W + 14;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${y}" viewBox="0 0 ${width} ${y}" font-family="Arial, Helvetica, sans-serif" font-size="12.5">` +
		`<title>PRISMA 2020 flow diagram</title><defs><marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L8 4L0 8z" fill="#222"/></marker></defs>` +
		`<rect width="100%" height="100%" fill="#fff"/>${out.join("")}</svg>`;
}

/** One CSV cell. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
export function cell(value) {
	let t = String(value ?? "");
	if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
	return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}

export function toCsv(rows) {
	return "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** A paragraph for the methods section. It states what happened, nothing more. */
export function methodsText(c, info) {
	const s = [];
	const learned = info.order === "learned";
	s.push(`Titles and abstracts were screened in Zotero ${info.zotero} with the plugin First Pass ${info.version}.`);
	s.push(learned
		? "Records were presented in an order that was updated during screening: a linear support vector machine, trained on the decisions made so far, placed the unread records most similar to the included ones first. The software made no decisions."
		: "Records were presented in a random order." );
	s.push(`Of ${c.records - c.duplicate} records, ${c.screened} were screened by hand${c.exclude ? ` and ${c.exclude} of these were excluded` : ""}.`);
	if (info.stopped && c.unread) {
		s.push(`Screening was ended with ${c.unread} records unread` + (info.p < 0.05
			? `, after a statistical stopping test (Callaghan and Müller-Hansen, 2020) indicated that at least ${Math.round(info.recall * 100)}% of the relevant records had been found (p ${showP(info.p)}).`
			: ". A statistical stopping test did not support that all but a few relevant records had been found."));
	}
	if (c.assessed) s.push(`${c.assessed} full texts were assessed and ${c.full.include} were included.`);
	return s.join(" ");
}
