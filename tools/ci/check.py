"""Runs scenarios side by side and says how they went, also as notes on the run's page.
python tools/ci/check.py <folder from get_zotero.py> <work folder> <scenario> ..."""
import os, pathlib, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
folder, work, names = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2]).resolve(), sys.argv[3:]
zotero = next(p for p in sorted(folder.iterdir()) if p.name.startswith("Zotero"))
work.mkdir(parents=True, exist_ok=True)
env = {**os.environ, "PYTHONIOENCODING": "utf-8"}


def begin(name, folder, *more):
    return subprocess.Popen([sys.executable, str(ROOT / "tools/zotero-check/run.py"), str(zotero), str(work / folder), name, "limit=180", *more],
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env)


running = [(n, begin(n, n)) for n in names]
failed, hung = False, []
sys.stdout.reconfigure(encoding="utf-8")
for name, p in running:
    text = p.communicate()[0].decode("utf8", "replace").strip()
    print(f"===== {name}\n{text}\n")
    bad = p.returncode != 0
    failed |= bad
    lines = [l.strip() for l in text.splitlines()]
    done = [i for i, l in enumerate(lines) if l.startswith("ok ")][-2:]  # the last steps that worked say where it stopped
    short = [l for i, l in enumerate(lines) if not l.startswith("ok ") or i in done][-60:] if bad else [lines[-1], f"{sum(l.startswith('ok ') for l in lines)} checks"]
    if os.environ.get("CI"):
        print(f"::{'error' if bad else 'notice'} title={name}::" + "%0A".join(l.replace("%", "%25") for l in short))
    if bad and "No result after" in text and name != "desk":  # still a failure; this only narrows down why
        hung.append(name)
for name in hung:
    for label, more in (("alone", []), ("alone, without pictures", ["pictures=0"])):
        p = begin(name, f"{name}-{len(more)}", *more)
        text = p.communicate()[0].decode("utf8", "replace").strip()
        print(f"===== {name}, {label}\n{text}\n")
        lines = [l.strip() for l in text.splitlines()]
        if os.environ.get("CI"):
            print(f"::warning title={name}, {label}::" + "%0A".join(l.replace("%", "%25") for l in (lines[-1:] if p.returncode == 0 else lines[-8:])))
sys.exit(failed)
