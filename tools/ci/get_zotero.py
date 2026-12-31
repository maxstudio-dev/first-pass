"""Downloads and unpacks Zotero from zotero.org for the system this runs on.  python tools/ci/get_zotero.py <version> <folder>"""
import pathlib, platform, shutil, subprocess, sys, tarfile, urllib.request, zipfile

version, folder = sys.argv[1], pathlib.Path(sys.argv[2]).resolve()
arm = platform.machine().lower() in ("arm64", "aarch64")
name = {"win32": f"Zotero-{version}_win-{'arm64' if arm else 'x64'}.zip", "darwin": f"Zotero-{version}.dmg"}.get(sys.platform, f"Zotero-{version}_linux-{'arm64' if arm else 'x86_64'}.tar.xz")
folder.mkdir(parents=True)
file = folder / name
urllib.request.urlretrieve(f"https://download.zotero.org/client/release/{version}/{name}", file)
print(name, file.stat().st_size, "bytes")
if name.endswith(".zip"):
    zipfile.ZipFile(file).extractall(folder)
elif name.endswith(".dmg"):
    mount = folder / "mounted"
    subprocess.run(["hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", str(mount), str(file)], check=True, stdout=subprocess.DEVNULL)
    shutil.copytree(mount / "Zotero.app", folder / "Zotero.app", symlinks=True)
    subprocess.run(["hdiutil", "detach", str(mount)], check=True, stdout=subprocess.DEVNULL)
else:
    tarfile.open(file).extractall(folder, filter="tar")
file.unlink()
