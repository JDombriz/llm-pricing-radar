"""Unit tests for LLM Pricing Radar ETL pipeline."""

from __future__ import annotations

import csv
import json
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
                rows = list(csv.DictReader(fh))
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["id"], "openai/gpt-4o")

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


if __name__ == "__main__":
    unittest.main()
