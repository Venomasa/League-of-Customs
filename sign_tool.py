"""Optional Authenticode signing for the release build.

Windows SmartScreen warns about unsigned downloads. Signing needs a code-signing
certificate (a .pfx file); nothing here works without one, and the build still
succeeds unsigned.

    set LOC_SIGN_PFX=C:\\path\\to\\cert.pfx
    set LOC_SIGN_PASSWORD=...            (if the .pfx has a password)
    set LOC_SIGN_TIMESTAMP=http://timestamp.digicert.com   (optional)
    set LOC_SIGNTOOL=C:\\...\\signtool.exe                  (optional, found automatically)
    python build_installer.py
"""
import glob
import os
import subprocess


def find_signtool():
    explicit = os.environ.get("LOC_SIGNTOOL")
    if explicit and os.path.isfile(explicit):
        return explicit
    kits = os.path.join(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"), "Windows Kits", "10", "bin")
    found = sorted(glob.glob(os.path.join(kits, "*", "x64", "signtool.exe")))
    if not found:
        found = glob.glob(os.path.join(kits, "x64", "signtool.exe"))
    return found[-1] if found else None


def sign(*paths):
    """Sign each file. Returns True when signed, False when signing is not set up."""
    pfx = os.environ.get("LOC_SIGN_PFX")
    if not pfx:
        print("  (not signed: set LOC_SIGN_PFX to sign, see sign_tool.py)")
        return False
    if not os.path.isfile(pfx):
        raise RuntimeError("LOC_SIGN_PFX does not point to a file: " + pfx)
    tool = find_signtool()
    if not tool:
        raise RuntimeError("signtool.exe not found; install the Windows SDK or set LOC_SIGNTOOL")
    cmd = [tool, "sign", "/fd", "SHA256", "/f", pfx,
           "/tr", os.environ.get("LOC_SIGN_TIMESTAMP", "http://timestamp.digicert.com"), "/td", "SHA256",
           "/d", "League of Customs"]
    password = os.environ.get("LOC_SIGN_PASSWORD")
    if password:
        cmd += ["/p", password]
    for path in paths:
        res = subprocess.run(cmd + [path])
        if res.returncode != 0:
            raise RuntimeError("Signing failed for " + path)
        print("  -> signed " + path)
    return True
