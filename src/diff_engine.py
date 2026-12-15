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


def _merge_same_day_diff(existing: dict[str, Any], incoming: dict[str, Any]) -> dict[str, Any]:
    """Merge a same-day diff rerun into ``existing`` without losing earlier events."""
    inc_added = incoming.get("added") or []
    inc_removed = incoming.get("removed") or []
    inc_changes = incoming.get("price_changes") or []
    has_incoming_events = bool(inc_added or inc_removed or inc_changes)

    if existing.get("is_baseline") and not has_incoming_events:
        return {
            **existing,
            "updated_at": incoming.get("updated_at", existing.get("updated_at")),
        }

    added_map: dict[str, dict[str, Any]] = {m["id"]: m for m in (existing.get("added") or []) if m.get("id")}
    removed_map: dict[str, dict[str, Any]] = {m["id"]: m for m in (existing.get("removed") or []) if m.get("id")}

    for item in inc_added:
        mid = item.get("id")
        if mid:
            added_map[mid] = item
            removed_map.pop(mid, None)

    for item in inc_removed:
        mid = item.get("id")
        if mid:
            removed_map[mid] = item
            added_map.pop(mid, None)

    changes_map: dict[str, dict[str, Any]] = {
        c["id"]: dict(c) for c in (existing.get("price_changes") or []) if c.get("id")
    }
    for change in inc_changes:
        mid = change.get("id")
        if not mid:
            continue
        if mid not in changes_map:
            changes_map[mid] = dict(change)
            continue

        prev = changes_map[mid]
        old_in = prev["old_input_per_1m"]
        old_out = prev["old_output_per_1m"]
        old_blend = prev["old_blended_per_1m"]
        new_in = change["new_input_per_1m"]
        new_out = change["new_output_per_1m"]
        new_blend = change["new_blended_per_1m"]

        if not (_changed_significantly(old_in, new_in) or _changed_significantly(old_out, new_out)):
            changes_map.pop(mid, None)
            continue

        pct = round(((new_blend - old_blend) / old_blend) * 100.0, 2) if old_blend > 0 else (100.0 if new_blend > 0 else 0.0)
        changes_map[mid] = {
            **prev,
            "name": change.get("name", prev.get("name")),
            "provider": change.get("provider", prev.get("provider")),
            "new_input_per_1m": new_in,
            "new_output_per_1m": new_out,
            "new_blended_per_1m": new_blend,
            "blended_pct_change": pct,
            "direction": "drop" if new_blend < old_blend else "increase",
        }

    added = [added_map[k] for k in sorted(added_map)]
    removed = [removed_map[k] for k in sorted(removed_map)]
    price_changes = [changes_map[k] for k in sorted(changes_map)]
    drops = sum(1 for c in price_changes if c.get("direction") == "drop")
    increases = sum(1 for c in price_changes if c.get("direction") == "increase")

    return {
        "date": incoming["date"],
        "updated_at": incoming.get("updated_at", existing.get("updated_at")),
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
    """Upsert ``diff_entry`` by date, merging same-day reruns up to ``max_days``."""
    same_day = next((e for e in (existing_changelog or []) if e.get("date") == diff_entry["date"]), None)
    merged_entry = _merge_same_day_diff(same_day, diff_entry) if same_day is not None else diff_entry
    entries = [e for e in (existing_changelog or []) if e.get("date") != diff_entry["date"]]
    entries.insert(0, merged_entry)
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
