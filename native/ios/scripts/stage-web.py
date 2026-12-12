#!/usr/bin/env python3
"""Stage the app's shipped files only; never copy user data or an entire worktree."""
import argparse
import json
from pathlib import Path
import shutil
import struct

TOP = {".html", ".mjs", ".js", ".css", ".json", ".webmanifest"}
WEB = TOP | {".wasm", ".task", ".onnx", ".tflite", ".bin", ".data", ".png", ".jpg", ".jpeg", ".ico", ".svg", ".webp", ".woff2", ".txt"}
DIRS = ("assets", "vendor", "models", "runtime", "wasm")
LEGAL = {"license", "license.md", "notice", "notice.md", "third_party_notices.md", "readme.md", "sha256sums"}

parser = argparse.ArgumentParser()
parser.add_argument("frontend", type=Path)
parser.add_argument("web", type=Path)
parser.add_argument("icon", type=Path)
args = parser.parse_args()
src = args.frontend.resolve(strict=True)
dest = args.web
if dest.exists():
    raise SystemExit("iOS Web staging directory must be fresh; refusing to overwrite.")
if not (src / "index.html").is_file():
    raise SystemExit("Frontend index.html missing.")
dest.mkdir(parents=True)

def copy(path):
    rel = path.relative_to(src)
    if path.is_symlink() or any(part.startswith(".") for part in rel.parts):
        raise SystemExit(f"Unexpected symlink or hidden resource {rel}; stopped.")
    target = dest / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(path, target)

for path in sorted(src.iterdir()):
    if path.is_file() and path.suffix.lower() in TOP and path.name not in {"package.json", "package-lock.json"}:
        copy(path)
for subdir in DIRS:
    base = src / subdir
    if not base.exists():
        continue
    if base.is_symlink():
        raise SystemExit(f"Symlinked resource path {base.name} is not allowed.")
    for path in sorted(base.rglob("*")):
        if path.is_symlink():
            raise SystemExit(f"Unexpected symlink in {subdir}.")
        if path.is_file() and (path.suffix.lower() in WEB or path.name.lower() in LEGAL):
            copy(path)

if not (dest / "app.mjs").is_file():
    raise SystemExit("Frontend app.mjs missing.")
source_icon = src / "assets" / "app-icon.png"
if source_icon.is_symlink():
    raise SystemExit("Unexpected symlink for app icon.")
with source_icon.open("rb") as source:
    header = source.read(26)
if len(header) != 26 or header[:8] != b"\x89PNG\r\n\x1a\n" or struct.unpack(">II", header[16:24]) != (1024, 1024):
    raise SystemExit("The app icon must be the original 1024×1024 PNG.")
if header[25] != 2:
    raise SystemExit("Use opaque 24-bit RGB PNG (no alpha or indexed transparency).")
args.icon.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(source_icon, args.icon)
bundle = sorted(p.relative_to(dest).as_posix() for p in dest.rglob("*") if p.is_file())
if (src / "vendor" / "mediapipe").is_dir():
    if not any(p.endswith(".wasm") for p in bundle) or not any(p.endswith((".task", ".tflite")) for p in bundle):
        raise SystemExit("MediaPipe directory is missing a local WASM runtime or model.")
print(json.dumps({"stagedFiles": len(bundle), "bytes": sum((dest / p).stat().st_size for p in bundle)}, ensure_ascii=False))
