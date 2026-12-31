// The strip: one line per paper read, in reading order. Tall lines are included papers. When they thin out
// to the right, most of what matters has been found.

export function drawStrip(canvas, marks, total) {
	const css = getComputedStyle(document.documentElement), color = (n) => css.getPropertyValue(n).trim();
	const ratio = window.devicePixelRatio || 1, w = Math.round(canvas.clientWidth * ratio), hgt = Math.round(canvas.clientHeight * ratio);
	if (!w || !hgt) return;
	canvas.width = w; canvas.height = hgt;
	const g = canvas.getContext("2d"), step = w / Math.max(1, total);
	// Whole pixels, so that every line is equally sharp. A gap only where there is room for one.
	const gap = step >= 3 ? Math.max(1, Math.round(step * 0.28)) : 0, left = (i) => Math.round(i * step);
	g.fillStyle = color("--line");
	g.fillRect(0, hgt - ratio, w, ratio);
	for (const [kind, tall, paint] of [["exclude", 0.36, "--out"], ["maybe", 0.68, "--maybe"], ["include", 1, "--include"]]) {
		g.fillStyle = color(paint);
		marks.forEach((m, i) => { if (m === kind) g.fillRect(left(i), Math.round(hgt * (1 - tall)), Math.max(1, left(i + 1) - left(i) - gap), Math.round(hgt * tall)); });
	}
}
