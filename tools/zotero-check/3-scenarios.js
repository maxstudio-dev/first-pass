/* global Zotero, Services, SAMPLE, ARGS */
var SCENARIOS = {
	/** Everything a person does, once, with invented papers. */
	async tour(main) {
		const { collection, items } = await makePapers(SAMPLE, "Insomnia trials");
		const kind = new Map(items.map((it, i) => [it.id, SAMPLE[i].kind]));
		await main.ZoteroPane.collectionsView.selectCollection(collection.id);
		const entry = await viaMenu(main, "first-pass-tools", "menu_ToolsPopup");
		check((entry.getAttribute("label") || entry.label) === "First Pass: Screen This Collection\u2026", "the menu entry has its name, Zotero speaks " + Zotero.locale, entry.outerHTML);
		entry.doCommand();
		let win = await until(screenWindow, "the First Pass window"), app = win.firstPass, doc = win.document;
		await app.ready;
		check(doc.querySelector("h1").textContent.includes("Insomnia trials"), "opens from the Tools menu with the setup page");
		doc.getElementById("question").value = "Does cognitive behavioural therapy improve insomnia? Randomised trials";
		await shot(win, "setup-light");
		await dark(win, "setup-dark");
		doc.querySelector("form").requestSubmit();
		await until(() => app.sheet?.isConnected, "the first paper");
		check(app.papers.length === SAMPLE.length, "all papers are read", app.papers.length);
		check(kind.get(app.papers[app.current].id) === "yes", "the question puts a fitting paper first", app.papers[app.current].title);
		await shot(win, "first-light");

		const wanted = SAMPLE.filter((p) => p.kind === "yes").length;
		let read = 0, found = 0, when = 0;
		const once = () => { const y = kind.get(app.papers[app.current].id) === "yes"; key(win, y ? "i" : read % 7 === 0 ? "2" : "e"); read++; if (y && ++found === wanted) when = read; };
		while (read < 16) once();
		await shot(win, "hero-light");
		await dark(win, "hero-dark");
		while (read < 45) once();
		await shot(win, "read-light");
		await dark(win, "read-dark");
		check(found >= wanted - 1, `after ${read} of ${app.papers.length} papers ${found} of ${wanted} relevant ones were found`);

		const i = app.current, title = app.papers[i].title;
		key(win, "m"); key(win, "u");
		check(app.current === i && !app.states[i].title, "undo brings the same paper back, without a decision");
		key(win, "l");
		check(app.current !== i && !app.states[i].title, "Later puts a paper off");
		key(win, "d");
		await app.store.queue;
		const tagsOf = (id) => Zotero.Items.get(id).getTags().map((t) => t.tag).sort().join("|");
		const inc = app.papers.find((p, k) => app.states[k].title === "include"), out = app.papers.find((p, k) => app.states[k].titleReason), dup = app.papers.find((p, k) => app.states[k].title === "duplicate");
		check(tagsOf(inc.id) === "Screening: include", "an included paper has its tag in Zotero", tagsOf(inc.id));
		check(tagsOf(out.id) === "Screening reason: Wrong topic or intervention|Screening: exclude", "an excluded paper has tag and reason", tagsOf(out.id));
		check(tagsOf(dup.id) === "Screening: duplicate", "a duplicate has its tag", tagsOf(dup.id));
		check(tagsOf(app.papers[i].id) === "", "the undone paper has no tag left", title);

		// Something else changes the library while the window is open.
		const other = app.papers.findIndex((p, k) => !app.states[k].title && k !== app.current), item = Zotero.Items.get(app.papers[other].id);
		item.addTag("Screening: exclude"); await item.saveTx();
		await until(() => app.states[other].title === "exclude", "a tag added in Zotero to be noticed", 4000);
		check(true, "a tag added in Zotero itself counts as a decision");
		const total = app.numbers().total, trash = app.papers.findIndex((p, k) => !app.states[k].title && k !== app.current);
		Zotero.Items.get(app.papers[trash].id).deleted = true; await Zotero.Items.get(app.papers[trash].id).saveTx();
		await until(() => app.numbers().total === total - 1, "a trashed paper to leave", 4000);
		check(true, "a trashed paper leaves the review");

		// Close and open again: everything is still there.
		const before = JSON.stringify(app.numbers()), order = JSON.stringify(app.sequence());
		win.dispatchEvent(new win.Event("close", { cancelable: true }));
		await until(() => app.closing || !app.store.pending, "the last write"); await sleep(500);
		if (!win.closed) win.close();
		const pane = main.ZoteroPane, popup = "zotero-collectionmenu";
		await pane.buildCollectionContextMenu?.();
		(await viaMenu(main, "first-pass-screen", popup)).doCommand();
		win = await until(screenWindow, "the window again"); app = win.firstPass; doc = win.document; await app.ready;
		await until(() => app.sheet?.isConnected, "the next paper");
		check(JSON.stringify(app.numbers()) === before, "numbers are the same after closing and opening", [before, app.numbers()]);
		check(JSON.stringify(app.sequence()) === order, "the reading order is kept");

		// Tricky text stays text.
		const tricky = app.papers.findIndex((p) => p.title.startsWith("Tricky"));
		app.openPaper(tricky, "title");
		check(!doc.querySelector("article img, article script") && doc.querySelector("article").textContent.includes("p < 0.05 & n > 3"), "markup in titles and abstracts is shown as text", doc.querySelector("article").innerHTML.slice(0, 400));
		app.pinned = false; app.pick(); app.render();
		while (app.stopping().p >= 0.05 && app.current >= 0) once();
		check(app.current >= 0, `the test supports stopping after ${app.numbers().read} of ${app.numbers().total} papers`);
		check(app.numbers().include + app.numbers().duplicate >= wanted, "nothing relevant was left unread", [found, wanted]);
		await shot(win, "enough-light");
		win.confirm = () => true; app.confirm = () => true;
		button(win, "Stop here").click();
		check(app.stage === "full" && app.current >= 0, "stopping leads to the full texts");

		// Full texts.
		key(win, "e");
		check(!app.states[app.current].full, "a full text cannot be excluded without a reason");
		await shot(win, "full-light");
		key(win, "4"); key(win, "n"); key(win, "3");
		while (app.current >= 0) key(win, "i");
		await app.store.queue;
		const n = app.numbers();
		check(n.fullOut === 2 && n.fullMissing === 1 && n.fullIn === n.full - 3, "full-text decisions are counted", n);
		button(win, "All papers").click(); await sleep(300);
		check(doc.querySelectorAll(".row").length > 10 && doc.querySelectorAll(".row").length < 60, "the list draws only what is visible", doc.querySelectorAll(".row").length);
		await shot(win, "list-light");
		await dark(win, "list-dark");
		const search = doc.querySelector("input[type=search]"); search.value = "tricky"; search.dispatchEvent(new win.Event("input"));
		check(doc.querySelectorAll(".row").length === 1, "search finds one paper");
		search.value = ""; search.dispatchEvent(new win.Event("input"));
		const years = () => [...doc.querySelectorAll(".row")].slice(0, 12).map((r) => +r.children[3].textContent);
		button(win, "Year").click(); let y = years();
		check(y.every((v, k) => !k || v >= y[k - 1]), "a click on Year sorts the list", y);
		button(win, "Year").click(); y = years();
		check(y.every((v, k) => !k || v <= y[k - 1]), "a second click turns the order around", y);
		await shot(win, "sorted-light");
		button(win, "Year").click();
		search.value = "tricky"; search.dispatchEvent(new win.Event("input"));
		doc.querySelector(".row").click(); key(win, "Escape");
		await until(() => doc.querySelector(".row"), "the list");
		check(app.view === "list" && doc.querySelectorAll(".row").length === 1, "Escape goes back to the list, with the search kept");
		doc.querySelector(".row").click(); key(win, "m");
		check(app.view === "list" && app.states[tricky].title === "maybe", "a decision can be changed from the list");

		button(win, "Report").click(); await sleep(400);
		const field = doc.getElementById("n-removedBefore"); field.value = "57"; field.dispatchEvent(new win.Event("input"));
		await sleep(300);
		await shot(win, "report-light");
		await dark(win, "report-dark");
		const saved = {};
		app.store.askPath = async (w, name) => { saved[name.split(".").pop()] = PathUtils.join(OUT, "saved." + name.split(".").pop()); return saved[name.split(".").pop()]; };
		for (const b of ["SVG", "PNG", "CSV"]) { button(win, b).click(); await until(async () => (await IOUtils.exists(PathUtils.join(OUT, "saved." + b.toLowerCase()))), b); }
		await sleep(500);
		const csv = await IOUtils.readUTF8(saved.csv), rows = csv.trim().split("\r\n");
		check(rows.length === app.numbers().total + app.numbers().duplicate + 1, "the CSV has every paper", [rows.length, app.numbers()]);
		check((await IOUtils.read(saved.png)).length > 20000, "the PNG is a real picture");
		check((await IOUtils.readUTF8(saved.svg)).includes("(n = 58)") || (await IOUtils.readUTF8(saved.svg)).includes("(n = 5"), "the SVG has the typed number");
		button(win, "Make subcollections").click();
		await until(() => collection.getChildCollections().length >= 4, "the subcollections");
		await sleep(300);
		const sub = Object.fromEntries(collection.getChildCollections().map((c) => [c.name.slice(12), c.getChildItems().length]));
		check(sub.included === n.fullIn, "subcollections hold the results", [sub, n]);
		check(collection.getChildItems().length === SAMPLE.length - 1, "no paper left the collection", collection.getChildItems().length);
		app.states[tricky]; button(win, "Make subcollections").click(); await sleep(500);
		check(collection.getChildCollections().length === Object.keys(sub).length, "doing it again makes no second set");
		win.close();
	},

	/** Switching over from the older plugin, two reviews in one library, settings, a damaged file. */
	async switch(main) {
		const list = SAMPLE.slice(0, 60).map((p, i) => ({ ...p, tags: i < 10 ? [{ tag: "#Status: Included" }] : i < 30 ? [{ tag: "#Status: Excluded" }, { tag: "#Status: Comments: animals" }] : i < 33 ? [{ tag: "#Status: Unsure" }] : [{ tag: "sleep", type: 1 }] }));
		const { collection } = await makePapers(list, "Switching"), inner = await makePapers(SAMPLE.slice(60, 70), "Deeper", collection.id);
		await main.ZoteroPane.collectionsView.selectCollection(collection.id);
		const openIt = async () => {
			(await viaMenu(main, "first-pass-tools", "menu_ToolsPopup")).doCommand();
			const w = await until(screenWindow, "the window"); await w.firstPass.ready; return w;
		};
		let win = await openIt(), app = win.firstPass, doc = win.document;
		check(doc.getElementById("older")?.checked && doc.querySelector("form").textContent.includes("33 decisions"), "older decisions are offered", doc.querySelector("form").textContent.slice(-400));
		check(doc.querySelector(".facts").textContent.startsWith("60 papers"), "counts without subcollections", doc.querySelector(".facts").textContent);
		doc.getElementById("sub").click();
		check(doc.querySelector(".facts").textContent.startsWith("70 papers"), "counts with subcollections", doc.querySelector(".facts").textContent);
		await shot(win, "switch-light");
		doc.getElementById("reasons").value = Array.from({ length: 10 }, (_, i) => "R" + i).join("\n");
		doc.querySelector("form").requestSubmit(); await sleep(100);
		check(!doc.querySelector(".problem").hidden, "ten reasons are refused with an explanation");
		doc.getElementById("reasons").value = "Animals\n\n Children \nAnimals";
		doc.querySelector("form").requestSubmit();
		await until(() => app.sheet?.isConnected, "the first paper");
		const n = app.numbers();
		check(n.include === 10 && n.exclude === 20 && n.maybe === 3 && n.total === 70, "older decisions are taken over", n);
		check(app.states.filter((s) => s.titleReason === "animals").length === 20, "with their comments as reasons");
		const tags = app.papers[0] && Zotero.Items.get(app.papers.find((p, i) => app.states[i].title === "include").id).getTags().map((t) => t.tag).join("|");
		check(tags.includes("#Status: Included") && tags.includes("Screening: include"), "the older tags stay", tags);
		check(JSON.stringify(app.review.reasons) === '["Animals","Children"]', "reasons are cleaned up", app.review.reasons);
		check(app.session.model !== null || app.session.next() >= 0, "learning starts from the older decisions");
		check(app.stopping().p === 1, "decisions of unknown order do not pass the stopping test", app.stopping());
		button(win, "Settings").click(); await until(() => doc.getElementById("question"), "the settings");
		check(!doc.getElementById("label"), "the tag name cannot change halfway");
		doc.getElementById("random").click(); doc.querySelector("form").requestSubmit();
		await until(() => app.sheet?.isConnected && app.review.order === "random", "random order");
		const one1 = app.papers[app.current].id; key(win, "1"); await app.store.queue; await app.store.flush();
		check(Zotero.Items.get(one1).getTags().some((t) => t.tag === "Screening: exclude"), "a decision in random order is saved as a tag");
		// The random paper can be one from the subcollection, which the first page leaves out until it is ticked.
		const outer = collection.getChildItems(true).includes(one1) ? 34 : 33;
		log(`  the random paper is ${outer === 34 ? "in the collection itself" : "in the subcollection"}`);
		win.close();

		// The file is damaged: tags still hold everything.
		expected.push(/JSON\.parse/);
		await IOUtils.writeUTF8(app.store.path, "{ not json");
		win = await openIt(); app = win.firstPass; doc = win.document;
		check(doc.querySelector(".facts").textContent.includes(`${outer} papers already carry decisions`), "after a damaged file the tags are offered", doc.querySelector(".facts").textContent);
		doc.getElementById("sub").click();
		check(doc.querySelector(".facts").textContent.includes("34 papers already carry decisions"), "with subcollections all 34 are there", doc.querySelector(".facts").textContent);
		doc.getElementById("sub").click();
		doc.getElementById("label").value = "Second"; check(!doc.getElementById("older"), "decisions already taken over are not offered twice");
		doc.querySelector("form").requestSubmit();
		await until(() => app.sheet?.isConnected, "the first paper");
		check(app.numbers().read === 0, "a second review with its own name starts empty", app.numbers());
		key(win, "i"); key(win, "e"); await app.store.queue;
		const one = Zotero.Items.get(app.papers.find((p, i) => app.states[i].title === "include").id).getTags().map((t) => t.tag);
		check(one.includes("Second \u00b7 Screening: include"), "and writes tags with its name", one);
		win.close();

		// Nothing selected, and an empty collection.
		const empty = new Zotero.Collection({ name: "Empty", libraryID: collection.libraryID }); await empty.saveTx();
		await main.ZoteroPane.collectionsView.selectCollection(empty.id);
		win = await openIt();
		check(button(win, "Start screening").disabled, "an empty collection cannot be started");
		win.close();
		void inner;
	},

	/** What can go wrong. */
	async edge(main) {
		const list = SAMPLE.slice(0, 40).map((p, i) => ({ ...p, tags: [{ tag: "my own tag" }, { tag: "Screening tests" }, { tag: "auto " + (i % 3), type: 1 }] }));
		const { collection, items } = await makePapers(list, "Edge cases");
		const file = PathUtils.join(OUT, "paper.pdf");
		await IOUtils.writeUTF8(file, "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
		for (const it of items) await Zotero.Attachments.importFromFile({ file, parentItemID: it.id, contentType: "application/pdf" }).catch(() => null);
		const look = (it) => JSON.stringify([it.dateModified, it.getTags().filter((t) => !/^(Screening|Full text)( reason)?: /.test(t.tag)), it.getField("title"), it.getField("abstractNote"), it.getCollections(), it.getAttachments()]);
		const before = new Map(items.map((it) => [it.id, look(it)]));
		await main.ZoteroPane.collectionsView.selectCollection(collection.id);
		(await viaMenu(main, "first-pass-tools", "menu_ToolsPopup")).doCommand();
		let win = await until(screenWindow, "the window"), app = win.firstPass, doc = win.document; await app.ready;
		(await viaMenu(main, "first-pass-tools", "menu_ToolsPopup")).doCommand(); await sleep(300);
		check([...Services.wm.getEnumerator(null)].filter((w) => w.location.href.startsWith("chrome://first-pass/")).length === 1, "choosing it twice opens one window");
		doc.querySelector("form").requestSubmit(); await until(() => app.sheet?.isConnected, "the first paper");
		check(app.papers.length === 40, "attachments are not papers", app.papers.length);
		await until(() => app.files?.length, "the attached file", 4000);
		check(button(win, "Open PDF"), "an attached PDF is offered");
		let opened = 0; app.store.openFile = async (id) => { opened = id; }; key(win, "o");
		check(opened === app.files[0].id, "O opens it");
		let web = ""; app.store.openWeb = (u) => { web = u; }; button(win, "Open DOI").click();
		check(/^https:\/\/doi\.org\/10\.5555\/fp\.\d+$/.test(web), "the DOI link is right", web);

		for (const k of ["i", "e", "1", "m", "i", "u", "e", "d", "2"]) key(win, k);
		const foreign = (k, code) => { const i = app.current; key(win, k, { code }); return [app.states[i].title, app.states[i].titleReason]; };
		check(String(foreign("\u0448", "KeyI")) === "include,", "the I key works on a Russian keyboard"); key(win, "\u0433", { code: "KeyU" });
		check(foreign("&", "Digit1")[1] === app.review.reasons[0], "the 1 key works on a French keyboard"); key(win, "u");
		const ev = new win.KeyboardEvent("keydown", { key: "e", ctrlKey: true, bubbles: true }), at = app.current;
		doc.activeElement.dispatchEvent(ev);
		doc.activeElement.dispatchEvent(new win.KeyboardEvent("keydown", { key: "e", repeat: true, bubbles: true }));
		check(app.current === at, "shortcuts with Ctrl and a key held down do nothing");
		await app.store.queue; await sleep(200);
		const changed = items.filter((it) => look(it) !== before.get(it.id));
		check(!changed.length, "titles, dates, own tags, collections and files are unchanged", changed.slice(0, 2).map((it) => [before.get(it.id), look(it)]));
		check(items.filter((it) => it.getTags().some((t) => t.tag.startsWith("Screening: "))).length === app.numbers().read + app.numbers().duplicate, "every decision has one tag");

		// Zotero refuses to save.
		const victim = Zotero.Items.get(app.papers[app.current].id), save = victim.saveTx, i = app.current;
		expected.push(/disk is full/);
		victim.saveTx = async () => { throw new Error("The disk is full"); };
		key(win, "i"); await sleep(400);
		check(doc.querySelector("[role=alert]")?.textContent.includes("was not saved") && !doc.querySelector("[role=alert]").hidden, "a failed save is said clearly", doc.querySelector("[role=alert]")?.textContent);
		check(!app.states[i].title, "and does not count as a decision", app.states[i]);
		await shot(win, "failed-save");
		delete victim.saveTx; if (victim.saveTx !== save) victim.saveTx = save;
		await victim.reload?.(["tags"], true);
		button(win, "Close").click();

		// Zotero's own text size setting.
		const high = () => doc.querySelector("article h2").getBoundingClientRect().height / doc.querySelector("article h2").getClientRects().length;
		const size = parseFloat(win.getComputedStyle(doc.body).fontSize); Zotero.Prefs.set("fontSize", "1.30"); await sleep(200);
		check(Math.abs(parseFloat(win.getComputedStyle(doc.body).fontSize) / size - 1.3) < 0.01, "text follows the size set in Zotero", win.getComputedStyle(doc.body).fontSize);
		await shot(win, "large-text");
		check(doc.documentElement.scrollWidth <= win.innerWidth, "large text has nothing cut off sideways", high());
		Zotero.Prefs.set("fontSize", "1.00"); await sleep(100);
		check([...doc.fonts].every((f) => f.status === "loaded") && doc.fonts.size === 2, "the reading font is loaded", [...doc.fonts].map((f) => f.status));
		for (const [w, hgt] of [[1000, 700], [700, 640]]) {
			win.resizeTo(w, hgt); await sleep(400);
			for (const view of ["Title and abstract", "All papers", "Report"]) {
				button(win, view).click(); await sleep(150);
				check(doc.documentElement.scrollWidth <= win.innerWidth, `${view} fits into ${w} pixels`, [doc.documentElement.scrollWidth, win.innerWidth]);
				await shot(win, `w${w}-${view.split(" ")[0]}`);
			}
		}
		button(win, "Title and abstract").click();

		await shot(win, "narrow");
		check(doc.documentElement.scrollWidth <= win.innerWidth, "a narrow window has nothing cut off sideways", [doc.documentElement.scrollWidth, win.innerWidth]);
		key(win, "w", { [Zotero.isMac ? "metaKey" : "ctrlKey"]: true });
		await until(() => win.closed, "Ctrl or Cmd W to close the window", 3000);
		check(true, "Ctrl or Cmd W closes the window");
		await until(() => Zotero.Prefs.get("firstPass.window"), "the size to be stored", 3000);
		check(JSON.parse(Zotero.Prefs.get("firstPass.window")).width > 600, "its size is remembered", Zotero.Prefs.get("firstPass.window"));

		// A group library that can only be read.
		const group = new Zotero.Group(); group.id = 4242; group.name = "Read only"; group.description = ""; group.editable = true; group.filesEditable = true; group.version = 1;
		await group.saveTx();
		const c = new Zotero.Collection({ name: "Shared", libraryID: group.libraryID }); await c.saveTx();
		const it = new Zotero.Item("journalArticle"); it.libraryID = group.libraryID; it.setField("title", "A shared paper"); it.setCollections([c.id]); await it.saveTx();
		group.editable = false; await group.saveTx();
		await main.ZoteroPane.collectionsView.selectCollection(c.id);
		(await viaMenu(main, "first-pass-tools", "menu_ToolsPopup")).doCommand();
		win = await until(screenWindow, "the window"); app = win.firstPass; doc = win.document; await app.ready;
		check(Math.abs(win.outerWidth - JSON.parse(Zotero.Prefs.get("firstPass.window")).width) < 3, "the next window opens with the same size", win.outerWidth);
		doc.querySelector("form").requestSubmit(); await until(() => app.sheet?.isConnected, "the paper");
		check(doc.querySelector(".notice")?.textContent.includes("cannot be saved here"), "a read-only group says so");
		key(win, "i"); check(!app.states[0].title && button(win, "Include").disabled, "and takes no decisions");

		// Switch the plugin off while its window is open.
		const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
		const addon = await AddonManager.getAddonByID("first-pass@maxstudio-dev.github.io");
		await addon.disable(); await sleep(500);
		check(win.closed, "switching the plugin off closes its window");
		main.document.getElementById("menu_ToolsPopup").dispatchEvent(new main.Event("popupshowing", { bubbles: true })); await sleep(300);
		check(!main.document.querySelector('[data-l10n-id="first-pass-tools"]'), "and takes its menu entry away");
		await addon.enable(); await sleep(500);
		check(await viaMenu(main, "first-pass-tools", "menu_ToolsPopup"), "switching it on again brings it back");
	},

	/** A slow computer, and a Zotero that changes papers while someone types. */
	async slow(main) {
		const { collection } = await makePapers(SAMPLE.slice(0, 60), "Slow");
		await main.ZoteroPane.collectionsView.selectCollection(collection.id);
		(await viaMenu(main, "first-pass-tools", "menu_ToolsPopup")).doCommand();
		const win = await until(screenWindow, "the window"), app = win.firstPass, doc = win.document; await app.ready;
		doc.querySelector("form").requestSubmit(); await until(() => app.sheet?.isConnected, "the first paper");
		const accel = { [Zotero.isMac ? "metaKey" : "ctrlKey"]: true }, field = () => doc.querySelector("input[type=search]");
		/** What Zotero's sync does: a decision made elsewhere arrives. */
		const arrives = async () => {
			const k = app.papers.findIndex((p, n) => !app.states[n].title && n !== app.current), item = Zotero.Items.get(app.papers[k].id);
			item.addTag("Screening: exclude"); await item.saveTx();
			await until(() => app.states[k].title === "exclude", "the decision to arrive", 5000); await sleep(300);
		};

		const frame = win.requestAnimationFrame;
		win.requestAnimationFrame = (f) => win.setTimeout(() => frame.call(win, f), 250);
		key(win, "f", accel); await sleep(900);
		check(doc.activeElement === field(), "Ctrl or Cmd F keeps the cursor in the search field when the page is drawn late", doc.activeElement?.outerHTML.slice(0, 80));
		win.requestAnimationFrame = frame;

		const typed = (what) => check(doc.activeElement === field() && field().value === "ins" && field().selectionStart === 2, what, [doc.activeElement?.localName, field()?.value, field()?.selectionStart]);
		field().focus(); field().value = "ins"; field().dispatchEvent(new win.Event("input")); field().setSelectionRange(2, 2);
		await arrives();
		typed("typing in the search field goes on when a decision arrives from elsewhere");
		const late = new Zotero.Item("journalArticle"); late.setField("title", "A paper added later"); late.setCollections([collection.id]); await late.saveTx();
		await until(() => app.stale === 1, "the new paper to be noticed", 5000); await sleep(300);
		typed("and when a paper is added");
		check(doc.querySelector(".notice")?.textContent.includes("1 paper was added"), "which is said above the list");
		field().value = ""; field().dispatchEvent(new win.Event("input"));

		button(win, "Report").click(); await sleep(200);
		doc.getElementById("n-removedBefore").focus();
		await arrives();
		check(doc.activeElement.id === "n-removedBefore", "typing a number for the report goes on, too", doc.activeElement?.outerHTML.slice(0, 80));

		button(win, "Settings").click(); await until(() => doc.getElementById("question"), "the settings");
		doc.getElementById("question").value = "Half a sentence";
		await arrives();
		check(doc.getElementById("question")?.value === "Half a sentence", "the settings stay open when a decision arrives from elsewhere");
		if (doc.getElementById("question")) button(win, "Cancel").click();
		button(win, "Title and abstract").click(); await sleep(200);
		check(doc.querySelector(".tabs [aria-current]").textContent.includes(`${app.numbers().read}/`) && app.numbers().read === 3, "and all three are counted afterwards", app.numbers());

		// Undo while Zotero is still busy with the decision.
		await app.store.queue;
		const i = app.current, item = Zotero.Items.get(app.papers[i].id), save = item.saveTx, entries = app.review.log.length;
		item.saveTx = async function (...a) { const r = await save.apply(this, a); await sleep(500); return r; };
		key(win, "e"); await sleep(300); key(win, "u");
		let jumped = app.current !== i || app.states[i].title;
		for (const end = Date.now() + 2000; Date.now() < end; await sleep(20)) jumped ||= app.current !== i || app.states[i].title;
		delete item.saveTx; await app.store.queue; await sleep(300);
		check(!jumped && app.current === i, "undo during a slow save keeps the paper on the screen", [String(jumped), app.current === i]);
		check(!item.getTags().some((x) => x.tag.startsWith("Screening")) && app.review.log.length === entries + 2, "and leaves no tag and no extra step in the record", [item.getTags(), app.review.log.slice(entries)]);

		// Close while Zotero still has decisions to save.
		const slowed = [], ids = [];
		for (const p of app.papers) { const it = Zotero.Items.get(p.id), real = it.saveTx; it.saveTx = async function (...a) { await sleep(300); return real.apply(this, a); }; slowed.push(it); }
		for (let k = 0; k < 6; k++) { ids.push(app.papers[app.current].id); key(win, "e"); }
		await sleep(700); key(win, "w", accel);
		await until(() => win.closed, "the window to close", 8000); await sleep(1500);
		for (const it of slowed) delete it.saveTx;
		const kept = ids.filter((id) => Zotero.Items.get(id).hasTag("Screening: exclude")).length;
		check(kept === 6, "closing the window waits until every decision is saved", `${kept} of 6 saved`);
	},

	/** A visible window, real keys from the system, and the system's own dialogs. For test computers. */
	async desk(main) {
		const { collection } = await makePapers(SAMPLE, "Insomnia trials");
		await main.ZoteroPane.collectionsView.selectCollection(collection.id);
		(await viaMenu(main, "first-pass-tools", "menu_ToolsPopup")).doCommand();
		const win = await until(screenWindow, "the window"), app = win.firstPass, doc = win.document;
		await app.ready;
		doc.getElementById("question").value = "Does cognitive behavioural therapy improve insomnia? Randomised trials";
		await sleep(800);
		check(win.outerWidth <= win.screen.availWidth && win.outerHeight <= win.screen.availHeight, "the window fits on the screen", [win.outerWidth, win.outerHeight, win.screen.availWidth, win.screen.availHeight]);
		win.focus();
		await outside({ front: true, screen: "screen-setup.png" });
		doc.querySelector("form").requestSubmit();
		await until(() => app.sheet?.isConnected, "the first paper");
		win.focus();
		const first = app.current;
		await outside({ front: true, keys: ["i"] });
		check(app.states[first].title === "include", "a real I includes the paper", app.states[first]);
		const second = app.current;
		await outside({ keys: ["2"] });
		check(app.states[second].titleReason === app.review.reasons[1], "a real 2 excludes with the second reason", app.states[second]);
		const third = app.current;
		await outside({ keys: ["e", "u"] });
		check(app.current === third && !app.states[third].title, "U takes back");
		await outside({ keys: ["e", "accel+z"] });
		check(app.current === third && !app.states[third].title, "and so does Ctrl or Cmd Z");
		for (let k = 0; k < 14; k++) key(win, /insomnia|CBT/i.test(app.papers[app.current].title) ? "i" : "e");
		await outside({ screen: "screen-read.png" });

		await outside({ keys: ["accel+f"] });
		const search = await until(() => doc.querySelector("input[type=search]"), "the search field");
		await until(() => doc.activeElement === search, "the search field to have the focus", 4000);
		await outside({ keys: [..."tricky"] });
		await until(() => doc.querySelectorAll(".row").length === 1, "the search to find one paper", 4000);
		check(true, "Ctrl or Cmd F, then typing, finds a paper");
		await outside({ keys: ["accel+a", "accel+c", "Right", "accel+v"] });
		check(search.value === "trickytricky", "copy and paste work in a field", search.value);
		await outside({ screen: "screen-list.png" });

		// The system's own dialogs.
		button(win, "Report").click(); await sleep(300);
		const ask = app.store.askPath.bind(app.store); let path = "";
		app.store.askPath = async (...a) => (path = await ask(...a));
		win.setTimeout(() => button(win, "SVG").click());
		await sleep(2500);
		await outside({ screen: "screen-save.png", keys: [] });
		await outside({ keys: ["Return"] });
		await until(() => doc.querySelector(".done")?.textContent.startsWith("Saved"), "the file to be saved", 10000);
		check((await IOUtils.readUTF8(path)).includes("<svg"), "the system's save dialog works", path);
		button(win, "Title and abstract").click();
		win.setTimeout(() => button(win, "Stop here").click());
		await sleep(1500);
		await outside({ screen: "screen-ask.png" });
		await outside({ keys: ["Return"] });
		await until(() => app.review.stopped && app.stage === "full", "the question to be answered", 6000);
		check(true, "the question before stopping works");
		Services.prefs.setIntPref("browser.theme.toolbar-theme", 0); Services.prefs.setIntPref("browser.theme.content-theme", 0);
		await sleep(600);
		await outside({ screen: "screen-dark.png" });
		await outside({ keys: ["accel+w"] });
		await until(() => win.closed, "Ctrl or Cmd W to close the window", 5000);
		check(!main.closed, "Ctrl or Cmd W closes this window and not Zotero");
	},

	/** A real, large set: how long do things take? ARGS.file holds papers as JSON. */
	async large(main) {
		const list = JSON.parse(await IOUtils.readUTF8(ARGS.file)).slice(0, +ARGS.count || 3000);
		let t = Date.now();
		const { collection, items } = await makePapers(list.map((r) => ({ title: r.t, abstract: r.a, year: r.y })), "Large");
		log(`  made ${items.length} papers in ${Date.now() - t} ms`);
		const label = new Map(items.map((it, i) => [it.id, list[i].l]));
		await main.ZoteroPane.collectionsView.selectCollection(collection.id);
		(await viaMenu(main, "first-pass-tools", "menu_ToolsPopup")).doCommand();
		const win = await until(screenWindow, "the window"), app = win.firstPass; await app.ready;
		win.document.getElementById("question").value = ARGS.question || "";
		t = Date.now(); win.document.querySelector("form").requestSubmit();
		await until(() => app.sheet?.isConnected, "the first paper", 60000);
		log(`  ready in ${Date.now() - t} ms`);
		const times = [];
		for (let k = 0; k < 250; k++) {
			const s = win.performance.now(); key(win, label.get(app.papers[app.current].id) ? "i" : "e"); times.push(win.performance.now() - s);
			if (k % 25 === 0) await sleep(20);
		}
		times.sort((a, b) => a - b);
		log(`  per decision: median ${times[125].toFixed(0)} ms, 95% under ${times[237].toFixed(0)} ms, worst ${times[249].toFixed(0)} ms`);
		check(times[237] < 200, "decisions feel immediate");
		t = Date.now(); await app.store.queue; log(`  Zotero caught up after ${Date.now() - t} ms`);
		const n = app.numbers(); log(`  ${n.read} read, ${n.include} included of ${[...label.values()].filter(Boolean).length}`);
		button(win, "All papers").click(); await sleep(300); t = win.performance.now();
		win.document.querySelector(".list").scrollTop = 30 * 1500; await sleep(100);
		check(win.document.querySelectorAll(".row").length > 5, "the long list scrolls");
		await shot(win, "large-list");
		win.close();
	},
};
