"""Real key presses and pictures of the real screen, for test computers only. Asked for by the scenario through small files."""
import json, pathlib, subprocess, sys, time

MAC, WIN = sys.platform == "darwin", sys.platform == "win32"


def run(*command):
    r = subprocess.run(command, capture_output=True, text=True, timeout=30)
    if r.returncode:
        print("desk:", command[0], r.stderr.strip()[:300], file=sys.stderr)


def front(pid):
    if MAC:
        run("osascript", "-e", f'tell application "System Events" to set frontmost of (first process whose unix id is {pid}) to true')
    elif WIN:
        run("powershell", "-NoProfile", "-Command", f"(New-Object -ComObject WScript.Shell).AppActivate({pid})")


def press(key):
    """A letter, a digit, 'Return', 'Escape', or 'accel+x' (Cmd on a Mac, Ctrl elsewhere)."""
    accel, name = key.startswith("accel+"), key.split("+")[-1]
    if MAC:
        codes = {"Return": 36, "Escape": 53, "Right": 124}
        what = f"key code {codes[name]}" if name in codes else f'keystroke "{name}"'
        run("osascript", "-e", f'tell application "System Events" to {what}' + (" using command down" if accel else ""))
    elif WIN:
        name = {"Return": "{ENTER}", "Escape": "{ESC}", "Right": "{RIGHT}"}.get(name, name)
        run("powershell", "-NoProfile", "-Command", "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('" + ("^" if accel else "") + name + "')")
    else:
        run("xdotool", "key", "--clearmodifiers", ("ctrl+" if accel else "") + name)


def screen(path):
    if MAC:
        run("screencapture", "-x", str(path))
    elif WIN:
        from PIL import ImageGrab
        ImageGrab.grab().save(path)
    else:
        run("import", "-window", "root", str(path))


def serve(out: pathlib.Path, pid):
    for ask in sorted(out.glob("ask-*.json")):
        want = json.loads(ask.read_text(encoding="utf8"))
        if want.get("front"):
            front(pid)
            time.sleep(.4)
        for key in want.get("keys", []):
            press(key)
            time.sleep(.12)
        if want.get("screen"):
            time.sleep(.5)
            screen(out / want["screen"])
        ask.unlink()
