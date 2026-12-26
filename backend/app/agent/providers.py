"""Provider-agnostic LLM tool-calling abstraction (Gemini / OpenAI / Groq / OpenRouter / deterministic fallback)."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Optional

import httpx

from app.core.config import get_settings

# Published approximate per-1M-token USD pricing for transparent cost accounting
MODEL_PRICING_PER_1M: dict[str, tuple[float, float]] = {
    "gpt-4o-mini": (0.15, 0.60),
    "gemini-2.0-flash": (0.10, 0.40),
    "llama-3.3-70b-versatile": (0.59, 0.79),
    "google/gemini-2.0-flash-001": (0.10, 0.40),
    "deterministic-mcp-planner": (0.0, 0.0),
}


@dataclass
class ToolCall:
    id: str
    name: str
    arguments: dict[str, Any]


@dataclass
class LLMResponse:
    text: str = ""
    tool_calls: list[ToolCall] = field(default_factory=list)
    provider: str = "deterministic"
    model: str = "deterministic-mcp-planner"
    prompt_tokens: int = 0
    completion_tokens: int = 0
    estimated_cost_usd: float = 0.0


def estimate_cost_usd(model: str, prompt_tokens: int, completion_tokens: int) -> float:
    inp, out = MODEL_PRICING_PER_1M.get(model, (0.0, 0.0))
    return round((prompt_tokens * inp + completion_tokens * out) / 1_000_000, 6)


def resolve_active_provider() -> tuple[str, str, str, str]:
    """Returns (provider_name, model, api_key, base_url)."""
    s = get_settings()
    pref = (s.llm_provider or "auto").strip().lower()

    providers = {
        "gemini": ("gemini", s.gemini_model, s.gemini_api_key, "https://generativelanguage.googleapis.com/v1beta/openai"),
        "openai": ("openai", s.openai_model, s.openai_api_key, "https://api.openai.com/v1"),
        "groq": ("groq", s.groq_model, s.groq_api_key, "https://api.groq.com/openai/v1"),
        "openrouter": ("openrouter", s.openrouter_model, s.openrouter_api_key, "https://openrouter.ai/api/v1"),
    }

    if pref == "deterministic":
        return ("deterministic", "deterministic-mcp-planner", "", "")
    if pref in providers and providers[pref][2]:
        return providers[pref]
    if pref == "auto":
        for key in ("gemini", "openai", "groq", "openrouter"):
            if providers[key][2]:
                return providers[key]
    return ("deterministic", "deterministic-mcp-planner", "", "")


async def call_openai_compatible(
    *,
    provider: str,
    model: str,
    api_key: str,
    base_url: str,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]],
    timeout: float = 45.0,
) -> LLMResponse:
    """Calls any OpenAI-compatible Chat Completions endpoint (OpenAI, Gemini, Groq, OpenRouter)."""
    url = f"{base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    if provider == "openrouter":
        headers["HTTP-Referer"] = "https://twiggy-genie.local"
        headers["X-Title"] = "Twiggy Genie"

    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": 0.1,
    }
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = "auto"

    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.post(url, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()

    choice = data["choices"][0]["message"]
    raw_tcs = choice.get("tool_calls") or []
    tcs: list[ToolCall] = []
    for tc in raw_tcs:
        fn = tc.get("function") or {}
        raw_args = fn.get("arguments") or "{}"
        try:
            parsed_args = json.loads(raw_args) if isinstance(raw_args, str) else dict(raw_args)
        except json.JSONDecodeError:
            parsed_args = {}
        tcs.append(ToolCall(id=tc.get("id", f"tc_{len(tcs)}"), name=fn.get("name", ""), arguments=parsed_args))

    usage = data.get("usage") or {}
    pt = int(usage.get("prompt_tokens") or 0)
    ct = int(usage.get("completion_tokens") or 0)

    return LLMResponse(
        text=choice.get("content") or "",
        tool_calls=tcs,
        provider=provider,
        model=model,
        prompt_tokens=pt,
        completion_tokens=ct,
        estimated_cost_usd=estimate_cost_usd(model, pt, ct),
    )
