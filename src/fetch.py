"""HTTP fetchers for OpenRouter and LiteLLM pricing sources (stdlib only)."""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from typing import Any

OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models"
LITELLM_PRICES_URL = (
    "https://raw.githubusercontent.com/BerriAI/litellm/main/"
    "model_prices_and_context_window.json"
)
FRANKFURTER_FX_URL = "https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR"
DEFAULT_USER_AGENT = "llm-pricing-radar/1.0"


def fetch_json(url: str, timeout: int = 30) -> Any:
    """Fetch and decode a JSON payload from ``url``."""
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": DEFAULT_USER_AGENT,
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
    return json.loads(raw)


def fetch_openrouter_models(timeout: int = 30) -> list[dict[str, Any]]:
    """Return the list of model objects from OpenRouter's public models API."""
    payload = fetch_json(OPENROUTER_MODELS_URL, timeout=timeout)
    data = payload.get("data")
    if not isinstance(data, list):
        raise ValueError("Unexpected OpenRouter response: missing 'data' list")
    return data


def fetch_litellm_prices(timeout: int = 30) -> dict[str, dict[str, Any]]:
    """Return the LiteLLM model cost & context window dictionary."""
    payload = fetch_json(LITELLM_PRICES_URL, timeout=timeout)
    if not isinstance(payload, dict):
        raise ValueError("Unexpected LiteLLM response: expected JSON object")
    return payload


def fetch_usd_to_eur_rate(timeout: int = 15) -> dict[str, Any]:
    """Fetch daily ECB USD -> EUR reference rate from Frankfurter, with safe fallback."""
    try:
        payload = fetch_json(FRANKFURTER_FX_URL, timeout=timeout)
        rates = payload.get("rates") if isinstance(payload, dict) else None
        eur_rate = rates.get("EUR") if isinstance(rates, dict) else None
        if eur_rate is not None and float(eur_rate) > 0:
            return {
                "usd_to_eur": round(float(eur_rate), 6),
                "date": payload.get("date"),
                "source": "ECB (Frankfurter)",
            }
    except (urllib.error.URLError, TimeoutError, ValueError, json.JSONDecodeError) as exc:
        print(f"Warning: FX rate fetch failed ({exc}); using fallback 0.92.", file=sys.stderr)
    return {
        "usd_to_eur": 0.92,
        "date": None,
        "source": "fallback",
    }
