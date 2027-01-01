"""Unit tests for LLM Pricing Radar ETL pipeline."""

from __future__ import annotations

import csv
import json
import struct
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from src.build_site import build_site_artifacts
from src.diff_engine import compute_diff, update_changelog, update_history
from src.fetch import fetch_usd_to_eur_rate
from src.normalize import normalize_models


class TestNormalizeModels(unittest.TestCase):
    def test_normalization_folds_batch_filters_routers_and_enriches_litellm(self) -> None:
        raw_or = [
            {
                "id": "openrouter/auto",
                "name": "Auto Router",
                "context_length": 128000,
                "pricing": {"prompt": "-1", "completion": "-1"},
            },
            {
                "id": "openai/gpt-4o:nitro",
                "name": "GPT-4o Nitro",
                "context_length": 128000,
                "pricing": {"prompt": "0.0000025", "completion": "0.00001"},
            },
            {
                "id": "openai/gpt-4o",
                "name": "OpenAI: GPT-4o",
                "context_length": 128000,
                "pricing": {"prompt": "0.0000025", "completion": "0.00001"},
                "architecture": {"input_modalities": ["text", "image"]},
                "supported_parameters": ["tools", "structured_outputs"],
            },
            {
                "id": "openai/gpt-4o:batch",
                "name": "OpenAI: GPT-4o (Batch)",
                "context_length": 128000,
                "pricing": {"prompt": "0.00000125", "completion": "0.000005"},
            },
            {
                "id": "deepseek/deepseek-chat",
                "name": "DeepSeek Chat",
                "context_length": 65536,
                "pricing": {"prompt": "0.00000014", "completion": "0.00000028"},
                "supported_parameters": ["tools"],
            },
            {
                "id": "meta-llama/llama-3.3-70b-instruct:free",
                "name": "Llama 3.3 70B (free)",
                "context_length": 131072,
                "pricing": {"prompt": "0", "completion": "0"},
            },
            {
                "id": "google/gemini-3-pro-image",
                "name": "Nano Banana Pro",
                "context_length": 131072,
                "pricing": {"prompt": "0.000002", "completion": "0.000012"},
                "architecture": {"input_modalities": ["text", "image"], "output_modalities": ["text", "image"], "modality": "text+image->text+image"},
            },
            {
                "id": "google/lyria-3-pro-preview",
                "name": "Lyria 3 Pro",
                "context_length": 131072,
                "pricing": {"prompt": "0.000001", "completion": "0.000005"},
                "architecture": {"input_modalities": ["text"], "output_modalities": ["text", "audio"], "modality": "text->text+audio"},
            },
            {
                "id": "openai/gpt-5.3-codex",
                "name": "GPT-5.3-Codex",
                "context_length": 400000,
                "pricing": {"prompt": "0.000002", "completion": "0.000008"},
                "supported_parameters": ["tools", "reasoning"],
            },
            {
                "id": "broken/bad-price",
                "name": "Broken Price",
                "context_length": 8192,
                "pricing": {"prompt": "N/A", "completion": None},
            },
        ]

        raw_ll = {
            "gpt-4o": {
                "cache_read_input_token_cost": 0.00000125,
                "deprecation_date": "2027-01-01",
                "max_output_tokens": 16384,
            }
        }

        fixed_now = datetime(2026, 12, 15, 6, 0, tzinfo=timezone.utc)
        mock_fx = {"usd_to_eur": 0.92989, "date": "2026-12-14", "source": "ECB (Frankfurter)"}
        result = normalize_models(raw_or, raw_ll, now=fixed_now, fx_rates=mock_fx)
        models = {m["id"]: m for m in result["models"]}

        # Auto router, :nitro, and :batch should not appear as standalone rows
        self.assertEqual(set(models.keys()), {
            "openai/gpt-4o",
            "deepseek/deepseek-chat",
            "meta-llama/llama-3.3-70b-instruct:free",
            "google/gemini-3-pro-image",
            "google/lyria-3-pro-preview",
            "openai/gpt-5.3-codex",
        })

        gpt4o = models["openai/gpt-4o"]
        self.assertEqual(gpt4o["provider"], "OpenAI")
        self.assertAlmostEqual(gpt4o["input_per_1m"], 2.5)
        self.assertAlmostEqual(gpt4o["output_per_1m"], 10.0)
        self.assertAlmostEqual(gpt4o["blended_per_1m"], 4.375)  # 0.75*2.5 + 0.25*10.0
        self.assertEqual(gpt4o["tier"], "flagship")
        self.assertTrue(gpt4o["supports_batch"])
        self.assertAlmostEqual(gpt4o["batch_input_per_1m"], 1.25)
        self.assertAlmostEqual(gpt4o["batch_output_per_1m"], 5.0)
        self.assertTrue(gpt4o["litellm_matched"])
        self.assertAlmostEqual(gpt4o["cache_read_per_1m"], 1.25)
        self.assertEqual(gpt4o["deprecation_date"], "2027-01-01")
        self.assertEqual(gpt4o["source_url"], "https://openrouter.ai/openai/gpt-4o")
        self.assertEqual(gpt4o["pricing_sources"]["base"], "OpenRouter")
        self.assertEqual(gpt4o["pricing_sources"]["cache_read"], "LiteLLM")
        self.assertEqual(gpt4o["pricing_sources"]["batch"], "OpenRouter :batch")
        self.assertFalse(gpt4o["supports_batch_and_cache"])
        self.assertTrue(gpt4o["supports_vision"])
        self.assertTrue(gpt4o["supports_tools"])

        self.assertEqual(models["deepseek/deepseek-chat"]["tier"], "budget")
        self.assertEqual(models["meta-llama/llama-3.3-70b-instruct:free"]["tier"], "free")
        self.assertEqual(gpt4o["task_category"], "text")
        self.assertEqual(models["openai/gpt-5.3-codex"]["task_category"], "code")
        self.assertEqual(models["google/gemini-3-pro-image"]["task_category"], "image")
        self.assertEqual(models["google/lyria-3-pro-preview"]["task_category"], "audio_video")
        self.assertEqual(result["summary"]["total_models"], 6)
        self.assertEqual(result["summary"]["date"], "2026-12-15")
        self.assertEqual(result["summary"]["fx"]["usd_to_eur"], 0.92989)

    def test_negative_cache_and_batch_prices_are_ignored_and_anthropic_combines(self) -> None:
        raw_or = [
            {
                "id": "anthropic/claude-sonnet-4",
                "name": "Anthropic: Claude Sonnet 4",
                "context_length": 200000,
                "pricing": {
                    "prompt": "0.000003",
                    "completion": "0.000015",
                    "input_cache_read": "0.0000003",
                    "input_cache_write": "0.00000375",
                },
            },
            {
                "id": "anthropic/claude-sonnet-4:batch",
                "name": "Anthropic: Claude Sonnet 4 (Batch)",
                "context_length": 200000,
                "pricing": {"prompt": "0.0000015", "completion": "0.0000075"},
            },
            {
                "id": "vendor/neg-cache-batch",
                "name": "Vendor: Neg Cache Batch",
                "context_length": 32768,
                "pricing": {
                    "prompt": "0.000001",
                    "completion": "0.000002",
                    "input_cache_read": "-1",
                    "input_cache_write": "-0.0001",
                },
            },
        ]
        raw_ll = {
            "vendor/neg-cache-batch": {
                "input_cost_per_token_batches": -0.000001,
                "output_cost_per_token_batches": 0.000001,
            }
        }
        result = normalize_models(raw_or, raw_ll)
        models = {m["id"]: m for m in result["models"]}

        claude = models["anthropic/claude-sonnet-4"]
        self.assertTrue(claude["supports_prompt_caching"])
        self.assertTrue(claude["supports_batch"])
        self.assertTrue(claude["supports_batch_and_cache"])
        self.assertAlmostEqual(claude["cache_write_per_1m"], 3.75)
        self.assertEqual(claude["pricing_sources"]["cache_write"], "OpenRouter")

        neg = models["vendor/neg-cache-batch"]
        self.assertIsNone(neg["cache_read_per_1m"])
        self.assertIsNone(neg["cache_write_per_1m"])
        self.assertIsNone(neg["batch_input_per_1m"])
        self.assertIsNone(neg["batch_output_per_1m"])
        self.assertFalse(neg["supports_prompt_caching"])
        self.assertFalse(neg["supports_batch"])


class TestDiffEngine(unittest.TestCase):
    def test_baseline_and_subsequent_diff_with_dedup(self) -> None:
        day1 = {
            "summary": {
                "date": "2026-12-14",
                "updated_at": "2026-12-14T06:00:00Z",
                "total_models": 2,
                "paid_models": 2,
                "free_models": 0,
                "provider_count": 2,
                "median_blended_per_1m": 1.5,
                "median_input_per_1m": 1.0,
                "median_output_per_1m": 3.0,
                "tier_medians": {"free": 0.0, "budget": 0.2, "mid": 2.0, "flagship": 0.0},
            },
            "models": [
                {"id": "a/one", "name": "One", "provider": "A", "input_per_1m": 1.0, "output_per_1m": 2.0, "blended_per_1m": 1.25},
                {"id": "b/two", "name": "Two", "provider": "B", "input_per_1m": 2.0, "output_per_1m": 4.0, "blended_per_1m": 2.5},
            ],
        }

        baseline_diff = compute_diff(None, day1)
        self.assertTrue(baseline_diff["is_baseline"])

        day2 = {
            "summary": {
                **day1["summary"],
                "date": "2026-12-15",
                "updated_at": "2026-12-15T06:00:00Z",
            },
            "models": [
                {"id": "a/one", "name": "One", "provider": "A", "input_per_1m": 0.5, "output_per_1m": 1.0, "blended_per_1m": 0.625},
                {"id": "c/three", "name": "Three", "provider": "C", "input_per_1m": 4.0, "output_per_1m": 8.0, "blended_per_1m": 5.0},
            ],
        }

        diff2 = compute_diff(day1, day2)
        self.assertFalse(diff2["is_baseline"])
        self.assertEqual([m["id"] for m in diff2["added"]], ["c/three"])
        self.assertEqual([m["id"] for m in diff2["removed"]], ["b/two"])
        self.assertEqual(len(diff2["price_changes"]), 1)
        self.assertEqual(diff2["price_changes"][0]["direction"], "drop")
        self.assertEqual(diff2["stats"]["price_drops_count"], 1)

        # Price increase + noise threshold filtering
        day3 = {
            "summary": {**day2["summary"], "date": "2026-12-16", "updated_at": "2026-12-16T06:00:00Z"},
            "models": [
                {"id": "a/one", "name": "One", "provider": "A", "input_per_1m": 0.50005, "output_per_1m": 1.0, "blended_per_1m": 0.625038},
                {"id": "c/three", "name": "Three", "provider": "C", "input_per_1m": 5.0, "output_per_1m": 10.0, "blended_per_1m": 6.25},
            ],
        }
        diff3 = compute_diff(day2, day3)
        self.assertEqual(len(diff3["price_changes"]), 1)
        self.assertEqual(diff3["price_changes"][0]["id"], "c/three")
        self.assertEqual(diff3["price_changes"][0]["direction"], "increase")
        self.assertEqual(diff3["stats"]["price_increases_count"], 1)

        changelog = update_changelog([baseline_diff], diff2)
        changelog = update_changelog(changelog, diff2)  # duplicate date should replace
        self.assertEqual(len(changelog), 2)
        self.assertEqual(changelog[0]["date"], "2026-12-15")

        history = update_history([], day1["summary"])
        history = update_history(history, day2["summary"])
        history = update_history(history, day2["summary"])  # duplicate date should replace
        self.assertEqual(len(history), 2)
        self.assertEqual([h["date"] for h in history], ["2026-12-14", "2026-12-15"])

    def test_same_day_changelog_preserves_and_merges_events_and_truncates(self) -> None:
        day_first_run = {
            "date": "2026-12-15",
            "updated_at": "2026-12-15T06:00:00Z",
            "is_baseline": False,
            "added": [{"id": "c/three", "name": "Three", "provider": "C", "blended_per_1m": 5.0}],
            "removed": [{"id": "b/two", "name": "Two", "provider": "B", "blended_per_1m": 2.5}],
            "price_changes": [
                {
                    "id": "a/one",
                    "name": "One",
                    "provider": "A",
                    "old_input_per_1m": 1.0,
                    "new_input_per_1m": 0.5,
                    "old_output_per_1m": 1.0,
                    "new_output_per_1m": 0.5,
                    "old_blended_per_1m": 1.0,
                    "new_blended_per_1m": 0.5,
                    "blended_pct_change": -50.0,
                    "direction": "drop",
                }
            ],
            "stats": {
                "added_count": 1,
                "removed_count": 1,
                "price_drops_count": 1,
                "price_increases_count": 0,
            },
        }
        empty_rerun = {
            "date": "2026-12-15",
            "updated_at": "2026-12-15T10:00:00Z",
            "is_baseline": False,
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

        # Empty same-day rerun must preserve morning events
        cl = update_changelog([day_first_run], empty_rerun)
        self.assertEqual(len(cl), 1)
        self.assertEqual(len(cl[0]["added"]), 1)
        self.assertEqual(len(cl[0]["removed"]), 1)
        self.assertEqual(len(cl[0]["price_changes"]), 1)
        self.assertEqual(cl[0]["updated_at"], "2026-12-15T10:00:00Z")

        # Second change on same model merges preserving original old_* and updating new_*
        second_drop = {
            "date": "2026-12-15",
            "updated_at": "2026-12-15T12:00:00Z",
            "is_baseline": False,
            "added": [],
            "removed": [],
            "price_changes": [
                {
                    "id": "a/one",
                    "name": "One",
                    "provider": "A",
                    "old_input_per_1m": 0.5,
                    "new_input_per_1m": 0.25,
                    "old_output_per_1m": 0.5,
                    "new_output_per_1m": 0.25,
                    "old_blended_per_1m": 0.5,
                    "new_blended_per_1m": 0.25,
                    "blended_pct_change": -50.0,
                    "direction": "drop",
                }
            ],
            "stats": {
                "added_count": 0,
                "removed_count": 0,
                "price_drops_count": 1,
                "price_increases_count": 0,
            },
        }
        cl = update_changelog(cl, second_drop)
        self.assertEqual(len(cl[0]["price_changes"]), 1)
        pc = cl[0]["price_changes"][0]
        self.assertAlmostEqual(pc["old_blended_per_1m"], 1.0)
        self.assertAlmostEqual(pc["new_blended_per_1m"], 0.25)
        self.assertAlmostEqual(pc["blended_pct_change"], -75.0)
        self.assertEqual(pc["direction"], "drop")

        # Idempotent when applying exact same diff twice
        cl_idem = update_changelog(cl, second_drop)
        self.assertEqual(cl_idem[0]["price_changes"], cl[0]["price_changes"])

        # Same-day baseline preserved when rerun has 0 events
        baseline_day = {
            "date": "2026-12-14",
            "updated_at": "2026-12-14T06:00:00Z",
            "is_baseline": True,
            "added": [],
            "removed": [],
            "price_changes": [],
            "stats": {"added_count": 0, "removed_count": 0, "price_drops_count": 0, "price_increases_count": 0},
        }
        cl_base = update_changelog(
            [baseline_day],
            {**baseline_day, "is_baseline": False, "updated_at": "2026-12-14T11:00:00Z"},
        )
        self.assertTrue(cl_base[0]["is_baseline"])
        self.assertEqual(cl_base[0]["updated_at"], "2026-12-14T11:00:00Z")

        # max_days truncation for changelog and history
        cl_trunc = update_changelog(
            [{"date": "2026-12-13"}, {"date": "2026-12-14"}],
            {"date": "2026-12-15", "added": [], "removed": [], "price_changes": []},
            max_days=2,
        )
        self.assertEqual([e["date"] for e in cl_trunc], ["2026-12-15", "2026-12-14"])

        base_sum = {
            "total_models": 1, "paid_models": 1, "free_models": 0, "provider_count": 1,
            "median_blended_per_1m": 1.0, "median_input_per_1m": 1.0, "median_output_per_1m": 1.0,
            "tier_medians": {},
        }
        hist_trunc = update_history(
            [{**base_sum, "date": "2026-12-13"}, {**base_sum, "date": "2026-12-14"}],
            {**base_sum, "date": "2026-12-15"},
            max_days=2,
        )
        self.assertEqual([h["date"] for h in hist_trunc], ["2026-12-14", "2026-12-15"])


class TestBuildSite(unittest.TestCase):
    def test_build_site_artifacts_exports_all_files(self) -> None:
        latest = {
            "summary": {"date": "2026-12-15", "updated_at": "2026-12-15T06:00:00Z", "total_models": 1},
            "models": [
                {
                    "id": "openai/gpt-4o",
                    "name": "GPT-4o",
                    "provider": "OpenAI",
                    "tier": "flagship",
                    "context_length": 128000,
                    "max_output_tokens": 16384,
                    "input_per_1m": 2.5,
                    "output_per_1m": 10.0,
                    "blended_per_1m": 4.375,
                    "cache_read_per_1m": 1.25,
                    "cache_write_per_1m": None,
                    "batch_input_per_1m": 1.25,
                    "batch_output_per_1m": 5.0,
                    "supports_vision": True,
                    "supports_tools": True,
                    "supports_reasoning": False,
                    "supports_structured_outputs": True,
                    "supports_prompt_caching": True,
                    "supports_batch": True,
                    "supports_batch_and_cache": False,
                    "litellm_matched": True,
                    "deprecation_date": None,
                }
            ],
        }
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data_dir = root / "data"
            docs_dir = root / "docs"
            build_site_artifacts(latest, [{"date": "2026-12-15"}], [{"date": "2026-12-15"}], data_dir, docs_dir)

            self.assertTrue((data_dir / "latest.json").exists())
            self.assertTrue((docs_dir / "data" / "latest.json").exists())
            self.assertTrue((docs_dir / "data" / "changelog.json").exists())
            self.assertTrue((docs_dir / "data" / "history.json").exists())

            with (docs_dir / "data" / "prices.csv").open(encoding="utf-8") as fh:
                reader = csv.DictReader(fh)
                fieldnames = reader.fieldnames or []
                rows = list(reader)
            self.assertIn("supports_batch_and_cache", fieldnames)
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["id"], "openai/gpt-4o")
            self.assertEqual(rows[0]["supports_batch_and_cache"], "False")

            bootstrap_text = (docs_dir / "data" / "bootstrap.js").read_text(encoding="utf-8")
            self.assertTrue(bootstrap_text.startswith("window.__LLM_PRICING_BOOTSTRAP__ = "))
            payload = json.loads(bootstrap_text[len("window.__LLM_PRICING_BOOTSTRAP__ = "):-2])
            self.assertEqual(payload["latest"]["models"][0]["id"], "openai/gpt-4o")


class TestFetchFx(unittest.TestCase):
    def test_fetch_usd_to_eur_success_and_fallback(self) -> None:
        with patch("src.fetch.fetch_json", return_value={"date": "2026-12-15", "rates": {"EUR": 0.9312346}}):
            res = fetch_usd_to_eur_rate()
        self.assertEqual(res["usd_to_eur"], 0.931235)
        self.assertEqual(res["date"], "2026-12-15")
        self.assertEqual(res["source"], "ECB (Frankfurter)")

        with patch("src.fetch.fetch_json", side_effect=TimeoutError("timed out")):
            fallback = fetch_usd_to_eur_rate()
        self.assertEqual(fallback["usd_to_eur"], 0.92)
        self.assertEqual(fallback["source"], "fallback")


class TestSuiteAssetsInvariants(unittest.TestCase):
    @staticmethod
    def _png_size(path: Path) -> tuple[int, int]:
        header = path.read_bytes()[:24]
        assert header[:8] == b"\x89PNG\r\n\x1a\n" and header[12:16] == b"IHDR"
        return struct.unpack(">II", header[16:24])

    def test_v3_brand_assets_and_markup(self) -> None:
        docs = Path(__file__).resolve().parent.parent / "docs"
        self.assertTrue((docs / "assets" / "logo.svg").exists())
        self.assertEqual(self._png_size(docs / "assets" / "icon-192.png"), (192, 192))
        self.assertEqual(self._png_size(docs / "assets" / "icon-512.png"), (512, 512))
        self.assertEqual(self._png_size(docs / "assets" / "og-card.png"), (1200, 630))
        manifest = json.loads((docs / "manifest.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual(manifest["display"], "standalone")
        html = (docs / "index.html").read_text(encoding="utf-8")
        app_js = (docs / "app.js").read_text(encoding="utf-8")
        for token in (
            'href="manifest.webmanifest"',
            'href="assets/logo.svg"',
            ">Hub</a>",
            'id="btn-toggle-filters"',
            'id="filters-secondary"',
            'id="btn-watchlist-filter"',
            'id="modal-watchlist-export"',
            'id="drawer-prev"',
            'id="drawer-next"',
            'id="drawer-note"',
            'id="drawer-star-btn"',
            'id="price-range-min"',
            'id="price-range-max"',
            'id="active-filter-chips"',
            'id="btn-columns-toggle"',
            'id="columns-popover"',
            ">☀</button>",
        ):
            self.assertIn(token, html, f"Missing token: {token}")
        self.assertIn("cell-filter-btn", app_js)
        self.assertIn("hm-lvl-", app_js)
        self.assertNotIn("☀️", html)
        self.assertNotIn("🌙", html)
        self.assertIn('width="144" height="144"', html)
        self.assertIn('? "☀" : "☾"', app_js)
        self.assertNotIn("☀️", app_js)
        self.assertNotIn("🌙", app_js)

    def test_filters_tilde_routers_meta_routers_and_per_request_paid_models(self) -> None:
        raw_or = [
            {"id": "~openai/gpt-sol-latest", "name": "OpenAI Latest", "pricing": {"prompt": "0.000002", "completion": "0.00001"}, "architecture": {"tokenizer": "Router"}},
            {"id": "openrouter/free", "name": "Free Router", "pricing": {"prompt": "0", "completion": "0"}, "architecture": {"tokenizer": "Router"}},
            {"id": "custom/any-router", "name": "Custom Router", "pricing": {"prompt": "0.000001", "completion": "0.000001"}, "architecture": {"tokenizer": "Router"}},
            {"id": "google/lyria-4", "name": "Google: Lyria 4", "pricing": {"prompt": "0", "completion": "0", "request": "0.1"}, "architecture": {"output_modalities": ["text", "audio"]}},
            {"id": "google/gemma-4:free", "name": "Gemma 4 Free", "pricing": {"prompt": "0", "completion": "0"}},
            {"id": "bytedance/seed-1", "name": "ByteDance Seed 1", "pricing": {"prompt": "0.000001", "completion": "0.000002"}},
        ]
        res = normalize_models(raw_or, {})
        ids = [m["id"] for m in res["models"]]
        self.assertEqual(ids, ["google/gemma-4:free", "bytedance/seed-1"])
        provs = {m["provider"] for m in res["models"]}
        self.assertNotIn("~Openai", provs)
        self.assertIn("ByteDance", provs)
        self.assertEqual(res["summary"]["free_models"], 1)


if __name__ == "__main__":
    unittest.main()
