"""Runs scenarios side by side and says how they went, also as notes on the run's page.
python tools/ci/check.py <folder from get_zotero.py> <work folder> <scenario> ..."""
import os, pathlib, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
folder, work, names = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2]).resolve(), sys.argv[3:]
zotero = next(p for p in sorted(folder.iterdir()) if p.name.startswith("Zotero"))
work.mkdir(parents=True, exist_ok=True)
env = {**os.environ, "PYTHONIOENCODING": "utf-8"}
running = [(n, subprocess.Popen([sys.executable, str(ROOT / "tools/zotero-check/run.py"), str(zotero), str(work / n), n, "limit=300"],
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env)) for n in names]
failed = False
sys.stdout.reconfigure(encoding="utf-8")
for name, p in running:
    text = p.communicate()[0].decode("utf8", "replace").strip()
    print(f"===== {name}\n{text}\n")
    bad = p.returncode != 0
    failed |= bad
    lines = [l.strip() for l in text.splitlines()]
    short = [l for l in lines if not l.startswith("ok ")][-25:] if bad else [lines[-1], f"{sum(l.startswith('ok ') for l in lines)} checks"]
    if os.environ.get("CI"):
        print(f"::{'error' if bad else 'notice'} title={name}::" + "%0A".join(l.replace("%", "%25") for l in short))
sys.exit(failed)
