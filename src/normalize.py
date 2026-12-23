"""Normalize OpenRouter + LiteLLM pricing records into a unified schema."""

from __future__ import annotations

from datetime import datetime, timezone
from statistics import median
from typing import Any

PROVIDER_NAMES: dict[str, str] = {
    "openai": "OpenAI",
    "anthropic": "Anthropic",
    "google": "Google",
    "deepseek": "DeepSeek",
    "meta-llama": "Meta",
    "mistralai": "Mistral",
    "x-ai": "xAI",
    "qwen": "Qwen",
    "cohere": "Cohere",
    "amazon": "Amazon",
    "microsoft": "Microsoft",
    "nvidia": "NVIDIA",
    "perplexity": "Perplexity",
    "minimax": "MiniMax",
    "z-ai": "Z.ai",
    "moonshotai": "Moonshot",
    "openrouter": "OpenRouter",
    "bytedance": "ByteDance",
    "bytedance-seed": "ByteDance Seed",
    "ibm-granite": "IBM Granite",
    "inclusionai": "InclusionAI",
    "nousresearch": "Nous Research",
    "particle-ai": "Particle AI",
    "prism-ml": "Prism ML",
    "rekaai": "Reka AI",
    "ricursiveai": "Ricursive AI",
    "stepfun": "StepFun",
    "thedrummer": "TheDrummer",
    "thinkingmachines": "Thinking Machines",
    "tngtech": "TNG Tech",
    "nex-agi": "Nex AGI",
    "kt": "KT",
    "scaledown": "ScaleDown",
    "sao10k": "Sao10K",
}

LITELLM_PROVIDER_PREFIXES: dict[str, tuple[str, ...]] = {
    "openai": ("", "openai/"),
    "anthropic": ("", "anthropic/"),
    "google": ("gemini/", "vertex_ai/", "google/"),
    "deepseek": ("deepseek/", ""),
    "meta-llama": ("together_ai/meta-llama/", "bedrock/meta.", "groq/", ""),
    "mistralai": ("mistral/", "together_ai/mistralai/", ""),
    "x-ai": ("xai/", ""),
    "qwen": ("together_ai/Qwen/", "dashscope/", "qwen/", ""),
    "cohere": ("cohere/", "cohere_chat/", ""),
    "amazon": ("bedrock/", "bedrock/amazon.", ""),
}

ROUTING_MODIFIERS = (":nitro", ":floor", ":online", ":exacto")
EXCLUDED_ROUTER_IDS = {"openrouter/auto", "openrouter/free"}
CODE_MODEL_KEYWORDS = ("coder", "codex", "codestral", "devstral", "-code", "starcoder")


def _to_float(value: Any) -> float | None:
    """Safely parse numeric strings/numbers into a float."""
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _per_token_to_per_1m(value: Any) -> float | None:
    """Convert per-token USD price to per-1M tokens USD."""
    parsed = _to_float(value)
    if parsed is None:
        return None
    return round(parsed * 1_000_000, 6)


def _non_negative_per_1m(value: Any) -> float | None:
    """Convert per-token USD price to per-1M tokens USD, discarding negative sentinels."""
    per_1m = _per_token_to_per_1m(value)
    if per_1m is None or per_1m < 0:
        return None
    return per_1m


def format_provider_name(slug: str) -> str:
    """Map an OpenRouter provider slug to a clean display name."""
    key = slug.strip().lower()
    if key in PROVIDER_NAMES:
        return PROVIDER_NAMES[key]
    return key.replace("-", " ").title()


def classify_tier(blended_per_1m: float) -> str:
    """Classify a model into free, budget, mid, or flagship tier."""
    if blended_per_1m == 0:
        return "free"
    if blended_per_1m <= 0.50:
        return "budget"
    if blended_per_1m <= 3.00:
        return "mid"
    return "flagship"


def classify_task_category(
    model_id: str,
    name: str,
    output_modalities: list[str],
) -> str:
    """Classify a model's primary task category inspired by Hugging Face tasks."""
    out_set = {m.lower() for m in output_modalities}
    if "image" in out_set:
        return "image"
    if "audio" in out_set or "video" in out_set:
        return "audio_video"
    haystack = f"{model_id} {name}".lower()
    if any(kw in haystack for kw in CODE_MODEL_KEYWORDS):
        return "code"
    return "text"


def _match_litellm_entry(
    model_id: str,
    litellm_prices: dict[str, dict[str, Any]],
) -> dict[str, Any] | None:
    """Find the best matching LiteLLM cost map entry for an OpenRouter model ID."""
    if not litellm_prices:
        return None

    base_id = model_id.split(":", 1)[0]
    provider_slug, _, model_slug = base_id.partition("/")
    candidates: list[str] = [base_id, model_id, model_slug]

    for prefix in LITELLM_PROVIDER_PREFIXES.get(provider_slug, (f"{provider_slug}/",)):
        candidates.append(f"{prefix}{model_slug}")

    for candidate in candidates:
        if candidate and candidate in litellm_prices and isinstance(litellm_prices[candidate], dict):
            return litellm_prices[candidate]

    return None


def _build_summary(
    models: list[dict[str, Any]],
    now: datetime,
    fx_rates: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Compute market KPIs and tier medians from normalized models."""
    paid = [m for m in models if m["blended_per_1m"] > 0]
    free = [m for m in models if m["blended_per_1m"] == 0]
    providers = {m["provider"] for m in models}

    blended_vals = [m["blended_per_1m"] for m in paid]
    input_vals = [m["input_per_1m"] for m in paid]
    output_vals = [m["output_per_1m"] for m in paid]

    tier_counts: dict[str, int] = {"free": 0, "budget": 0, "mid": 0, "flagship": 0}
    tier_blended: dict[str, list[float]] = {"free": [], "budget": [], "mid": [], "flagship": []}
    category_counts: dict[str, int] = {"text": 0, "code": 0, "image": 0, "audio_video": 0}
    for m in models:
        tier = m["tier"]
        tier_counts[tier] = tier_counts.get(tier, 0) + 1
        tier_blended.setdefault(tier, []).append(m["blended_per_1m"])
        cat = m.get("task_category", "text")
        category_counts[cat] = category_counts.get(cat, 0) + 1

    tier_medians = {
        tier: round(median(vals), 6) if vals else 0.0
        for tier, vals in tier_blended.items()
    }

    cheapest_paid = (
        min(paid, key=lambda m: (m["blended_per_1m"], m["name"]))
        if paid
        else None
    )
    with_context = [m for m in models if (m.get("context_length") or 0) > 0]
    largest_ctx = (
        max(with_context, key=lambda m: (m["context_length"], -m["blended_per_1m"]))
        if with_context
        else None
    )

    return {
        "updated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "date": now.strftime("%Y-%m-%d"),
        "total_models": len(models),
        "paid_models": len(paid),
        "free_models": len(free),
        "provider_count": len(providers),
        "litellm_matched_count": sum(1 for m in models if m["litellm_matched"]),
        "caching_models_count": sum(1 for m in models if m["supports_prompt_caching"]),
        "batch_models_count": sum(1 for m in models if m["supports_batch"]),
        "median_blended_per_1m": round(median(blended_vals), 6) if blended_vals else 0.0,
        "median_input_per_1m": round(median(input_vals), 6) if input_vals else 0.0,
        "median_output_per_1m": round(median(output_vals), 6) if output_vals else 0.0,
        "tier_counts": tier_counts,
        "tier_medians": tier_medians,
        "category_counts": category_counts,
        "cheapest_paid_model": (
            {
                "id": cheapest_paid["id"],
                "name": cheapest_paid["name"],
                "provider": cheapest_paid["provider"],
                "blended_per_1m": cheapest_paid["blended_per_1m"],
            }
            if cheapest_paid
            else None
        ),
        "largest_context_model": (
            {
                "id": largest_ctx["id"],
                "name": largest_ctx["name"],
                "provider": largest_ctx["provider"],
                "context_length": largest_ctx["context_length"],
            }
            if largest_ctx
            else None
        ),
        "fx": fx_rates or {
            "usd_to_eur": 0.92,
            "date": None,
            "source": "fallback",
        },
    }


def normalize_models(
    openrouter_models: list[dict[str, Any]],
    litellm_prices: dict[str, dict[str, Any]] | None = None,
    now: datetime | None = None,
    fx_rates: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Normalize raw OpenRouter and LiteLLM records into ``latest.json`` structure."""
    now_dt = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    litellm_map = litellm_prices or {}

    # First pass: collect :batch variants so they fold into their base model.
    batch_variants: dict[str, tuple[float, float]] = {}
    for raw in openrouter_models:
        model_id = str(raw.get("id") or "").strip()
        if not model_id.endswith(":batch"):
            continue
        pricing = raw.get("pricing") or {}
        in_1m = _per_token_to_per_1m(pricing.get("prompt"))
        out_1m = _per_token_to_per_1m(pricing.get("completion"))
        if in_1m is not None and out_1m is not None and in_1m >= 0 and out_1m >= 0:
            base_id = model_id[: -len(":batch")]
            batch_variants[base_id] = (in_1m, out_1m)

    normalized: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    for raw in openrouter_models:
        model_id = str(raw.get("id") or "").strip()
        if not model_id or model_id in seen_ids:
            continue
        if model_id.endswith(":batch") or any(model_id.endswith(mod) for mod in ROUTING_MODIFIERS):
            continue
        arch_raw = raw.get("architecture") or {}
        tokenizer_raw = str(arch_raw.get("tokenizer") or "").strip().lower()
        if model_id.startswith("~") or model_id in EXCLUDED_ROUTER_IDS or tokenizer_raw == "router":
            continue

        pricing = raw.get("pricing") or {}
        input_per_1m = _per_token_to_per_1m(pricing.get("prompt"))
        output_per_1m = _per_token_to_per_1m(pricing.get("completion"))
        if input_per_1m is None or output_per_1m is None:
            continue
        if input_per_1m < 0 or output_per_1m < 0:
            continue
        if input_per_1m == 0 and output_per_1m == 0:
            non_token_paid = any(
                (_to_float(pricing.get(k)) or 0.0) > 0
                for k in ("request", "image", "audio", "web_search")
            )
            if non_token_paid:
                continue

        seen_ids.add(model_id)
        provider_slug = model_id.split("/", 1)[0] if "/" in model_id else "other"
        provider = format_provider_name(provider_slug)
        name = str(raw.get("name") or model_id).strip()

        blended_per_1m = round(0.75 * input_per_1m + 0.25 * output_per_1m, 6)
        tier = classify_tier(blended_per_1m)

        # Prompt caching from OpenRouter first, then LiteLLM fallback
        cache_read_per_1m = _non_negative_per_1m(pricing.get("input_cache_read"))
        cache_write_per_1m = _non_negative_per_1m(pricing.get("input_cache_write"))
        cache_read_source = "OpenRouter" if cache_read_per_1m is not None else None
        cache_write_source = "OpenRouter" if cache_write_per_1m is not None else None

        batch_in, batch_out = batch_variants.get(model_id, (None, None))
        batch_source = "OpenRouter :batch" if (batch_in is not None and batch_out is not None) else None

        ll_entry = _match_litellm_entry(model_id, litellm_map)
        litellm_matched = ll_entry is not None
        deprecation_date: str | None = None
        max_output_tokens = raw.get("top_provider", {}).get("max_completion_tokens") if isinstance(raw.get("top_provider"), dict) else None

        if ll_entry:
            if cache_read_per_1m is None:
                cache_read_per_1m = _non_negative_per_1m(ll_entry.get("cache_read_input_token_cost"))
                if cache_read_per_1m is not None:
                    cache_read_source = "LiteLLM"
            if cache_write_per_1m is None:
                cache_write_per_1m = _non_negative_per_1m(ll_entry.get("cache_creation_input_token_cost"))
                if cache_write_per_1m is not None:
                    cache_write_source = "LiteLLM"
            if batch_in is None:
                batch_in = _non_negative_per_1m(ll_entry.get("input_cost_per_token_batches"))
            if batch_out is None:
                batch_out = _non_negative_per_1m(ll_entry.get("output_cost_per_token_batches"))
            if batch_in is None or batch_out is None:
                batch_in = None
                batch_out = None
            elif batch_source is None:
                batch_source = "LiteLLM"
            if ll_entry.get("deprecation_date"):
                deprecation_date = str(ll_entry["deprecation_date"])
            if max_output_tokens is None and ll_entry.get("max_output_tokens"):
                max_output_tokens = ll_entry.get("max_output_tokens")

        arch = raw.get("architecture") or {}
        input_modalities = sorted({str(m).lower() for m in (arch.get("input_modalities") or ["text"])})
        output_modalities = sorted({str(m).lower() for m in (arch.get("output_modalities") or ["text"])})
        modality = str(arch.get("modality") or f"{'+'.join(input_modalities)}->{'+'.join(output_modalities)}")
        task_category = classify_task_category(model_id, name, output_modalities)
        supported_params = {str(p).lower() for p in (raw.get("supported_parameters") or [])}

        supports_vision = "image" in input_modalities
        supports_tools = "tools" in supported_params
        supports_reasoning = "reasoning" in supported_params or "include_reasoning" in supported_params
        supports_structured = "structured_outputs" in supported_params or "response_format" in supported_params
        supports_prompt_caching = cache_read_per_1m is not None
        supports_batch = batch_in is not None and batch_out is not None
        supports_batch_and_cache = (provider_slug == "anthropic") and supports_batch and supports_prompt_caching

        context_length = int(raw.get("context_length") or 0)

        normalized.append(
            {
                "id": model_id,
                "name": name,
                "provider": provider,
                "provider_slug": provider_slug,
                "context_length": context_length,
                "max_output_tokens": int(max_output_tokens) if max_output_tokens else None,
                "input_per_1m": input_per_1m,
                "output_per_1m": output_per_1m,
                "blended_per_1m": blended_per_1m,
                "cache_read_per_1m": cache_read_per_1m,
                "cache_write_per_1m": cache_write_per_1m,
                "batch_input_per_1m": batch_in,
                "batch_output_per_1m": batch_out,
                "tier": tier,
                "task_category": task_category,
                "modality": modality,
                "input_modalities": input_modalities,
                "output_modalities": output_modalities,
                "supports_vision": supports_vision,
                "supports_tools": supports_tools,
                "supports_reasoning": supports_reasoning,
                "supports_structured_outputs": supports_structured,
                "supports_prompt_caching": supports_prompt_caching,
                "supports_batch": supports_batch,
                "supports_batch_and_cache": supports_batch_and_cache,
                "litellm_matched": litellm_matched,
                "deprecation_date": deprecation_date,
                "source_url": f"https://openrouter.ai/{model_id}",
                "pricing_sources": {
                    "base": "OpenRouter",
                    "cache_read": cache_read_source,
                    "cache_write": cache_write_source,
                    "batch": batch_source,
                },
            }
        )

    normalized.sort(key=lambda m: (m["blended_per_1m"], m["provider"], m["name"]))
    summary = _build_summary(normalized, now_dt, fx_rates=fx_rates)
    return {
        "summary": summary,
        "models": normalized,
    }
