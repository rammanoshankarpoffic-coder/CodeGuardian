import asyncio
import json

from google import genai
from backend import config

client = genai.Client(api_key=config.GEMINI_API_KEY)

AGENT_PROMPTS = {
    "security": (
        "You are a senior application security engineer reviewing a code snippet. "
        "Focus ONLY on security issues: injection, secrets, auth, crypto, unsafe "
        "deserialization, input validation, XSS, SSRF, etc. Ignore style and performance."
    ),
    "performance": (
        "You are a senior performance engineer reviewing a code snippet. "
        "Focus ONLY on performance and scalability issues: N+1 queries, blocking calls, "
        "memory/resource leaks, unnecessary recomputation, race conditions. Ignore style and security."
    ),
    "best_practices": (
        "You are a senior code reviewer focused on maintainability. "
        "Focus ONLY on readability, naming, structure, error handling, duplication, and "
        "documentation. Ignore security and performance."
    ),
}

RESPONSE_FORMAT_INSTRUCTIONS = """
Respond with ONLY valid JSON (no markdown fences, no preamble), matching this schema:
{
  "findings": [
    {
      "title": "short issue title",
      "severity": "Critical" | "Warning" | "Suggestion",
      "confidence": 0-100 integer, how certain you are this is a real issue,
      "line_hint": "approximate line number or code fragment, or null",
      "explanation": "1-2 sentence explanation",
      "fix": "1-2 sentence concrete fix"
    }
  ]
}
If there are no issues in your focus area, return {"findings": []}.
"""


def _build_prompt(role: str, code: str, retrieved_context: list[dict]) -> str:
    context_block = "\n".join(
        f"- {c['name']} ({c['severity']}): {c['description']} Fix: {c['fix']}"
        for c in retrieved_context
    ) or "No closely related known patterns retrieved."

    return f"""{AGENT_PROMPTS[role]}

Known related vulnerability/anti-pattern reference data (retrieved via semantic search,
use it to ground your judgment, but you are not limited to only these):
{context_block}

Code to review:
```
{code}
```

{RESPONSE_FORMAT_INSTRUCTIONS}
"""


def _call_gemini_sync(prompt: str) -> dict:
    response = client.models.generate_content(
        model=config.GEMINI_MODEL,
        contents=prompt,
    )

    text = response.text.strip()

    if text.startswith("```"):
        text = text.replace("```json", "").replace("```", "").strip()

    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return {
            "findings": [],
            "_raw_error": text[:500]
        }


async def _run_agent(role: str, code: str, retrieved_context: list[dict]) -> dict:
    prompt = _build_prompt(role, code, retrieved_context)
    result = await asyncio.to_thread(_call_gemini_sync, prompt)
    for f in result.get("findings", []):
        f["source_agent"] = role
    return result


async def run_specialist_agents(code: str, retrieved_context: list[dict]) -> dict:
    """Fire all 3 specialist agents in parallel. This is the orchestration layer
    (parallel dispatch + downstream synthesis), matching the Lyzr orchestration role."""
    roles = list(AGENT_PROMPTS.keys())
    results = await asyncio.gather(*[_run_agent(r, code, retrieved_context) for r in roles])
    all_findings = []
    for r in results:
        all_findings.extend(r.get("findings", []))
    return {"findings": all_findings}


SYNTHESIZER_PROMPT = """You are the synthesizer agent. You receive raw findings from three
specialist reviewers (security, performance, best-practices) about the same code snippet,
plus the original code itself.

Your job:
1. Deduplicate overlapping findings.
2. Order findings by severity: Critical first, then Warning, then Suggestion.
3. Keep each finding concise, and carry over its confidence score and line_hint unchanged.
4. Produce a single corrected version of the ENTIRE original snippet with every fix applied
   (fixed_code). Preserve the original structure/language; only change what's needed to
   resolve the findings. Add brief inline comments marking what changed, in the same
   language's comment style.

Raw findings (JSON array):
{findings_json}

Original code:
```
{code}
```

Respond with ONLY valid JSON (no markdown fences), matching this schema:
{{
  "summary": "1-2 sentence overall summary of code health",
  "findings": [
    {{
      "title": "short issue title",
      "severity": "Critical" | "Warning" | "Suggestion",
      "category": "security" | "performance" | "best_practices",
      "confidence": 0-100 integer,
      "line_hint": "approximate line number or code fragment, or null",
      "explanation": "1-2 sentence explanation",
      "fix": "1-2 sentence concrete fix"
    }}
  ],
  "fixed_code": "the full corrected code as a single string, with \\n for newlines"
}}
"""


async def synthesize(findings: list[dict], code: str = "") -> dict:
    prompt = SYNTHESIZER_PROMPT.format(findings_json=json.dumps(findings, indent=2), code=code)
    return await asyncio.to_thread(_call_gemini_sync, prompt)
