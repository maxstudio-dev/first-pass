"""Packs src/ into dist/first-pass-<version>.xpi and writes updates.json.  python tools/build.py
With the word "icons" it draws the icons again first (needs Pillow)."""
import hashlib, json, pathlib, sys, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, DIST = ROOT / "src", ROOT / "dist"
TICKS = [1, .38, 1, 1, .38, .68, .38, 1, .38, .38, .38]  # the strip from the window: included papers thin out


def icon(size):
    from PIL import Image, ImageDraw
    s = size * 8
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, s - 1, s - 1), radius=s * .19, fill=(31, 78, 121, 255))
    left, right, top, base = s * .15, s * .85, s * .24, s * .76
    step = (right - left) / len(TICKS)
    for i, t in enumerate(TICKS):
        x = left + i * step + step * .16
        d.rectangle((x, base - (base - top) * t, x + step * .62, base), fill=(255, 255, 255, 255) if t == 1 else (150, 183, 213, 255))
    return im.resize((size, size), Image.LANCZOS)


def icons():
    (SRC / "icons").mkdir(exist_ok=True)
    for n in (48, 96):
        icon(n).save(SRC / "icons" / f"icon{n}.png", optimize=True)
    bars = "".join(f'<path d="M{1.5 + i * 2.7:.1f} {14 - 11 * t:.1f}h1.6V14h-1.6z"/>' for i, t in enumerate([1, .4, 1, .7, .4]))
    (SRC / "icons" / "menu.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="context-fill">{bars}</svg>\n', encoding="utf8", newline="\n")


def main():
    if "icons" in sys.argv:
        icons()
    manifest = json.loads((SRC / "manifest.json").read_text(encoding="utf8"))
    version, app = manifest["version"], manifest["applications"]["zotero"]
    DIST.mkdir(exist_ok=True)
    out = DIST / f"first-pass-{version}.xpi"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        files = sorted(p for p in SRC.rglob("*") if p.is_file()) + [ROOT / "LICENSE.txt"]
        for p in files:
            info = zipfile.ZipInfo(p.name if p.parent == ROOT else p.relative_to(SRC).as_posix(), (2026, 1, 1, 0, 0, 0))
            info.compress_type, info.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
            z.writestr(info, p.read_bytes())
    digest = hashlib.sha256(out.read_bytes()).hexdigest()
    updates = {"addons": {app["id"]: {"updates": [{
        "version": version, "update_hash": "sha256:" + digest,
        "update_link": f"https://github.com/maxstudio-dev/first-pass/releases/download/v{version}/{out.name}",
        "applications": {"zotero": {"strict_min_version": app["strict_min_version"], "strict_max_version": app["strict_max_version"]}}}]}}}
    (ROOT / "updates.json").write_text(json.dumps(updates, indent=2) + "\n", encoding="utf8", newline="\n")
    print(out.name, out.stat().st_size, "bytes sha256", digest)


main()
