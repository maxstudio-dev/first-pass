"""Runs First Pass inside a real, separate Zotero: own profile, own data folder, no network, no window on the screen.
Works on Windows, macOS and Linux.

python tools/zotero-check/run.py <folder with Zotero, or Zotero.app> <work folder> <scenario> [key=value ...]

The scenario "desk" needs a visible window and presses real keys, so it only runs on a test computer (environment variable CI).
"""
import json, os, pathlib, shutil, subprocess, sys, time, zipfile

import desk

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
zotero, work, scenario = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]).resolve(), sys.argv[3]
args = dict(a.split("=", 1) for a in sys.argv[4:])
limit = int(args.pop("limit", 100))
if work.exists():
    if not (work / "first-pass-check").exists():
        sys.exit("The work folder exists and is not from this script.")
    if args.pop("keep", "") != "1":
        shutil.rmtree(work)
profile, data, out = work / "profile", work / "data", work / "out"
for d in (profile / "extensions", data, out):
    d.mkdir(parents=True, exist_ok=True)
(work / "first-pass-check").touch()
prefs = {
    "extensions.autoDisableScopes": 0, "xpinstall.signatures.required": False, "extensions.update.enabled": False,
    "app.update.enabled": False, "app.update.auto": False, "extensions.zotero.automaticScraperUpdates": False,
    "extensions.zotero.firstRun2": False, "extensions.zotero.firstRunGuidance": False, "extensions.zotero.httpServer.enabled": False,
    "extensions.zotero.sync.autoSync": False, "extensions.zotero.useDataDir": True, "extensions.zotero.dataDir": str(data),
    "extensions.zotero.firstRun.skipFirefoxProfileAccessCheck": True,
    # Never touch the Word or LibreOffice of this computer.
    "extensions.zoteroWinWordIntegration.skipInstallation": True, "extensions.zoteroOpenOfficeIntegration.skipInstallation": True,
    "extensions.zoteroMacWordIntegration.skipInstallation": True,
    # Everything that would leave the computer ends at a closed port.
    "network.proxy.type": 1, "network.proxy.http": "127.0.0.1", "network.proxy.http_port": 9, "network.proxy.ssl": "127.0.0.1", "network.proxy.ssl_port": 9,
    "network.proxy.no_proxies_on": "", "browser.theme.toolbar-theme": 1, "browser.theme.content-theme": 1,
}
if "locale" in args:
    prefs |= {"intl.locale.requested": args["locale"], "intl.locale.matchOS": False}
(profile / "user.js").write_text("".join(f"user_pref({json.dumps(k)}, {json.dumps(v)});\n" for k, v in prefs.items()), encoding="utf8")
version = json.loads((ROOT / "src/manifest.json").read_text(encoding="utf8"))["version"]
if args.get("plugin") != "0":
    shutil.copy(args.get("xpi", ROOT / f"dist/first-pass-{version}.xpi"), profile / "extensions/first-pass@maxstudio-dev.github.io.xpi")
with zipfile.ZipFile(profile / "extensions/check@first-pass.xpi", "w") as z:
    z.writestr("manifest.json", json.dumps({"manifest_version": 2, "name": "check", "version": "1", "applications": {"zotero": {
        "id": "check@first-pass", "update_url": "https://example.invalid/u.json", "strict_min_version": "7.9", "strict_max_version": "11.*"}}}))
    z.writestr("bootstrap.js", "\n".join([f"var OUT = {json.dumps(str(out))}, SCENARIO = {json.dumps(scenario)}, ARGS = {json.dumps(args)};",
        *(p.read_text(encoding="utf8") for p in sorted(HERE.glob("*.js")))]))
visible = scenario == "desk"
if visible and not os.environ.get("CI"):
    sys.exit("This scenario presses real keys. It only runs on a test computer.")
program = next((f for f in (zotero / "zotero.exe", zotero / "Contents/MacOS/zotero", zotero / "zotero") if f.exists()), None)
if not program:
    sys.exit(f"No Zotero in {zotero}")
command = [str(program), "-profile", str(profile), "-datadir", str(data), "-no-remote", "-purgecaches"]
env = dict(os.environ)
if visible:
    if os.name == "nt":
        command.append("-wait-for-browser")  # else zotero.exe starts the real program and ends
else:
    command.append("-headless")
    env.update(MOZ_HEADLESS="1", MOZ_HEADLESS_WIDTH="1400", MOZ_HEADLESS_HEIGHT="1000")
start = time.time()
p = subprocess.Popen(command, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=os.name != "nt")
result = out / "result.json"


def pid():
    """The process that has the window. On Windows that is not the one started above."""
    file = out / "pid"
    return int(file.read_text() or p.pid) if file.exists() else p.pid


while time.time() - start < limit and not result.exists() and p.poll() is None:
    if visible:
        desk.serve(out, pid())
    time.sleep(.15)
seen = ""
if not result.exists():  # what is it doing?
    seen = f"Ended by itself with {p.poll()}." if p.poll() is not None else "Still running."
    if visible:
        desk.screen(out / "last-seen.png")
    if sys.platform == "darwin" and p.poll() is None:
        busy = subprocess.run(["ps", "-o", "%cpu=,stat=,time=", "-p", str(p.pid)], capture_output=True, text=True).stdout.strip()
        stack = subprocess.run(["sample", str(p.pid), "2"], capture_output=True, text=True).stdout.split("Call graph:")[-1]
        seen += f" {busy}\n" + "\n".join(l.strip()[:150] for l in stack.splitlines()[:45])
try:
    p.wait(12 if result.exists() else 1)
except subprocess.TimeoutExpired:  # end only what was started above
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(p.pid), "/T", "/F"], capture_output=True)
    else:
        os.killpg(p.pid, 9)
if not result.exists():
    log = out / "log.txt"
    print(log.read_text(encoding="utf8")[-3000:] if log.exists() else "It did not begin.")
    sys.exit(f"No result after {time.time() - start:.0f} s. {seen}")
r = json.loads(result.read_text(encoding="utf8"))
for line in r["steps"]:
    print(line)
print("Zotero", r["zotero"], "on", r["system"], scenario, f"{time.time() - start:.0f} s:", "PASSED" if r["ok"] else "FAILED", *(f"\n{e}" for e in r["errors"]))
sys.exit(0 if r["ok"] else 1)
