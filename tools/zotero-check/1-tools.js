/* global Zotero, Services, ChromeUtils, IOUtils, PathUtils */
// Helpers for the scenarios. This file and the others here become one small test plugin.
var steps = [], errors = [], expected = []; // expected: console messages a scenario causes on purpose

function log(text) {
	steps.push(text);
	IOUtils.writeUTF8(PathUtils.join(OUT, "log.txt"), steps.join("\n"));
}
function check(ok, text, more) {
	log((ok ? "  ok    " : "  WRONG ") + text + (ok || more === undefined ? "" : " -> " + JSON.stringify(more)));
	if (!ok) errors.push(text);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(test, what, ms = 15000) {
	const end = Date.now() + ms;
	for (;;) {
		let v;
		try { v = await test(); } catch (e) { v = null; }
		if (v) return v;
		if (Date.now() > end) throw new Error("Waited in vain for " + what);
		await sleep(40);
	}
}
/** A picture of a window, also when it is not on any screen. */
async function shot(win, name) {
	if (ARGS.pictures === "0") return;
	await sleep(150);
	const w = win.innerWidth, h = win.innerHeight, scale = 1.5;
	const bitmap = await win.browsingContext.currentWindowGlobal.drawSnapshot(new win.DOMRect(0, 0, w, h), scale, "white");
	const canvas = new win.OffscreenCanvas(bitmap.width, bitmap.height);
	canvas.getContext("2d").drawImage(bitmap, 0, 0);
	const blob = await canvas.convertToBlob({ type: "image/png" });
	await IOUtils.write(PathUtils.join(OUT, name + ".png"), new Uint8Array(await blob.arrayBuffer()));
}
async function dark(win, name) {
	const theme = (n) => { Services.prefs.setIntPref("browser.theme.toolbar-theme", n); Services.prefs.setIntPref("browser.theme.content-theme", n); return sleep(350); };
	await theme(0);
	await shot(win, name);
	await theme(1);
}
function key(win, k, more = {}) {
	win.document.activeElement.dispatchEvent(new win.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more }));
}
function button(win, text) {
	const b = [...win.document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(text));
	if (!b) throw new Error("No button " + text);
	return b;
}
function screenWindow() {
	for (const w of Services.wm.getEnumerator(null)) if (w.location.href.startsWith("chrome://first-pass/") && w.firstPass && !w.closed) return w;
	return null;
}
/** Choose the entry in Zotero's own menu, as a person would. */
async function viaMenu(main, id, popupId) {
	const popup = main.document.getElementById(popupId);
	popup.dispatchEvent(new main.Event("popupshowing", { bubbles: true }));
	const item = await until(() => popup.querySelector(`[data-l10n-id="${id}"]`), "menu entry " + id, 5000);
	await sleep(200);
	return item;
}
async function makePapers(list, name, parentID) {
	const c = new Zotero.Collection({ name, libraryID: Zotero.Libraries.userLibraryID, parentID });
	await c.saveTx();
	const items = [];
	for (let i = 0; i < list.length; i += 200) {
		await Zotero.DB.executeTransaction(async () => {
			for (const p of list.slice(i, i + 200)) {
				const it = new Zotero.Item("journalArticle");
				it.libraryID = c.libraryID;
				it.setField("title", p.title);
				if (p.abstract) it.setField("abstractNote", p.abstract);
				if (p.year) it.setField("date", String(p.year));
				if (p.journal) it.setField("publicationTitle", p.journal);
				if (p.doi) it.setField("DOI", p.doi);
				if (p.authors) it.setCreators(p.authors.map((a) => ({ creatorType: "author", lastName: a, firstName: "" })));
				if (p.tags) it.setTags(p.tags);
				it.setCollections([c.id]);
				await it.save();
				items.push(it);
			}
		});
	}
	return { collection: c, items };
}
/** Ask run.py for something only the outside can do: real keys, a picture of the real screen. */
var asked = 0;
async function outside(want) {
	const path = PathUtils.join(OUT, `ask-${String(++asked).padStart(3, "0")}.json`);
	await IOUtils.writeUTF8(path, JSON.stringify(want), { tmpPath: path + ".tmp" });
	await until(async () => !(await IOUtils.exists(path)), "the test computer to answer", 40000);
	await sleep(250);
}
