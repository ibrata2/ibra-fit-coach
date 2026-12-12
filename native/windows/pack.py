"""Build a deterministic asset bundle. Only release frontend files are included."""
import hashlib
import sys
import zipfile
from pathlib import Path

frontend = Path(sys.argv[1]).resolve()
destination = Path(sys.argv[2])
root_allowed = {'.html', '.css', '.mjs', '.js', '.webmanifest', '.json'}
bundle_dirs = ('assets', 'vendor', 'third_party')
files = [f for f in frontend.iterdir()
         if f.is_file() and f.suffix in root_allowed and f.name != 'sw.js']
files += [p for name in bundle_dirs if (frontend / name).is_dir()
          for p in (frontend / name).rglob('*') if p.is_file()]
names = {str(p.relative_to(frontend)) for p in files}
required = {'index.html', 'app.mjs', 'assets/app-icon.png', 'pose.mjs',
            'vendor/mediapipe/pose_landmarker_lite.task',
            'vendor/mediapipe/vision_bundle.mjs',
            'vendor/mediapipe/wasm/vision_wasm_internal.wasm',
            'vendor/mediapipe/wasm/vision_wasm_nosimd_internal.wasm'}
missing = required - names
if missing:
    raise SystemExit(f"Missing release features/assets: {sorted(missing)}")
for p in files:
    if p.is_symlink() or not p.resolve().is_relative_to(frontend):
        raise SystemExit("Asset lies outside approved frontend")
with zipfile.ZipFile(destination, 'w', zipfile.ZIP_DEFLATED, compresslevel=7) as z:
    for p in sorted(files):
        name = str(p.relative_to(frontend))
        entry = zipfile.ZipInfo(name, date_time=(2025, 1, 1, 0, 0, 0))
        entry.compress_type = zipfile.ZIP_DEFLATED
        z.writestr(entry, p.read_bytes(), compresslevel=7)
    entry = zipfile.ZipInfo("licenses/windows-third-party.txt", date_time=(2025, 1, 1, 0, 0, 0))
    entry.compress_type = zipfile.ZIP_DEFLATED
    z.writestr(entry, Path(__file__).with_name("THIRD_PARTY_LICENSES.txt").read_bytes(), compresslevel=7)
print(f"Embedded {len(files)+1} assets ({destination.stat().st_size:,} bytes), "
      f"SHA-256 {hashlib.sha256(destination.read_bytes()).hexdigest()}")
