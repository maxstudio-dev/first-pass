// Invented papers. Nobody wrote them, no journal has these names.
var SAMPLE = (() => {
	let a = 20261228;
	const rnd = () => { a = (Math.imul(a ^ (a >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return a / 4294967296; };
	const of = (l) => l[Math.floor(rnd() * l.length)];
	const surnames = "Aldana Brandvold Castellane Dorfner Eskelund Farrowe Gjerstad Hallström Ibekwe Jurado Kettering Lindqvist Marchetti Nakasone Oyelaran Pellegrin Quintero Rasmussen Sørbø Tanabe Uchenna Valkonen Weatherby Yamashiro Zeller".split(" ");
	const journals = ["Journal of Sleep Practice", "Annals of Behavioural Trials", "Northern Medicine Reports", "Clinical Rest and Recovery", "Archives of Primary Health", "Psychology in Care"];
	const who = ["older adults", "adults in primary care", "nurses on night shifts", "university students", "cancer survivors", "veterans", "people with chronic pain"];
	const yes = ["Cognitive behavioural therapy for insomnia in {w}: a randomised controlled trial", "Digital cognitive behavioural therapy for insomnia among {w}: randomised trial with 12-month follow-up",
		"Group-based CBT-I versus sleep hygiene education in {w}", "Brief behavioural treatment for insomnia in {w}: a pragmatic randomised trial", "Sleep restriction therapy delivered by nurses for {w} with insomnia"];
	const near = ["Prevalence of insomnia symptoms in {w}: a cross-sectional survey", "Zolpidem and next-day driving performance in {w}", "Melatonin for sleep onset in {w}: dose-finding study", "Sleep apnoea and hypertension in {w}: cohort study",
		"Attitudes of general practitioners towards sleeping pills for {w}", "Actigraphy compared with sleep diaries in {w}"];
	const far = ["Mindfulness training and burnout in {w}", "Exercise and depressive symptoms in {w}: cohort study", "Dietary fibre intake and glucose control in {w}", "Telephone support for smoking cessation in {w}",
		"Falls prevention programmes for {w}: cost analysis", "Vaccination uptake among {w} after reminder letters", "Physiotherapy after hip fracture in {w}", "Screen time and eye strain in {w}"];
	const bodies = {
		yes: () => `BACKGROUND: Insomnia is common in ${of(who)}, and access to psychological treatment is limited. METHODS: We randomised ${80 + Math.floor(rnd() * 320)} participants with chronic insomnia to cognitive behavioural therapy for insomnia (CBT-I) or ${of(["sleep hygiene education", "a waiting list", "usual care"])}. Treatment consisted of ${4 + Math.floor(rnd() * 5)} weekly sessions of sleep restriction, stimulus control and cognitive restructuring. The primary outcome was the Insomnia Severity Index after ${of(["8 weeks", "12 weeks", "6 months"])}. RESULTS: Insomnia severity fell more with CBT-I than in the control group (mean difference ${(2 + rnd() * 5).toFixed(1)} points), and sleep efficiency improved in sleep diaries. Gains were kept at follow-up. CONCLUSIONS: CBT-I improved insomnia in this population and could be offered ${of(["online", "in groups", "by trained nurses"])}.`,
		near: () => `We studied sleep in ${of(who)}. Data came from ${of(["questionnaires", "medical records", "a sleep laboratory", "interviews"])} of ${200 + Math.floor(rnd() * 4000)} people. ${of(["Prevalence of poor sleep was higher in women.", "Hypnotic drugs were prescribed often.", "Agreement between methods was moderate.", "Blood pressure rose with the severity of apnoea."])} ${of(["Longitudinal studies are needed.", "Prescribing should be reviewed regularly.", "The findings may help to plan services."])}`,
		far: () => `${of(["OBJECTIVE: To examine a health programme.", "AIMS: To describe outcomes in routine care."])} We followed ${of(who)} for ${1 + Math.floor(rnd() * 9)} years. ${of(["Attendance was the strongest predictor of benefit.", "Costs were lower than expected.", "Symptoms changed little over time.", "Reminder letters raised uptake slightly."])} ${of(["Results were similar across regions.", "Participants valued personal contact.", "Loss to follow-up was considerable."])} Implications for practice are discussed.`,
	};
	const make = (kind, titles) => ({ kind, title: of(titles).replace("{w}", of(who)), abstract: rnd() < 0.05 ? "" : bodies[kind](), year: 2004 + Math.floor(rnd() * 22), journal: of(journals),
		authors: Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => of(surnames)), doi: `10.5555/fp.${Math.floor(rnd() * 1e8)}` });
	const list = [];
	for (let i = 0; i < 240; i++) list.push(make(i % 12 === 5 ? "yes" : i % 3 === 0 ? "near" : "far", i % 12 === 5 ? yes : i % 3 === 0 ? near : far));
	// Two repeats, one with odd characters in it.
	list.push({ ...list[5], doi: "", title: list[5].title.toUpperCase() }, { ...list[17] });
	list.push({ kind: "far", title: 'Tricky <b>markup</b> & "quotes" <img src=x onerror=alert(1)> in titles', abstract: "=cmd|' /C calc'!A0 <script>alert(1)</script> p < 0.05 & n > 3", year: 2020, authors: ["O'Brien <i>x</i>"], journal: "" });
	return list;
})();
