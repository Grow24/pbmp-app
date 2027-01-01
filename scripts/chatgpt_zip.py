#!/usr/bin/env python3
"""List and extract ChatGPT export zip members without loading the archive into memory."""

import json
import os
import re
import sys
import zipfile

SAFE_JSON = re.compile(
    r"^(conversations\.json|conversations-\d+\.json|conversation_asset_file_names\.json)$"
)
SAFE_DAT = re.compile(r"^file[_-][A-Za-z0-9._-]+\.dat$")


def safe_basename(name):
    raw = str(name or "").replace("\\", "/")
    if not raw or raw.endswith("/"):
        return ""
    if raw.startswith("/") or ".." in raw.split("/"):
        return ""
    base = os.path.basename(raw)
    if SAFE_JSON.match(base) or SAFE_DAT.match(base):
        return base
    return ""


def list_members(zip_path):
    members = []
    with zipfile.ZipFile(zip_path) as archive:
        for info in archive.infolist():
            base = safe_basename(info.filename)
            if not base:
                continue
            members.append(
                {
                    "name": info.filename,
                    "base": base,
                    "size": int(info.file_size or 0),
                    "kind": "json" if base.endswith(".json") else "dat",
                }
            )
    members.sort(key=lambda row: (row["kind"] != "json", row["base"]))
    return members


def extract_members(zip_path, dest_dir, names):
    os.makedirs(dest_dir, exist_ok=True)
    wanted = {str(name) for name in names}
    extracted = []
    with zipfile.ZipFile(zip_path) as archive:
        by_name = {info.filename: info for info in archive.infolist()}
        for name in wanted:
            info = by_name.get(name)
            base = safe_basename(name)
            if not info or not base:
                continue
            target = os.path.join(dest_dir, base)
            with archive.open(info) as source, open(target, "wb") as out:
                while True:
                    chunk = source.read(1024 * 1024)
                    if not chunk:
                        break
                    out.write(chunk)
            extracted.append({"name": name, "base": base, "path": target, "size": os.path.getsize(target)})
    return extracted


def main():
    if len(sys.argv) < 3:
        raise SystemExit("usage: chatgpt_zip.py list ZIP | extract ZIP DEST")
    command = sys.argv[1]
    zip_path = sys.argv[2]
    if command == "list":
        json.dump({"ok": True, "members": list_members(zip_path)}, sys.stdout)
        return
    if command == "extract":
        if len(sys.argv) < 4:
            raise SystemExit("usage: chatgpt_zip.py extract ZIP DEST")
        dest_dir = sys.argv[3]
        names = json.load(sys.stdin)
        if not isinstance(names, list):
            raise SystemExit("extract list must be a JSON array")
        json.dump({"ok": True, "extracted": extract_members(zip_path, dest_dir, names)}, sys.stdout)
        return
    raise SystemExit("unknown command")


if __name__ == "__main__":
    main()
