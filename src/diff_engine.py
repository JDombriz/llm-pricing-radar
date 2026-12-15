"""Compute daily pricing diffs, market changelog, and historical KPI snapshots."""

from __future__ import annotations

from typing import Any

MIN_ABS_DIFF = 0.0001
MIN_REL_DIFF = 0.001  # 0.1%


def _changed_significantly(old_val: float, new_val: float) -> bool:
    """Return True when price delta exceeds both absolute and relative noise thresholds."""
    abs_diff = abs(new_val - old_val)
    if abs_diff <= MIN_ABS_DIFF:
        return False
    denom = max(old_val, new_val, MIN_ABS_DIFF)
    return (abs_diff / denom) > MIN_REL_DIFF


def compute_diff(
    previous_dataset: dict[str, Any] | None,
    current_dataset: dict[str, Any],
) -> dict[str, Any]:
    """Compare ``previous_dataset`` and ``current_dataset`` to produce a daily diff entry."""
    summary = current_dataset["summary"]
    date = summary["date"]
    updated_at = summary["updated_at"]

    if not previous_dataset or not previous_dataset.get("models"):
        return {
            "date": date,
            "updated_at": updated_at,
            "is_baseline": True,
            "added": [],
            "removed": [],
            "price_changes": [],
            "stats": {
                "added_count": 0,
                "removed_count": 0,
                "price_drops_count": 0,
                "price_increases_count": 0,
            },
        }

    prev_map = {m["id"]: m for m in previous_dataset["models"]}
    curr_map = {m["id"]: m for m in current_dataset["models"]}

    added = [
        {
            "id": curr_map[mid]["id"],
            "name": curr_map[mid]["name"],
            "provider": curr_map[mid]["provider"],
            "blended_per_1m": curr_map[mid]["blended_per_1m"],
        }
        for mid in sorted(set(curr_map) - set(prev_map))
    ]

    removed = [
        {
            "id": prev_map[mid]["id"],
            "name": prev_map[mid]["name"],
            "provider": prev_map[mid]["provider"],
            "blended_per_1m": prev_map[mid]["blended_per_1m"],
        }
        for mid in sorted(set(prev_map) - set(curr_map))
    ]

    price_changes: list[dict[str, Any]] = []
    drops = 0
    increases = 0

    for mid in sorted(set(curr_map) & set(prev_map)):
        old_m = prev_map[mid]
        new_m = curr_map[mid]

        in_changed = _changed_significantly(old_m["input_per_1m"], new_m["input_per_1m"])
        out_changed = _changed_significantly(old_m["output_per_1m"], new_m["output_per_1m"])
        if not (in_changed or out_changed):
            continue

        old_blend = old_m["blended_per_1m"]
        new_blend = new_m["blended_per_1m"]
        if old_blend > 0:
            pct = round(((new_blend - old_blend) / old_blend) * 100.0, 2)
        else:
            pct = 100.0 if new_blend > 0 else 0.0

        direction = "drop" if new_blend < old_blend else "increase"
        if direction == "drop":
            drops += 1
        else:
            increases += 1

        price_changes.append(
            {
                "id": new_m["id"],
                "name": new_m["name"],
                "provider": new_m["provider"],
                "old_input_per_1m": old_m["input_per_1m"],
                "new_input_per_1m": new_m["input_per_1m"],
                "old_output_per_1m": old_m["output_per_1m"],
                "new_output_per_1m": new_m["output_per_1m"],
                "old_blended_per_1m": old_blend,
                "new_blended_per_1m": new_blend,
                "blended_pct_change": pct,
                "direction": direction,
            }
        )

    return {
        "date": date,
        "updated_at": updated_at,
        "is_baseline": False,
        "added": added,
        "removed": removed,
        "price_changes": price_changes,
        "stats": {
            "added_count": len(added),
            "removed_count": len(removed),
            "price_drops_count": drops,
            "price_increases_count": increases,
        },
    }


def update_changelog(
    existing_changelog: list[dict[str, Any]] | None,
    diff_entry: dict[str, Any],
    max_days: int = 90,
) -> list[dict[str, Any]]:
    """Upsert ``diff_entry`` by date, keeping newest first up to ``max_days``."""
    entries = [e for e in (existing_changelog or []) if e.get("date") != diff_entry["date"]]
    entries.insert(0, diff_entry)
    entries.sort(key=lambda e: e.get("date", ""), reverse=True)
    return entries[:max_days]


def update_history(
    existing_history: list[dict[str, Any]] | None,
    current_summary: dict[str, Any],
    max_days: int = 365,
) -> list[dict[str, Any]]:
    """Upsert daily KPI snapshot by date, sorted ascending up to ``max_days``."""
    snapshot = {
        "date": current_summary["date"],
        "total_models": current_summary["total_models"],
        "paid_models": current_summary["paid_models"],
        "free_models": current_summary["free_models"],
        "provider_count": current_summary["provider_count"],
        "median_blended_per_1m": current_summary["median_blended_per_1m"],
        "median_input_per_1m": current_summary["median_input_per_1m"],
        "median_output_per_1m": current_summary["median_output_per_1m"],
        "tier_medians": current_summary["tier_medians"],
    }
    entries = [e for e in (existing_history or []) if e.get("date") != snapshot["date"]]
    entries.append(snapshot)
    entries.sort(key=lambda e: e.get("date", ""))
    return entries[-max_days:]
