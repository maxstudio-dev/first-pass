/* global Zotero, Services, Components */

var chromeHandle, version;
const windows = new Map();

function install() {}
function uninstall() {}

async function startup(data) {
	version = data.version;
	const { classes: Cc, interfaces: Ci } = Components;
	chromeHandle = Cc["@mozilla.org/addons/addon-manager-startup;1"].getService(Ci.amIAddonManagerStartup)
		.registerChrome(Services.io.newURI(data.rootURI + "manifest.json"), [["content", "first-pass", "content/"]]);
	for (const win of Zotero.getMainWindows()) onMainWindowLoad({ window: win });

	Zotero.MenuManager.registerMenu({
		menuID: "first-pass-collection", pluginID: data.id, target: "main/library/collection",
		menus: [{
			menuType: "menuitem", l10nID: "first-pass-screen", icon: data.rootURI + "icons/menu.svg",
			onShowing: (event, context) => context.setVisible(!!oneCollection(rowsOf(context))),
			onCommand: (event, context) => open(oneCollection(rowsOf(context))),
		}],
	});
	Zotero.MenuManager.registerMenu({
		menuID: "first-pass-tools", pluginID: data.id, target: "main/menubar/tools",
		menus: [{ menuType: "menuitem", l10nID: "first-pass-tools", onCommand: () => open(oneCollection(selectedRows())) }],
	});
}

function onMainWindowLoad({ window }) {
	window.MozXULElement.insertFTLIfNeeded("first-pass.ftl");
}

function onMainWindowUnload({ window }) {
	dropStrings(window);
	// Outside macOS, Zotero ends with its last main window. Do not keep it running in the background.
	if (!Zotero.isMac && !Zotero.getMainWindows().some((w) => w !== window)) closeAll();
}

function dropStrings(window) {
	window.document.querySelector('[href="first-pass.ftl"]')?.remove();
}

function shutdown() {
	closeAll();
	for (const win of Zotero.getMainWindows()) dropStrings(win);
	if (chromeHandle) { chromeHandle.destruct(); chromeHandle = null; }
}

function closeAll() {
	for (const win of windows.values()) if (!win.closed) win.close();
	windows.clear();
}

/** Zotero 10 and later can have several rows selected, Zotero 8 and 9 have one. */
function rowsOf(context) {
	const many = context.collectionTreeRows;
	if (many) return many;
	return context.collectionTreeRow ? [context.collectionTreeRow] : [];
}

function selectedRows() {
	const pane = Zotero.getActiveZoteroPane();
	if (!pane) return [];
	if (pane.getCollectionTreeRows) return pane.getCollectionTreeRows();
	const row = pane.getCollectionTreeRow();
	return row ? [row] : [];
}

function oneCollection(rows) {
	return rows.length === 1 && rows[0].isCollection() ? rows[0].ref : null;
}

function open(collection) {
	const main = Zotero.getMainWindow();
	if (!collection) {
		Services.prompt.alert(main, "First Pass", "Select the collection that holds your search results, then choose this again.");
		return null;
	}
	const known = windows.get(collection.id);
	if (known && !known.closed) { known.focus(); return known; }
	let last = {};
	try { last = JSON.parse(Zotero.Prefs.get("firstPass.window")) || {}; } catch (e) { /* first time */ }
	const win = main.openDialog("chrome://first-pass/content/screen.xhtml", "first-pass-" + collection.id,
		"chrome,dialog=no,centerscreen,resizable," + windowSize(main, last), { Zotero, collectionID: collection.id, version });
	if (last.full) win.addEventListener("load", () => win.maximize(), { once: true });
	windows.set(collection.id, win);
	return win;
}

/** The size of last time, and never larger than the screen. */
function windowSize(main, last) {
	const fit = (want, normal, min, room) => Math.round(Math.max(min, Math.min(want > 0 ? want : normal, room)));
	return `outerWidth=${fit(last.width, 1240, 640, main.screen.availWidth - 40)},outerHeight=${fit(last.height, 860, 480, main.screen.availHeight - 40)}`;
}
