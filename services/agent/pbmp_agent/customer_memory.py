"""Per-customer preference memory. Working memory stays in the conversation thread."""

from __future__ import annotations

import json
import os
from pathlib import Path

_MEMORY: dict[str, list[str]] = {}
_LOADED_FROM: str | None = None


def memory_path() -> Path:
    configured = os.environ.get("PBMP_AGENT_MEMORY_PATH", "").strip()
    if configured:
        return Path(configured)
    here = Path(__file__).resolve()
    repo_root = here.parents[3]
    if (repo_root / "package.json").exists():
        return repo_root / "data" / "agent-memory.json"
    return Path("/tmp/pbmp-agent-memory.json")


def reset_memory() -> None:
    global _LOADED_FROM
    _MEMORY.clear()
    _LOADED_FROM = None


def _load_file() -> None:
    global _LOADED_FROM
    path = memory_path()
    key = str(path)
    if _LOADED_FROM == key:
        return
    _MEMORY.clear()
    _LOADED_FROM = key
    if not path.exists():
        return
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return
    if not isinstance(payload, dict):
        return
    for user_id, rows in payload.items():
        if isinstance(rows, list):
            _MEMORY[str(user_id)] = [str(item) for item in rows if str(item).strip()]


def _save_file() -> None:
    path = memory_path()
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(_MEMORY, indent=2), encoding="utf-8")
    except OSError:
        return


def read_preferences(user_id: str) -> list[str]:
    _load_file()
    return list(_MEMORY.get(str(user_id), []))


def save_preference(user_id: str, preference: str) -> list[str]:
    _load_file()
    text = " ".join(str(preference or "").split()).strip()
    if not text:
        return read_preferences(user_id)
    rows = _MEMORY.setdefault(str(user_id), [])
    if text not in rows:
        rows.append(text[:240])
    _save_file()
    return list(rows)
