// Everything that touches Zotero: reading papers, writing decisions, the review file.

import { TITLE, FULL, toTags, fromTags, fromReviewAssistant, isOurs, emptyState } from "./engine/tags.mjs";
import { plain } from "./engine/text.mjs";

export const DEFAULT_REASONS = ["Wrong population", "Wrong topic or intervention", "Wrong outcome", "Wrong study design", "Not original research", "Language"];

export class Store {
	constructor(Zotero, collectionID) {
		this.Z = Zotero;
		this.collection = Zotero.Collections.get(collectionID);
		this.name = this.collection.name;
		this.library = Zotero.Libraries.get(this.collection.libraryID);
		this.folder = PathUtils.join(Zotero.DataDirectory.dir, "first-pass");
		this.path = PathUtils.join(this.folder, `${this.collection.libraryID}-${this.collection.key}.json`);
		this.queue = Promise.resolve();
	}

	get editable() { return this.library.editable; }
	get hasSubcollections() { return this.collection.hasChildCollections(); }

	/** The saved review, or null when this collection has not been screened on this computer. */
	async readReview() {
		if (!(await IOUtils.exists(this.path))) return null;
		try {
			const review = JSON.parse(await IOUtils.readUTF8(this.path));
			if (review?.format !== 1 || !Array.isArray(review.log)) throw new Error("unknown format");
			return review;
		}
		catch (e) {
			// Decisions are safe in the tags. Keep the unreadable file for a look, and start a new one.
			this.Z.logError(e);
			await IOUtils.move(this.path, this.path + ".unreadable");
			return null;
		}
	}

	newReview() {
		return {
			format: 1, collection: this.name, created: new Date().toISOString(), label: "", question: "", order: "learned",
			subcollections: false, reasons: DEFAULT_REASONS.slice(), recall: 0.95, stopped: false, numbers: {}, log: [],
			seed: 1 + Math.floor(Math.random() * 1e9),
		};
	}

	/** Writes the review file soon. Many quick changes become one write. */
	saveReview(review) {
		this.review = review;
		if (this.pending) return this.pending;
		this.pending = new Promise((done) => setTimeout(done, 400)).then(() => this.flush());
		return this.pending;
	}

	async flush() {
		this.pending = null;
		if (!this.review) return;
		await IOUtils.makeDirectory(this.folder, { ignoreExisting: true });
		await IOUtils.writeUTF8(this.path, JSON.stringify(this.review), { tmpPath: this.path + ".tmp" });
	}

	/** The papers of the collection, with what screening needs to know about each. */
	async readPapers(subcollections, progress = () => {}) {
		const Z = this.Z, ids = new Set();
		const collect = (c) => {
			for (const id of c.getChildItems(true)) ids.add(id);
			if (subcollections) for (const d of c.getChildCollections()) collect(d);
		};
		collect(this.collection);
		const items = await Z.Items.getAsync([...ids]);
		const papers = [];
		let last = Date.now();
		for (const item of items) {
			if (!item.isRegularItem() || item.deleted) continue;
			papers.push(this.paper(item));
			if (Date.now() - last > 16) { await progress(papers.length); last = Date.now(); }
		}
		return papers;
	}

	paper(item) {
		const get = (f) => { try { return item.getField(f, false, true) || ""; } catch { return ""; } };
		const creators = item.getCreators().map((c) => c.lastName || c.name || "").filter(Boolean);
		return {
			id: item.id, key: item.key, title: plain(get("title")) || "Untitled", abstract: String(get("abstractNote")).trim(),
			journal: plain(get("publicationTitle")), year: get("year"), doi: get("DOI") || (/^\s*DOI:\s*(\S+)/im.exec(get("extra"))?.[1] ?? ""), url: get("url"),
			authors: creators, tags: item.getTags().map((t) => t.tag),
		};
	}

	keywords(paper, label) {
		return paper.tags.filter((t) => !isOurs(label, t) && !t.startsWith("#Status:") && !/ \u00b7 (Screening|Full text)( reason)?: /.test(t) && !/^(Screening|Full text)( reason)?: /.test(t));
	}

	state(paper, label) { return fromTags(label, paper.tags); }

	/** Decisions made with the older plugin, for papers that have none of ours. */
	olderDecision(paper) { return fromReviewAssistant(paper.tags); }

	/**
	 * Replace this review's tags on one paper. Writes run one after another, in order.
	 * @returns {Promise} rejects when Zotero could not save
	 */
	write(paper, label, state) {
		const wanted = toTags(label, state);
		const job = this.queue.then(async () => {
			const item = this.Z.Items.get(paper.id);
			if (!item || item.deleted) throw new Error("This paper is no longer in the library.");
			const now = item.getTags().map((t) => t.tag);
			let changed = false;
			for (const t of now) if (isOurs(label, t) && !wanted.includes(t)) { item.removeTag(t); changed = true; }
			for (const t of wanted) if (!now.includes(t)) { item.addTag(t, 0); changed = true; }
			if (changed) await item.saveTx({ skipDateModifiedUpdate: true, skipSelect: true });
			paper.tags = item.getTags().map((t) => t.tag);
		});
		this.queue = job.catch(() => {});
		return job;
	}

	/** Write many papers at once, in one transaction per hundred. */
	async writeMany(entries, label, progress = () => {}) {
		for (let i = 0; i < entries.length; i += 100) {
			await this.Z.DB.executeTransaction(async () => {
				for (const [paper, state] of entries.slice(i, i + 100)) {
					const item = await this.Z.Items.getAsync(paper.id), wanted = toTags(label, state);
					for (const t of item.getTags().map((x) => x.tag)) if (isOurs(label, t) && !wanted.includes(t)) item.removeTag(t);
					for (const t of wanted) if (!item.hasTag(t)) item.addTag(t, 0);
					await item.save({ skipDateModifiedUpdate: true, skipSelect: true });
					paper.tags = item.getTags().map((x) => x.tag);
				}
			});
			await progress(Math.min(i + 100, entries.length));
		}
	}

	/** Put papers into subcollections by result. Papers stay where they are and are not copied. */
	async makeCollections(groups) {
		const Z = this.Z, made = [];
		await Z.DB.executeTransaction(async () => {
			for (const [name, papers] of groups) {
				let c = this.collection.getChildCollections().find((x) => x.name === name);
				if (!c) {
					if (!papers.length) continue;
					c = new Z.Collection({ name, libraryID: this.collection.libraryID, parentID: this.collection.id });
					await c.save();
				}
				await c.loadDataType("childItems");
				const want = new Set(papers.map((p) => p.id)), have = c.getChildItems(true);
				const gone = have.filter((id) => !want.has(id)), add = [...want].filter((id) => !have.includes(id));
				if (gone.length) await c.removeItems(gone);
				if (add.length) await c.addItems(add);
				made.push(name);
			}
		});
		return made;
	}

	async files(paper) {
		const item = await this.Z.Items.getAsync(paper.id), out = [];
		for (const a of await this.Z.Items.getAsync(item.getAttachments())) {
			if (a.isFileAttachment() && (a.isPDFAttachment() || a.attachmentContentType === "text/html" || a.attachmentContentType === "application/epub+zip")) {
				out.push({ id: a.id, title: a.getField("title") || "File", type: { "application/epub+zip": "EPUB", "text/html": "snapshot" }[a.attachmentContentType] ?? "PDF" });
			}
		}
		return out.sort((a, b) => (a.type === "PDF" ? 0 : 1) - (b.type === "PDF" ? 0 : 1));
	}

	/** Ask where to save. @returns {Promise<string|null>} */
	async askPath(window, name, kind) {
		const { FilePicker } = ChromeUtils.importESModule("chrome://zotero/content/modules/filePicker.mjs");
		const fp = new FilePicker(), ending = name.split(".").pop();
		fp.init(window, "Save " + kind, fp.modeSave);
		fp.appendFilter(kind, "*." + ending);
		fp.defaultString = name;
		fp.defaultExtension = ending;
		const answer = await fp.show();
		return answer === fp.returnOK || answer === fp.returnReplace ? fp.file : null;
	}

	async openFile(id) { await this.Z.FileHandlers.open(await this.Z.Items.getAsync(id)); }
	openWeb(url) { this.Z.launchURL(url); }

	async show(paper) {
		const win = this.Z.getMainWindow();
		await win.ZoteroPane.selectItem(paper.id);
		win.focus();
	}

	/** Tell the window when papers change outside of it. */
	watch(onChange) {
		this.observer = this.Z.Notifier.registerObserver({
			// Return nothing: Zotero waits for a promise returned here before it finishes the save that caused it.
			notify: (event, type, ids) => { onChange(event, type, ids); },
		}, ["item", "collection-item"], "first-pass");
	}

	close() {
		if (this.observer) this.Z.Notifier.unregisterObserver(this.observer);
		this.observer = null;
	}
}

/** Reading order from the log: papers in the order of their first decision that still stands. */
export function readingOrder(log, stage) {
	const order = new Map();
	for (const e of log) {
		if (e.s !== stage) continue;
		if (e.d) { if (!order.has(e.k)) order.set(e.k, e.t); } else order.delete(e.k);
	}
	return order;
}

export { TITLE, FULL, emptyState };
