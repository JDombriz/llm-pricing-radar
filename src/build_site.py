"""Export open-data JSON/CSV artifacts and offline bootstrap bundle for docs/."""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any

CSV_COLUMNS = [
    "id",
    "name",
    "provider",
    "tier",
    "task_category",
    "modality",
    "context_length",
    "max_output_tokens",
    "input_per_1m",
    "output_per_1m",
    "blended_per_1m",
    "cache_read_per_1m",
    "cache_write_per_1m",
    "batch_input_per_1m",
    "batch_output_per_1m",
    "supports_vision",
    "supports_tools",
    "supports_reasoning",
    "supports_structured_outputs",
    "supports_prompt_caching",
    "supports_batch",
    "supports_batch_and_cache",
    "litellm_matched",
    "deprecation_date",
    "source_url",
]


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _write_csv(path: Path, models: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        for model in models:
            writer.writerow({col: model.get(col, "") for col in CSV_COLUMNS})


def build_site_artifacts(
    latest: dict[str, Any],
    changelog: list[dict[str, Any]],
    history: list[dict[str, Any]],
    data_dir: Path = Path("data"),
    docs_dir: Path = Path("docs"),
) -> None:
    """Write ``latest.json``, ``prices.csv``, ``changelog.json``, ``history.json``, and ``bootstrap.js``."""
    docs_data_dir = docs_dir / "data"

    for target_dir in (data_dir, docs_data_dir):
        _write_json(target_dir / "latest.json", latest)
        _write_json(target_dir / "changelog.json", changelog)
        _write_json(target_dir / "history.json", history)
        _write_csv(target_dir / "prices.csv", latest["models"])

    bootstrap_payload = {
        "latest": latest,
        "changelog": changelog,
        "history": history,
    }
    bootstrap_path = docs_data_dir / "bootstrap.js"
    bootstrap_path.parent.mkdir(parents=True, exist_ok=True)
    bootstrap_path.write_text(
        "window.__LLM_PRICING_BOOTSTRAP__ = "
        + json.dumps(bootstrap_payload, ensure_ascii=False)
        + ";\n",
        encoding="utf-8",
    )
