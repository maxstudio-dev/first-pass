/* global Zotero, Services, SCENARIO, SCENARIOS, OUT */
function install() {}
function uninstall() {}
function shutdown() {}
function startup() {
	const seen = [], listener = { observe(m) {
		const t = String(m.message || m);
		if (/first-pass|First Pass|firstPass/.test(t) && !/check@first-pass/.test(t)) seen.push(t.slice(0, 500));
	} };
	Services.console.registerListener(listener);
	IOUtils.writeUTF8(PathUtils.join(OUT, "pid"), String(Services.appinfo.processID));
	(async () => {
		let ok = false;
		try {
			await Zotero.uiReadyPromise;
			const main = await until(() => Zotero.getMainWindow()?.ZoteroPane?.collectionsView && Zotero.getMainWindow(), "Zotero");
			await until(() => main.ZoteroPane.collectionsView.selection, "the collections"); await sleep(800);
			await SCENARIOS[SCENARIO](main);
			ok = true;
		}
		catch (e) { errors.push(String(e) + "\n" + (e.stack || "")); }
		// First Pass speaks English in every Zotero; Zotero 8 mentions that in its console.
		if (ARGS.locale) expected.push(/Missing resource in locale/);
		const odd = [...new Set(seen)].filter((t) => !expected.some((r) => r.test(t)));
		if (odd.length) errors.push("Messages in Zotero's console:\n" + odd.join("\n"));
		await IOUtils.writeUTF8(PathUtils.join(OUT, "result.json"), JSON.stringify({ ok: ok && !errors.length, zotero: Zotero.version, system: `${Services.appinfo.OS} ${Services.appinfo.XPCOMABI.split("-")[0]}`, steps, errors }), { tmpPath: PathUtils.join(OUT, "r.tmp") });
		Services.startup.quit(Services.startup.eForceQuit);
	})();
}
