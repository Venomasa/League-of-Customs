import os
import re
import zipfile
import subprocess
import bundle
import sign_tool

# The version is written once, in src/js/app.js.
VERSION = re.search(r'APP_VERSION = "(v[\d.]+)"', open(r'src\js\app.js', encoding='utf-8').read()).group(1)

print(f"=== Building League of Customs {VERSION} Packages ===")

# 0. Kill running instances to avoid file lock
print("0. Checking for running instances...")
try:
    subprocess.run(['taskkill', '/F', '/IM', 'LeagueOfCustoms.exe'], capture_output=True)
    subprocess.run(['taskkill', '/F', '/IM', 'Uninstall.exe'], capture_output=True)
except Exception:
    pass

# 1. Bundle Frontend Assets & Compile LeagueOfCustoms.exe
print("1. Bundling frontend assets & compiling LeagueOfCustoms.exe...")
bundle.bundle()

dist_dir = 'dist'
os.makedirs(dist_dir, exist_ok=True)
csc = r'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'

res = subprocess.run([
    csc, '/nologo', '/optimize+', '/target:winexe',
    r'/win32icon:assets\app.ico',
    r'/res:src\index.bundle.html,index.html',
    r'/r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll,System.Web.Extensions.dll,System.Management.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,Microsoft.Web.WebView2.Core.dll,Microsoft.Web.WebView2.WinForms.dll',
    '/out:LeagueOfCustoms.exe',
    r'src\LeagueOfCustoms.cs',
    r'src\Host\*.cs'
])
if res.returncode != 0:
    raise RuntimeError("Failed to compile LeagueOfCustoms.exe")
print("  -> LeagueOfCustoms.exe compiled successfully.")
sign_tool.sign("LeagueOfCustoms.exe")

# 2. Compile Uninstall.exe
print("2. Compiling Uninstall.exe...")
res = subprocess.run([
    csc, '/nologo', '/optimize+', '/target:winexe',
    r'/win32icon:assets\app.ico',
    r'/r:System.dll,System.Windows.Forms.dll',
    r'/out:src\Installer\Uninstall.exe',
    r'src\Installer\Uninstall.cs'
])
if res.returncode != 0:
    raise RuntimeError("Failed to compile Uninstall.exe")
print("  -> Uninstall.exe compiled successfully.")
sign_tool.sign(r"src\Installer\Uninstall.exe")

# 3. Build payload.zip for installer
print("3. Packing payload.zip for Setup...")
payload_zip = r'src\Installer\payload.zip'
files_to_pack = [
    ('LeagueOfCustoms.exe', 'LeagueOfCustoms.exe'),
    ('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.Core.dll'),
    ('Microsoft.Web.WebView2.WinForms.dll', 'Microsoft.Web.WebView2.WinForms.dll'),
    ('WebView2Loader.dll', 'WebView2Loader.dll'),
    (r'src\Installer\Uninstall.exe', 'Uninstall.exe'),
    (r'assets\app.ico', r'assets\app.ico'),
    (r'assets\app.ico', 'app.ico'),
    (r'assets\app.png', r'assets\app.png'),
    (r'README.md', 'README.md'),
    (r'CHANGELOG.md', 'CHANGELOG.md'),
    (r'index.html', 'index.html'),
    (r'src\index.html', r'src\index.html'),
    (r'src\index.bundle.html', r'src\index.bundle.html'),
    (r'src\css\style.css', r'src\css\style.css')
]

# Add modular JS files
for js_file in os.listdir(r'src\js'):
    if js_file.endswith('.js'):
        files_to_pack.append((os.path.join(r'src\js', js_file), os.path.join(r'src\js', js_file)))

# Add role and rune icons recursively from both assets and src/assets
for asset_base in [r'assets', r'src\assets']:
    if os.path.exists(asset_base):
        for root, dirs, files in os.walk(asset_base):
            for f in files:
                full_path = os.path.join(root, f)
                if not any(item[1] == full_path for item in files_to_pack):
                    files_to_pack.append((full_path, full_path))

with zipfile.ZipFile(payload_zip, 'w', zipfile.ZIP_DEFLATED) as z:
    for src, arc in files_to_pack:
        z.write(src, arc)
        print(f"  Packed: {arc}")

print(f"  -> payload.zip size: {os.path.getsize(payload_zip):,} bytes")

# 4. Compile Setup.exe
print(f"4. Compiling LeagueOfCustoms-Setup-{VERSION}.exe...")
setup_exe = os.path.join(dist_dir, f'LeagueOfCustoms-Setup-{VERSION}.exe')
res = subprocess.run([
    csc, '/nologo', '/optimize+', '/target:winexe',
    r'/win32icon:assets\app.ico',
    r'/res:src\Installer\payload.zip,payload.zip',
    r'/res:assets\app.ico,app.ico',
    r'/res:assets\app.png,app.png',
    r'/r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll',
    f'/out:{setup_exe}',
    r'src\Installer\Setup.cs'
])
if res.returncode != 0:
    raise RuntimeError("Failed to compile Setup.exe")
sign_tool.sign(setup_exe)
print(f"  -> {setup_exe} built successfully! Size: {os.path.getsize(setup_exe):,} bytes")

# 5. Create Portable zip
print("5. Packaging Portable ZIP...")
portable_zip = os.path.join(dist_dir, f'LeagueOfCustoms-{VERSION}-Portable.zip')
portable_files = [
    ('LeagueOfCustoms.exe', 'LeagueOfCustoms/LeagueOfCustoms.exe'),
    ('Microsoft.Web.WebView2.Core.dll', 'LeagueOfCustoms/Microsoft.Web.WebView2.Core.dll'),
    ('Microsoft.Web.WebView2.WinForms.dll', 'LeagueOfCustoms/Microsoft.Web.WebView2.WinForms.dll'),
    ('WebView2Loader.dll', 'LeagueOfCustoms/WebView2Loader.dll'),
    ('build_exe.bat', 'LeagueOfCustoms/build_exe.bat'),
    ('bundle.py', 'LeagueOfCustoms/bundle.py'),
    ('README.md', 'LeagueOfCustoms/README.md'),
    ('CHANGELOG.md', 'LeagueOfCustoms/CHANGELOG.md'),
    ('index.html', 'LeagueOfCustoms/index.html'),
    (r'assets\app.ico', r'LeagueOfCustoms/assets/app.ico'),
    (r'assets\app.png', r'LeagueOfCustoms/assets/app.png'),
    (r'src\index.html', r'LeagueOfCustoms/src/index.html'),
    (r'src\index.bundle.html', r'LeagueOfCustoms/src/index.bundle.html'),
    (r'src\css\style.css', r'LeagueOfCustoms/src/css/style.css'),
    (r'src\LeagueOfCustoms.cs', r'LeagueOfCustoms/src/LeagueOfCustoms.cs')
] + [(os.path.join('src', 'Host', f), 'LeagueOfCustoms/src/Host/' + f) for f in sorted(os.listdir(os.path.join('src', 'Host'))) if f.endswith('.cs')]
for js_file in os.listdir(r'src\js'):
    if js_file.endswith('.js'):
        portable_files.append((os.path.join(r'src\js', js_file), f'LeagueOfCustoms/src/js/{js_file}'))
for asset_base in [r'assets', r'src\assets']:
    if os.path.exists(asset_base):
        for root, dirs, files in os.walk(asset_base):
            for f in files:
                full_path = os.path.join(root, f)
                arc_path = f'LeagueOfCustoms/{full_path.replace("\\", "/")}'
                if not any(item[1] == arc_path for item in portable_files):
                    portable_files.append((full_path, arc_path))

with zipfile.ZipFile(portable_zip, 'w', zipfile.ZIP_DEFLATED) as z:
    for src, arc in portable_files:
        z.write(src, arc)

print(f"  -> {portable_zip} built successfully! Size: {os.path.getsize(portable_zip):,} bytes")

# Clean temp payload.zip
if os.path.exists(payload_zip):
    os.remove(payload_zip)

print("\n=== All Release Packages Ready in dist/ ===")
for f in os.listdir(dist_dir):
    p = os.path.join(dist_dir, f)
    print(f" - {f} ({os.path.getsize(p):,} bytes)")
