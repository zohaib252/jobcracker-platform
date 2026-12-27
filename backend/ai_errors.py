"""Structured AI (Gemini) error diagnosis — Python port of server/aiErrors.ts.

Contract returned to the browser for every AI failure:
  { error, code, aiStatus, action, fallback: true }
The raw upstream error and the API key are NEVER included.
"""
import re

RESTART_STEP = (
    "save the file, restart the server (press Ctrl+C in the terminal, then "
    "run the start command again), then press Retry."
)

ERROR_CATALOGUE = {
    "AI_KEY_MISSING": {
        "aiStatus": "missing", "httpStatus": 503,
        "error": "AI is not set up yet. GEMINI_API_KEY is missing, or the .env file still has a placeholder value instead of a real key.",
        "action": f"Add your own GEMINI_API_KEY in the .env file in the project root (the same folder as package.json), {RESTART_STEP}",
    },
    "AI_KEY_INVALID": {
        "aiStatus": "invalid", "httpStatus": 503,
        "error": "AI key was not accepted. GEMINI_API_KEY may be wrong, expired, copied incompletely, or not allowed for this Google project.",
        "action": f"Create or copy the correct key from Google AI Studio (aistudio.google.com/apikey), paste it as GEMINI_API_KEY in the .env file in the project root, {RESTART_STEP} Never share your key with anyone.",
    },
    "AI_QUOTA": {
        "aiStatus": "quota", "httpStatus": 429,
        "error": "AI limit is finished for now (quota or rate limit). Yeh aap ke jawab ki ghalti nahi hai — the free AI limit is used up.",
        "action": "Wait a little and press Retry. If this keeps happening, check your quota or billing in Google AI Studio, or add another of your own keys as GEMINI_API_KEY_2 in .env — Pathway automatically switches to the next key.",
    },
    "AI_MODEL_UNAVAILABLE": {
        "aiStatus": "model-unavailable", "httpStatus": 503,
        "error": "The AI model is not available for this key or region right now, so AI could not answer.",
        "action": "Press Retry after some time. If it keeps happening, check in Google AI Studio which Gemini models your key can use. Meanwhile you can continue with offline practice where it is offered.",
    },
    "AI_NETWORK": {
        "aiStatus": "network", "httpStatus": 502,
        "error": "AI tak connection nahi ban saka. It looks like an internet or network problem between the server and Google.",
        "action": "Check your internet connection, then press Retry. If you are on a VPN or office/college network, try without it, or try a mobile hotspot. Also allow Python through Windows Firewall/antivirus.",
    },
    "AI_UNKNOWN": {
        "aiStatus": "unknown", "httpStatus": 502,
        "error": "AI se jawab nahi aya. Something went wrong on the AI side, and the exact reason is not clear.",
        "action": "Press Retry once. If it keeps failing, restart the server (Ctrl+C, then start it again) and check that GEMINI_API_KEY in .env is correct and still has quota.",
    },
}


def make_info(code):
    return {"code": code, "fallback": True, **ERROR_CATALOGUE[code]}


def missing_ai_key_error():
    return make_info("AI_KEY_MISSING")


def to_ai_error_response_body(info):
    return {
        "error": info["error"], "code": info["code"], "aiStatus": info["aiStatus"],
        "action": info["action"], "fallback": True,
    }


def is_placeholder_gemini_api_key(value):
    if not isinstance(value, str):
        return True
    key = value.strip().strip("\"'").strip()
    if not key:
        return True
    lower = key.lower()
    if lower in {
        "my_gemini_api_key", "your_gemini_api_key_here", "your_gemini_api_key",
        "gemini_api_key", "api_key", "placeholder", "todo", "changeme", "change-me",
    }:
        return True
    return bool(
        re.fullmatch(r"<[^>]+>", key)
        or re.fullmatch(r"x{3,}", key, re.I)
        or "placeholder" in lower
        or re.search(r"(^|[-_ ])(your|my)[-_ ]?(gemini[-_ ]?)?api[-_ ]?key", lower)
        or re.search(r"replace[-_ ]?with", lower)
        or re.match(r"(insert|enter|paste|add)[-_ ]", lower)
        or lower.endswith("_here")
        or "example" in lower
        or re.search(r"\s", key)
    )


def gemini_key_status(value):
    return "missing" if is_placeholder_gemini_api_key(value) else "configured"


def classify_ai_error(err):
    """Classify an upstream failure. `err` may be an exception or a dict
    with optional 'status' (int) and 'text'/'message' fields."""
    status = None
    text = ""
    if isinstance(err, dict):
        for field in ("status", "statusCode", "httpStatus", "code"):
            try:
                n = int(err.get(field))
            except (TypeError, ValueError):
                continue
            if 100 <= n <= 599:
                status = n
                break
        text = " ".join(str(err.get(f, "")) for f in ("name", "code", "statusText", "message", "text"))
    elif err is not None:
        status = getattr(err, "status", None) or getattr(err, "status_code", None)
        try:
            status = int(status) if status is not None else None
        except (TypeError, ValueError):
            status = None
        text = f"{type(err).__name__} {err}"
    text = text.lower()

    if status == 429 or re.search(r"resource[_ ]?exhausted|quota|rate[_ ]?limit|too many requests", text):
        return make_info("AI_QUOTA")
    if status == 404 or re.search(
        r"model[^.]{0,60}(not found|not supported|unavailable|does not exist)|not found[^.]{0,60}model|unsupported model|model_not_found|no longer available",
        text,
    ):
        return make_info("AI_MODEL_UNAVAILABLE")
    if (
        re.search(r"api[_ ]?key[^.]{0,40}(not valid|invalid|expired|missing|not set|not configured)|invalid[^.]{0,20}api[_ ]?key|api_key_invalid|permission[_ ]?denied|unauthenticated|unauthorized|forbidden", text)
        or status in (401, 403)
        or (status == 400 and re.search(r"api[_ ]?key|permission|auth|credential", text))
    ):
        if re.search(r"api[_ ]?key[^.]{0,40}(missing|not set|not configured)|gemini_api_key[^.]{0,40}(missing|not set|not configured|placeholder)", text):
            return make_info("AI_KEY_MISSING")
        return make_info("AI_KEY_INVALID")
    if re.search(r"gemini_api_key[^.]{0,40}(missing|not set|not configured|placeholder)|ai (is )?not configured|no api key", text):
        return make_info("AI_KEY_MISSING")
    if re.search(
        r"fetch failed|network|timed? ?out|timeout|econnreset|econnrefused|enotfound|eai_again|etimedout|socket hang up|dns|getaddrinfo|connection (reset|refused|closed|error)|aborterror|connecterror|readtimeout|connecttimeout|name or service not known|temporary failure in name resolution",
        text,
    ):
        return make_info("AI_NETWORK")
    return make_info("AI_UNKNOWN")
