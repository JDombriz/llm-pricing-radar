"""Main ETL entrypoint for LLM Pricing Radar."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from src.build_site import build_site_artifacts
from src.diff_engine import compute_diff, update_changelog, update_history
from src.fetch import fetch_litellm_prices, fetch_openrouter_models, fetch_usd_to_eur_rate
from src.normalize import normalize_models


def _load_json_if_exists(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return default


def run_pipeline(data_dir: Path = Path("data"), docs_dir: Path = Path("docs")) -> dict[str, Any]:
    """Execute fetch -> normalize -> diff -> build_site and return the normalized dataset."""
    raw_openrouter = fetch_openrouter_models()
    raw_litellm = fetch_litellm_prices()
    fx_rates = fetch_usd_to_eur_rate()

    previous_latest = _load_json_if_exists(data_dir / "latest.json", None)
    existing_changelog = _load_json_if_exists(data_dir / "changelog.json", [])
    existing_history = _load_json_if_exists(data_dir / "history.json", [])

    current_latest = normalize_models(raw_openrouter, raw_litellm, fx_rates=fx_rates)
    diff_entry = compute_diff(previous_latest, current_latest)
    changelog = update_changelog(existing_changelog, diff_entry)
    history = update_history(existing_history, current_latest["summary"])

    build_site_artifacts(
        latest=current_latest,
        changelog=changelog,
        history=history,
        data_dir=data_dir,
        docs_dir=docs_dir,
    )
    return current_latest


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the LLM Pricing Radar ETL pipeline.")
    parser.add_argument("--data-dir", type=Path, default=Path("data"), help="Output directory for data files.")
    parser.add_argument("--docs-dir", type=Path, default=Path("docs"), help="Output directory for GitHub Pages site.")
    args = parser.parse_args()

    dataset = run_pipeline(data_dir=args.data_dir, docs_dir=args.docs_dir)
    s = dataset["summary"]
    fx = s.get("fx") or {}
    print(
        f"Synced {s['total_models']} models across {s['provider_count']} providers "
        f"(LiteLLM matched: {s['litellm_matched_count']}, "
        f"median blended: ${s['median_blended_per_1m']:.4f}/1M, "
        f"FX: 1 USD = {fx.get('usd_to_eur', 0.92):.4f} EUR)."
    )


if __name__ == "__main__":
    main()
