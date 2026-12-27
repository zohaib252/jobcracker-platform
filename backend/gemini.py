"""Google Gemini REST client with multi-key fallback.

Keys come only from the server .env: GEMINI_API_KEY, GEMINI_API_KEY_2,
GEMINI_API_KEY_3, ... (up to _9). When a key fails (quota, invalid,
network, model), the next configured key is tried automatically. No key
is bundled with Pathway — the operator must add their own key from
Google AI Studio. Keys are sent in the x-goog-api-key header and are
never logged or returned to the browser.
"""
import os

import httpx

try:
    from .ai_errors import classify_ai_error, is_placeholder_gemini_api_key, missing_ai_key_error
except ImportError:  # direct module import (tests)
    from ai_errors import classify_ai_error, is_placeholder_gemini_api_key, missing_ai_key_error

API_BASE = "https://generativelanguage.googleapis.com/v1beta"
# If the configured model is unavailable for a key/region (404), one
# retry with this widely available model keeps AI working.
FALLBACK_TEXT_MODEL = "gemini-2.5-flash"


class AiUnavailable(Exception):
    """Carries the structured AiErrorInfo dict for the response body."""

    def __init__(self, info):
        super().__init__(info["code"])
        self.info = info


def configured_keys(env=None):
    env = os.environ if env is None else env
    keys = []
    for name in ["GEMINI_API_KEY"] + [f"GEMINI_API_KEY_{i}" for i in range(2, 10)]:
        value = str(env.get(name) or "").strip().strip("\"'")
        if value and not is_placeholder_gemini_api_key(value) and value not in keys:
            keys.append(value)
    return keys


def ai_configured(env=None):
    return bool(configured_keys(env))


def key_count(env=None):
    return len(configured_keys(env))



def _make_client(**kwargs):
    # Some environments put bracketed IPv6 entries in NO_PROXY, which
    # httpx cannot parse; drop those entries instead of failing.
    for name in ("NO_PROXY", "no_proxy"):
        value = os.environ.get(name)
        if value and "[" in value:
            os.environ[name] = ",".join(
                part for part in value.split(",") if "[" not in part)
    try:
        return httpx.AsyncClient(**kwargs)
    except Exception:
        return httpx.AsyncClient(trust_env=False, **kwargs)

async def _call_once(client, api_key, model, payload):
    response = await client.post(
        f"{API_BASE}/models/{model}:generateContent",
        json=payload,
        headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
        timeout=60.0,
    )
    if response.status_code >= 400:
        # Only status + a short sanitised snippet are used for
        # classification; neither is ever sent to the browser.
        raise _UpstreamError(response.status_code, response.text[:500])
    return response.json()


class _UpstreamError(Exception):
    def __init__(self, status, text):
        super().__init__(text)
        self.status = status


def _extract_text(data):
    parts = []
    for candidate in data.get("candidates") or []:
        for part in (candidate.get("content") or {}).get("parts") or []:
            if isinstance(part.get("text"), str):
                parts.append(part["text"])
    return "".join(parts)


def _extract_audio(data):
    for candidate in data.get("candidates") or []:
        for part in (candidate.get("content") or {}).get("parts") or []:
            inline = part.get("inlineData") or part.get("inline_data") or {}
            if inline.get("data"):
                return inline["data"]
    return None


async def generate(model, contents, system_instruction=None, response_schema=None,
                   response_modalities=None, speech_config=None, client=None):
    """Run generateContent with key rotation. `contents` is either a plain
    string or a list of part dicts (text / inlineData). Returns
    {"text": str, "audioBase64": str|None}. Raises AiUnavailable with the
    structured error info when every key fails (or none is configured).
    """
    keys = configured_keys()
    if not keys:
        raise AiUnavailable(missing_ai_key_error())

    if isinstance(contents, str):
        content_parts = [{"text": contents}]
    else:
        content_parts = contents
    payload = {"contents": [{"role": "user", "parts": content_parts}]}
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}
    generation_config = {}
    if response_schema is not None:
        generation_config["responseMimeType"] = "application/json"
        generation_config["responseSchema"] = response_schema
    if response_modalities:
        generation_config["responseModalities"] = response_modalities
    if speech_config:
        generation_config["speechConfig"] = speech_config
    if generation_config:
        payload["generationConfig"] = generation_config

    own_client = client is None
    if client is None:
        client = _make_client()
    last_info = None
    try:
        for api_key in keys:
            models_to_try = [model]
            if model != FALLBACK_TEXT_MODEL and not response_modalities:
                models_to_try.append(FALLBACK_TEXT_MODEL)
            for attempt_model in models_to_try:
                try:
                    data = await _call_once(client, api_key, attempt_model, payload)
                    return {"text": _extract_text(data), "audioBase64": _extract_audio(data)}
                except Exception as err:  # noqa: BLE001 - classified below
                    info = classify_ai_error(
                        {"status": getattr(err, "status", None), "message": str(err)}
                        if isinstance(err, _UpstreamError) else err
                    )
                    last_info = info
                    print(f"[ai] key attempt failed: code={info['code']} model={attempt_model}")
                    if info["code"] != "AI_MODEL_UNAVAILABLE":
                        break  # next key; model fallback only helps for 404s
    finally:
        if own_client:
            await client.aclose()
    raise AiUnavailable(last_info or missing_ai_key_error())
