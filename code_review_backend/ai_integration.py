from __future__ import annotations

import difflib
import json
import os
from typing import Any, Dict, List

import httpx


def _default_ai_sections(summary: str = "") -> Dict[str, str]:
    return {
        "root_cause_analysis": summary or "No root-cause analysis available.",
        "optimization_analysis": "No optimization analysis available.",
        "security_analysis": "No security analysis available.",
        "refactoring_rationale": "No refactoring rationale available.",
    }


def _normalize_ai_sections(parsed: Dict[str, Any], summary: str) -> Dict[str, str]:
    raw_sections = parsed.get("analysis_sections", {})
    defaults = _default_ai_sections(summary)
    if not isinstance(raw_sections, dict):
        return defaults

    normalized: Dict[str, str] = {}
    for key, fallback in defaults.items():
        value = raw_sections.get(key, fallback)
        normalized[key] = str(value).strip() if str(value).strip() else fallback
    return normalized


def _normalize_recommendations(parsed: Dict[str, Any]) -> List[str]:
    raw_items = parsed.get("recommendations", [])
    if not isinstance(raw_items, list):
        return []
    seen: set[str] = set()
    results: List[str] = []
    for item in raw_items:
        text = str(item).strip()
        if not text or text in seen:
            continue
        seen.add(text)
        results.append(text)
    return results[:8]


def _is_generic_recommendation(text: str) -> bool:
    lowered = text.strip().lower()
    if not lowered:
        return True
    generic_phrases = [
        "add tests",
        "improve readability",
        "optimize performance",
        "refactor code",
        "follow best practices",
        "improve maintainability",
        "handle errors better",
    ]
    return any(phrase in lowered for phrase in generic_phrases)


def _fallback_corrected_from_issues(original_code: str, issues: List[Dict[str, Any]]) -> str:
    lines = original_code.splitlines()
    if not lines:
        return original_code

    replacements: Dict[int, List[str]] = {}
    for item in issues:
        if not isinstance(item, dict):
            continue
        line_no = item.get("line")
        improved = str(item.get("improved_code", "")).strip()
        if not isinstance(line_no, int) or line_no < 1 or line_no > len(lines):
            continue
        if not improved or improved.startswith("#"):
            continue
        replacements[line_no] = improved.splitlines()

    if not replacements:
        return original_code

    rebuilt: List[str] = []
    for idx, raw in enumerate(lines, start=1):
        replacement = replacements.get(idx)
        if replacement:
            rebuilt.extend(replacement)
        else:
            rebuilt.append(raw)

    candidate = "\n".join(rebuilt).strip()
    return candidate if candidate else original_code


def _build_comparison(
    original_code: str,
    corrected_code: str,
    ai_stage5: Dict[str, Any] | None,
) -> Dict[str, Any]:
    base = _fallback_comparison(original_code, corrected_code)

    ai_notable = []
    ai_diff_preview = []
    if isinstance(ai_stage5, dict):
        ai_notable = [str(item).strip() for item in ai_stage5.get("notable_changes", []) if str(item).strip()]
        ai_diff_preview = [str(item) for item in ai_stage5.get("diff_preview", []) if str(item).strip()]

    notable_changes: List[str] = []
    seen: set[str] = set()
    for text in [*ai_notable, *base.get("notable_changes", [])]:
        normalized = text.strip()
        if not normalized:
            continue
        key = normalized.lower()
        if key in seen:
            continue
        seen.add(key)
        notable_changes.append(normalized)

    diff_preview = ai_diff_preview if ai_diff_preview else base.get("diff_preview", [])
    if not diff_preview:
        diff_preview = base.get("diff_preview", [])

    changed_lines = int(base.get("changed_lines", 0))
    if changed_lines == 0:
        notable_changes = ["No material line-level changes were produced in corrected code."] + notable_changes

    return {
        "changed_lines": changed_lines,
        "notable_changes": notable_changes[:10],
        "diff_preview": diff_preview[:120],
    }


def _build_grounded_recommendations(
    ai_recommendations: List[str],
    deterministic_issues: List[Dict[str, Any]],
    ai_issues: List[Dict[str, Any]],
    comparison: Dict[str, Any],
) -> List[str]:
    merged_issues = [*deterministic_issues, *ai_issues]
    grounded: List[str] = []

    issue_by_name: Dict[str, Dict[str, Any]] = {}
    for item in merged_issues:
        name = str(item.get("error_name", "")).strip()
        if not name or name in issue_by_name:
            continue
        issue_by_name[name] = item

    targeted_templates = {
        "ValueError": "Harden numeric conversion near line {line}: wrap int/float parsing in try/except ValueError with fallback handling.",
        "NameError": "Resolve undefined symbol usage near line {line}: define the variable before use or replace with the intended in-scope name.",
        "TypeError": "Add explicit type checks/casts near line {line} before arithmetic or concatenation to prevent TypeError.",
        "ZeroDivisionError": "Guard denominator near line {line} before division and return a controlled error path for zero values.",
        "IndexError": "Add bounds checks near line {line} before indexed access (0 <= idx < len(seq)).",
        "KeyError": "Use safe dictionary access near line {line} via dict.get(key, default) or explicit key existence checks.",
        "SecurityIssue": "Replace unsafe execution/secret handling near line {line} with safe parsing and environment-based secret management.",
    }

    for name, template in targeted_templates.items():
        issue = issue_by_name.get(name)
        if not issue:
            continue
        line = int(issue.get("line", 1))
        grounded.append(template.format(line=line))

    if int(comparison.get("changed_lines", 0)) == 0 and merged_issues:
        grounded.append("Apply at least one concrete fix per critical/runtime issue before finalizing; current corrected code has no material diff.")

    filtered_ai = [
        str(item).strip()
        for item in ai_recommendations
        if str(item).strip() and not _is_generic_recommendation(str(item))
    ]

    combined = [*grounded, *filtered_ai]
    deduped: List[str] = []
    seen: set[str] = set()
    for rec in combined:
        key = rec.lower()
        if key in seen:
            continue
        seen.add(key)
        deduped.append(rec)
    return deduped[:10]


def _build_grounded_summary(
    stage6: Dict[str, Any],
    stage2: Dict[str, Any],
    stage3: Dict[str, Any],
    stage4: Dict[str, Any],
    comparison: Dict[str, Any],
) -> Dict[str, Any]:
    key_issues = [str(item) for item in stage6.get("key_issues", []) if str(item).strip()]
    if not key_issues:
        key_issues = [str(item) for item in stage2.get("key_issues", []) if str(item).strip()]

    major_improvements = [str(item) for item in stage6.get("major_improvements", []) if str(item).strip()]
    if not major_improvements:
        major_improvements = [str(item) for item in stage3.get("major_improvements", []) if str(item).strip()]

    changed_lines = int(comparison.get("changed_lines", 0))
    if changed_lines == 0 and not major_improvements:
        major_improvements = ["No material code-level improvement detected in current correction output."]

    complexity_summary = str(stage6.get("complexity_summary", "")).strip() or str(stage4.get("complexity_summary", "Complexity summary unavailable.")).strip()

    overall_rating = str(stage6.get("overall_rating", "")).strip()
    if not overall_rating:
        overall_rating = "7/10" if changed_lines > 0 else "5/10"

    final_verdict = str(stage6.get("final_verdict", "")).strip()
    if not final_verdict:
        final_verdict = (
            "Corrected code introduces measurable improvements over the original."
            if changed_lines > 0
            else "Corrections are not yet materially improving the original code."
        )

    summary = str(stage6.get("summary", "")).strip()
    if not summary:
        summary = (
            f"AI review completed with {len(key_issues)} key issues and {changed_lines} changed lines in corrected code."
        )

    return {
        "overall_rating": overall_rating,
        "key_issues": key_issues[:8],
        "major_improvements": major_improvements[:8],
        "complexity_summary": complexity_summary,
        "final_verdict": final_verdict,
        "summary": summary,
    }


def _normalize_corrected_code(parsed: Dict[str, Any], original_code: str) -> str:
    raw = parsed.get("corrected_code", "")
    if isinstance(raw, str) and raw.strip():
        return raw

    # Fallback: if model omitted corrected_code, stitch from issue-level patches when available.
    issues = parsed.get("issues", [])
    if not isinstance(issues, list):
        return original_code

    lines = original_code.splitlines()
    for item in issues:
        if not isinstance(item, dict):
            continue
        line_no = item.get("line")
        improved = str(item.get("improved_code", "")).strip()
        if not isinstance(line_no, int) or line_no < 1 or line_no > len(lines) or not improved:
            continue
        if "\n" in improved:
            lines[line_no - 1:line_no] = improved.splitlines()
        else:
            lines[line_no - 1] = improved

    candidate = "\n".join(lines)
    return candidate if candidate.strip() else original_code


def _load_provider_config(provider_override: str | None = None) -> Dict[str, str | None]:
    provider = (provider_override or os.getenv("AI_PROVIDER", "groq")).strip().lower()
    if provider not in {"groq", "openai", "chatgpt", "gemini", "custom"}:
        provider = "groq"

    provider_defaults = {
        "groq": {
            "base": "https://api.groq.com/openai/v1",
            "model": "llama-3.1-8b-instant",
            "key": os.getenv("GROQ_API_KEY"),
        },
        "openai": {
            "base": "https://api.openai.com/v1",
            "model": "gpt-4o-mini",
            "key": os.getenv("OPENAI_API_KEY"),
        },
        "chatgpt": {
            "base": "https://api.openai.com/v1",
            "model": "gpt-4o-mini",
            "key": os.getenv("CHATGPT_API_KEY") or os.getenv("OPENAI_API_KEY"),
        },
        "gemini": {
            "base": "https://generativelanguage.googleapis.com/v1beta/openai",
            "model": "gemini-2.0-flash",
            "key": os.getenv("GEMINI_API_KEY"),
        },
        "custom": {
            "base": None,
            "model": "llama-3.1-8b-instant",
            "key": None,
        },
    }

    base_default = provider_defaults.get(provider, provider_defaults["groq"])

    # Provider-specific env vars should win in multi-provider mode.
    if provider == "groq":
        api_key = os.getenv("GROQ_API_KEY") or os.getenv("AI_API_KEY") or base_default.get("key")
        base_url = os.getenv("GROQ_API_BASE") or os.getenv("AI_API_BASE") or base_default.get("base")
        model = os.getenv("GROQ_MODEL") or os.getenv("AI_MODEL") or base_default.get("model")
    elif provider == "openai":
        api_key = os.getenv("OPENAI_API_KEY") or os.getenv("AI_API_KEY") or base_default.get("key")
        base_url = os.getenv("OPENAI_API_BASE") or os.getenv("AI_API_BASE") or base_default.get("base")
        model = os.getenv("OPENAI_MODEL") or os.getenv("AI_MODEL") or base_default.get("model")
    elif provider == "chatgpt":
        api_key = (
            os.getenv("CHATGPT_API_KEY")
            or os.getenv("OPENAI_API_KEY")
            or os.getenv("AI_API_KEY")
            or base_default.get("key")
        )
        base_url = (
            os.getenv("CHATGPT_API_BASE")
            or os.getenv("OPENAI_API_BASE")
            or os.getenv("AI_API_BASE")
            or base_default.get("base")
        )
        model = (
            os.getenv("CHATGPT_MODEL")
            or os.getenv("OPENAI_MODEL")
            or os.getenv("AI_MODEL")
            or base_default.get("model")
        )
    elif provider == "gemini":
        api_key = os.getenv("GEMINI_API_KEY") or os.getenv("AI_API_KEY") or base_default.get("key")
        base_url = os.getenv("GEMINI_API_BASE") or os.getenv("AI_API_BASE") or base_default.get("base")
        model = os.getenv("GEMINI_MODEL") or os.getenv("AI_MODEL") or base_default.get("model")
    else:
        api_key = os.getenv("AI_API_KEY") or base_default.get("key")
        base_url = os.getenv("AI_API_BASE") or base_default.get("base")
        model = os.getenv("AI_MODEL") or base_default.get("model")

    return {
        "provider": provider,
        "api_key": api_key,
        "base_url": base_url,
        "model": model,
    }


def _extract_json_object(text: str) -> Dict[str, Any] | None:
    text = (text or "").strip()
    if not text:
        return None

    try:
        data = json.loads(text)
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        pass

    start = text.find("{")
    end = text.rfind("}")
    if start < 0 or end <= start:
        return None

    snippet = text[start:end + 1]
    try:
        data = json.loads(snippet)
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


def _normalize_ai_issue(item: Dict[str, Any]) -> Dict[str, Any]:
    line = item.get("line", 1)
    if not isinstance(line, int):
        line = 1

    confidence = item.get("confidence", 0.72)
    if not isinstance(confidence, (int, float)):
        confidence = 0.72

    return {
        "error_name": str(item.get("error_name", "AIReviewIssue")),
        "line": max(1, int(line)),
        "title": str(item.get("title", "AI suggested issue")),
        "description": str(item.get("description", "AI reviewer identified a potential issue.")),
        "code_snippet": str(item.get("code_snippet", "")),
        "fix": str(item.get("fix", "Apply the suggested correction and validate with tests.")),
        "improved_code": str(item.get("improved_code", "")),
        "type": str(item.get("type", "Code Quality")),
        "confidence": float(max(0.5, min(0.99, confidence))),
        "source": "ai",
    }


def request_ai_review(
    language: str,
    code: str,
    deterministic_issues: List[Dict[str, Any]],
    provider_override: str | None = None,
) -> Dict[str, Any]:
    enabled = os.getenv("ENABLE_AI_REVIEW", "false").lower() in {"1", "true", "yes"}
    if not enabled:
        return {
            "enabled": False,
            "status": "disabled",
            "provider": None,
            "model": None,
            "issues": [],
            "summary": "AI review disabled.",
            "analysis_sections": _default_ai_sections("AI review disabled."),
            "recommendations": [],
            "corrected_code": code,
        }

    provider_cfg = _load_provider_config(provider_override=provider_override)
    provider = str(provider_cfg.get("provider") or "groq")
    api_key = provider_cfg.get("api_key")
    base_url = provider_cfg.get("base_url")
    model = provider_cfg.get("model")

    if not base_url:
        return {
            "enabled": True,
            "status": "missing_base_url",
            "provider": provider,
            "model": model,
            "issues": [],
            "summary": "AI review skipped because provider base URL is missing.",
            "analysis_sections": _default_ai_sections("AI review skipped because provider base URL is missing."),
            "recommendations": [],
            "corrected_code": code,
        }

    if not api_key:
        return {
            "enabled": True,
            "status": "missing_api_key",
            "provider": provider,
            "model": model,
            "issues": [],
            "summary": "AI review skipped because API key is missing.",
            "analysis_sections": _default_ai_sections("AI review skipped because API key is missing."),
            "recommendations": [],
            "corrected_code": code,
        }

    prompt = (
        "You are an expert static-analysis and refactoring reviewer. Return ONLY valid JSON with keys: "
        "summary (string), analysis_sections (object), recommendations (array), corrected_code (string), issues (array). "
        "analysis_sections must include: root_cause_analysis, optimization_analysis, security_analysis, refactoring_rationale. "
        "Each issue must include: error_name, type, line, title, description, fix, improved_code, confidence. "
        "Detect broad issue classes: syntax, runtime, logical, semantic, performance, security, code_quality, and design. "
        "recommendations must be concrete and input-specific, not generic. "
        "corrected_code must be a full corrected version of the provided code.\n"
        f"Language: {language}\n"
        f"Code:\n{code}\n\n"
        f"Deterministic findings count: {len(deterministic_issues)}. "
        f"Deterministic findings: {json.dumps(deterministic_issues[:12], ensure_ascii=True)}. "
        "Focus on missed risks, root causes, and actionable fixes. Keep issues concise and deterministic."
    )

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": model,
        "temperature": 0.1,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": "Return strict JSON only."},
            {"role": "user", "content": prompt},
        ],
    }

    try:
        with httpx.Client(timeout=12.0) as client:
            resp = client.post(f"{base_url}/chat/completions", headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        return {
            "enabled": True,
            "status": "request_failed",
            "provider": provider,
            "model": model,
            "issues": [],
            "summary": f"AI review request failed: {exc.__class__.__name__}",
            "analysis_sections": _default_ai_sections(f"AI review request failed: {exc.__class__.__name__}"),
            "recommendations": [],
            "corrected_code": code,
        }

    content = ""
    try:
        content = data["choices"][0]["message"]["content"]
    except Exception:
        pass

    parsed = _extract_json_object(content)
    if not parsed:
        return {
            "enabled": True,
            "status": "invalid_response",
            "provider": provider,
            "model": model,
            "issues": [],
            "summary": "AI response was not valid JSON.",
            "analysis_sections": _default_ai_sections("AI response was not valid JSON."),
            "recommendations": [],
            "corrected_code": code,
        }

    issues = parsed.get("issues", [])
    if not isinstance(issues, list):
        issues = []

    normalized = [_normalize_ai_issue(item) for item in issues if isinstance(item, dict)]

    summary = str(parsed.get("summary", "AI review completed."))

    return {
        "enabled": True,
        "status": "ok",
        "provider": provider,
        "model": model,
        "issues": normalized,
        "summary": summary,
        "analysis_sections": _normalize_ai_sections(parsed, summary),
        "recommendations": _normalize_recommendations(parsed),
        "corrected_code": _normalize_corrected_code(parsed, code),
    }


def request_ai_repair(
    language: str,
    original_code: str,
    candidate_code: str,
    findings: List[Dict[str, Any]],
    provider_override: str | None = None,
) -> Dict[str, Any]:
    enabled = os.getenv("ENABLE_AI_REVIEW", "false").lower() in {"1", "true", "yes"}
    if not enabled:
        return {
            "status": "disabled",
            "provider": None,
            "model": None,
            "repaired_code": candidate_code,
            "repair_notes": "AI repair disabled.",
        }

    provider_cfg = _load_provider_config(provider_override=provider_override)
    provider = str(provider_cfg.get("provider") or "groq")
    api_key = provider_cfg.get("api_key")
    base_url = provider_cfg.get("base_url")
    model = provider_cfg.get("model")

    if not base_url:
        return {
            "status": "missing_base_url",
            "provider": provider,
            "model": model,
            "repaired_code": candidate_code,
            "repair_notes": "Repair skipped because provider base URL is missing.",
        }

    if not api_key:
        return {
            "status": "missing_api_key",
            "provider": provider,
            "model": model,
            "repaired_code": candidate_code,
            "repair_notes": "Repair skipped because API key is missing.",
        }

    prompt = (
        "You are an expert code repair assistant. Return ONLY JSON with keys: repaired_code (string), repair_notes (string), valid (boolean). "
        "Goal: keep intended behavior while fixing syntax/runtime hazards in candidate_code. "
        "If candidate_code is already valid, return it unchanged with valid=true.\n"
        f"Language: {language}\n"
        f"Original code:\n{original_code}\n\n"
        f"Candidate corrected code:\n{candidate_code}\n\n"
        f"Findings context: {json.dumps(findings[:16], ensure_ascii=True)}"
    )

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": model,
        "temperature": 0.0,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": "Return strict JSON only."},
            {"role": "user", "content": prompt},
        ],
    }

    try:
        with httpx.Client(timeout=12.0) as client:
            resp = client.post(f"{base_url}/chat/completions", headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        return {
            "status": "request_failed",
            "provider": provider,
            "model": model,
            "repaired_code": candidate_code,
            "repair_notes": f"Repair request failed: {exc.__class__.__name__}",
        }

    content = ""
    try:
        content = data["choices"][0]["message"]["content"]
    except Exception:
        pass

    parsed = _extract_json_object(content)
    if not parsed:
        return {
            "status": "invalid_response",
            "provider": provider,
            "model": model,
            "repaired_code": candidate_code,
            "repair_notes": "Repair response was not valid JSON.",
        }

    repaired = str(parsed.get("repaired_code", "")).strip() or candidate_code
    notes = str(parsed.get("repair_notes", "AI repair completed.")).strip() or "AI repair completed."
    valid = bool(parsed.get("valid", False))
    return {
        "status": "ok",
        "provider": provider,
        "model": model,
        "repaired_code": repaired,
        "repair_notes": notes,
        "valid": valid,
    }


def _required_keys_present(payload: Dict[str, Any], required_keys: List[str]) -> bool:
    for key in required_keys:
        if key not in payload:
            return False
    return True


def _chat_json_with_retry(
    base_url: str,
    api_key: str,
    model: str,
    prompt: str,
    required_keys: List[str],
    temperature: float = 0.2,
    retries: int = 2,
) -> Dict[str, Any] | None:
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    strict_suffix = (
        "\n\nCRITICAL OUTPUT REQUIREMENT: Return ONLY a valid JSON object. "
        "No markdown, no prose, no code fences, no explanation outside JSON."
    )

    attempt_prompt = prompt + strict_suffix
    for _ in range(max(1, retries + 1)):
        payload = {
            "model": model,
            "temperature": temperature,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": "Return strict JSON only."},
                {"role": "user", "content": attempt_prompt},
            ],
        }

        try:
            with httpx.Client(timeout=14.0) as client:
                resp = client.post(f"{base_url}/chat/completions", headers=headers, json=payload)
                resp.raise_for_status()
                data = resp.json()
        except Exception:
            continue

        content = ""
        try:
            content = data["choices"][0]["message"]["content"]
        except Exception:
            content = ""

        parsed = _extract_json_object(content)
        if isinstance(parsed, dict) and _required_keys_present(parsed, required_keys):
            return parsed

        attempt_prompt = (
            attempt_prompt
            + "\n\nThe previous response failed schema validation. "
              "Return JSON that includes all required keys exactly as specified."
        )

    return None


def _fallback_comparison(original_code: str, corrected_code: str) -> Dict[str, Any]:
    original_lines = original_code.splitlines()
    corrected_lines = corrected_code.splitlines()
    diff_lines = list(
        difflib.unified_diff(
            original_lines,
            corrected_lines,
            fromfile="original.py",
            tofile="corrected.py",
            lineterm="",
        )
    )
    changed = sum(1 for line in diff_lines if line.startswith("+") or line.startswith("-"))
    return {
        "changed_lines": changed,
        "notable_changes": ["Generated unified diff between original and corrected code."],
        "diff_preview": diff_lines[:80],
    }


def run_ai_multistage_review(
    language: str,
    code: str,
    deterministic_issues: List[Dict[str, Any]],
    deterministic_complexity: Dict[str, Dict[str, str]],
    provider_override: str | None = None,
) -> Dict[str, Any]:
    enabled = os.getenv("ENABLE_AI_REVIEW", "false").lower() in {"1", "true", "yes"}
    if not enabled:
        return {
            "enabled": False,
            "status": "disabled",
            "provider": None,
            "model": None,
            "issues": [],
            "summary": "AI review disabled.",
            "analysis_sections": _default_ai_sections("AI review disabled."),
            "recommendations": [],
            "corrected_code": code,
            "comparison": _fallback_comparison(code, code),
            "summary_structured": {
                "overall_rating": "N/A",
                "key_issues": [],
                "major_improvements": [],
                "complexity_summary": "AI review disabled.",
                "final_verdict": "AI review disabled.",
            },
            "stage_outputs": {},
        }

    provider_cfg = _load_provider_config(provider_override=provider_override)
    provider = str(provider_cfg.get("provider") or "groq")
    api_key = provider_cfg.get("api_key")
    base_url = provider_cfg.get("base_url")
    model = provider_cfg.get("model")

    if not base_url:
        return {
            "enabled": True,
            "status": "missing_base_url",
            "provider": provider,
            "model": model,
            "issues": [],
            "summary": "AI review skipped because provider base URL is missing.",
            "analysis_sections": _default_ai_sections("AI review skipped because provider base URL is missing."),
            "recommendations": [],
            "corrected_code": code,
            "comparison": _fallback_comparison(code, code),
            "summary_structured": {
                "overall_rating": "N/A",
                "key_issues": [],
                "major_improvements": [],
                "complexity_summary": "Missing AI provider base URL.",
                "final_verdict": "AI review could not run.",
            },
            "stage_outputs": {},
        }

    if not api_key:
        return {
            "enabled": True,
            "status": "missing_api_key",
            "provider": provider,
            "model": model,
            "issues": [],
            "summary": "AI review skipped because API key is missing.",
            "analysis_sections": _default_ai_sections("AI review skipped because API key is missing."),
            "recommendations": [],
            "corrected_code": code,
            "comparison": _fallback_comparison(code, code),
            "summary_structured": {
                "overall_rating": "N/A",
                "key_issues": [],
                "major_improvements": [],
                "complexity_summary": "Missing AI API key.",
                "final_verdict": "AI review could not run.",
            },
            "stage_outputs": {},
        }

    # Stage 2: AI error explanation
    stage2_prompt = (
        "STAGE 2 - AI ERROR EXPLANATION.\n"
        "Input includes language, code, and deterministic findings.\n"
        "Output JSON schema:\n"
        "{\n"
        "  \"issues\": [{\"error_name\": string, \"line\": int, \"title\": string, \"description\": string, \"root_cause\": string, \"fix\": string, \"type\": string, \"confidence\": number}],\n"
        "  \"key_issues\": [string],\n"
        "  \"analysis_sections\": {\"root_cause_analysis\": string, \"optimization_analysis\": string, \"security_analysis\": string, \"refactoring_rationale\": string}\n"
        "}\n"
        f"Language: {language}\n"
        f"Code:\n{code}\n\n"
        f"Deterministic findings: {json.dumps(deterministic_issues[:20], ensure_ascii=True)}"
    )
    stage2 = _chat_json_with_retry(
        base_url=base_url,
        api_key=str(api_key),
        model=str(model),
        prompt=stage2_prompt,
        required_keys=["issues", "key_issues", "analysis_sections"],
        temperature=0.2,
        retries=2,
    ) or {
        "issues": [],
        "key_issues": [],
        "analysis_sections": _default_ai_sections("AI explanation unavailable."),
    }

    ai_issues = [_normalize_ai_issue(item) for item in stage2.get("issues", []) if isinstance(item, dict)]

    # Stage 3: AI correction and optimization
    stage3_prompt = (
        "STAGE 3 - CODE CORRECTION AND OPTIMIZATION.\n"
        "Output JSON schema:\n"
        "{\n"
        "  \"corrected_code\": string,\n"
        "  \"recommendations\": [string],\n"
        "  \"major_improvements\": [string]\n"
        "}\n"
        "Rules:\n"
        "- corrected_code must be a complete runnable version of the whole code.\n"
        "- If fixable issues exist, corrected_code must include concrete line-level fixes, not only commentary.\n"
        "- recommendations must reference detected issues and include line numbers where possible.\n"
        "- Avoid generic advice such as 'add tests' unless tied to a specific issue.\n"
        f"Language: {language}\n"
        f"Original code:\n{code}\n\n"
        f"Deterministic issues: {json.dumps(deterministic_issues[:20], ensure_ascii=True)}\n"
        f"AI issues: {json.dumps(ai_issues[:20], ensure_ascii=True)}"
    )
    stage3 = _chat_json_with_retry(
        base_url=base_url,
        api_key=str(api_key),
        model=str(model),
        prompt=stage3_prompt,
        required_keys=["corrected_code", "recommendations", "major_improvements"],
        temperature=0.2,
        retries=2,
    ) or {
        "corrected_code": code,
        "recommendations": [],
        "major_improvements": [],
    }
    corrected_code = str(stage3.get("corrected_code", "")).strip() or code
    if corrected_code.strip() == code.strip() and deterministic_issues:
        corrected_code = _fallback_corrected_from_issues(code, deterministic_issues)

    # Stage 4: AI complexity analysis
    stage4_prompt = (
        "STAGE 4 - TIME AND SPACE COMPLEXITY ANALYSIS.\n"
        "Output JSON schema:\n"
        "{\n"
        "  \"time_complexity\": {\"value\": string, \"explanation\": string},\n"
        "  \"space_complexity\": {\"value\": string, \"explanation\": string},\n"
        "  \"complexity_summary\": string\n"
        "}\n"
        f"Language: {language}\n"
        f"Original code:\n{code}\n\n"
        f"Corrected code:\n{corrected_code}\n\n"
        f"Deterministic baseline complexity: {json.dumps(deterministic_complexity, ensure_ascii=True)}"
    )
    stage4 = _chat_json_with_retry(
        base_url=base_url,
        api_key=str(api_key),
        model=str(model),
        prompt=stage4_prompt,
        required_keys=["time_complexity", "space_complexity", "complexity_summary"],
        temperature=0.1,
        retries=2,
    ) or {
        "time_complexity": deterministic_complexity.get("time_complexity", {"value": "Unknown", "explanation": "Unavailable"}),
        "space_complexity": deterministic_complexity.get("space_complexity", {"value": "Unknown", "explanation": "Unavailable"}),
        "complexity_summary": "Using deterministic complexity baseline.",
    }

    # Stage 5: comparison
    stage5_prompt = (
        "STAGE 5 - ORIGINAL VS CORRECTED CODE COMPARISON.\n"
        "Output JSON schema:\n"
        "{\n"
        "  \"changed_lines\": int,\n"
        "  \"notable_changes\": [string],\n"
        "  \"diff_preview\": [string]\n"
        "}\n"
        f"Language: {language}\n"
        f"Original code:\n{code}\n\n"
        f"Corrected code:\n{corrected_code}"
    )
    fallback_cmp = _fallback_comparison(code, corrected_code)
    stage5 = _chat_json_with_retry(
        base_url=base_url,
        api_key=str(api_key),
        model=str(model),
        prompt=stage5_prompt,
        required_keys=["changed_lines", "notable_changes", "diff_preview"],
        temperature=0.1,
        retries=1,
    ) or fallback_cmp
    comparison = _build_comparison(code, corrected_code, stage5)

    recommendations = _build_grounded_recommendations(
        [str(item) for item in stage3.get("recommendations", [])],
        deterministic_issues,
        ai_issues,
        comparison,
    )

    # Stage 6: final summary built only from previous stage outputs
    stage6_prompt = (
        "STAGE 6 - FINAL AI SUMMARY.\n"
        "You must summarize ONLY from provided stage outputs.\n"
        "Output JSON schema:\n"
        "{\n"
        "  \"overall_rating\": string,\n"
        "  \"key_issues\": [string],\n"
        "  \"major_improvements\": [string],\n"
        "  \"complexity_summary\": string,\n"
        "  \"final_verdict\": string,\n"
        "  \"summary\": string\n"
        "}\n"
        f"Stage2 output: {json.dumps(stage2, ensure_ascii=True)}\n"
        f"Stage3 output: {json.dumps(stage3, ensure_ascii=True)}\n"
        f"Stage4 output: {json.dumps(stage4, ensure_ascii=True)}\n"
        f"Stage5 output: {json.dumps(comparison, ensure_ascii=True)}"
    )
    stage6 = _chat_json_with_retry(
        base_url=base_url,
        api_key=str(api_key),
        model=str(model),
        prompt=stage6_prompt,
        required_keys=["overall_rating", "key_issues", "major_improvements", "complexity_summary", "final_verdict", "summary"],
        temperature=0.2,
        retries=2,
    ) or {
        "overall_rating": "7/10",
        "key_issues": stage2.get("key_issues", []),
        "major_improvements": stage3.get("major_improvements", []),
        "complexity_summary": str(stage4.get("complexity_summary", "Complexity analyzed.")),
        "final_verdict": "Code is improved and safer after staged review.",
        "summary": "Multi-stage AI review completed with structured analysis and corrections.",
    }
    grounded_summary = _build_grounded_summary(stage6, stage2, stage3, stage4, comparison)

    return {
        "enabled": True,
        "status": "ok",
        "provider": provider,
        "model": model,
        "issues": ai_issues,
        "summary": str(grounded_summary.get("summary", "AI review completed.")),
        "analysis_sections": _normalize_ai_sections(
            {
                "analysis_sections": stage2.get("analysis_sections", _default_ai_sections("AI review completed.")),
            },
            str(grounded_summary.get("summary", "AI review completed.")),
        ),
        "recommendations": recommendations,
        "corrected_code": corrected_code,
        "comparison": comparison,
        "summary_structured": {
            "overall_rating": str(grounded_summary.get("overall_rating", "N/A")),
            "key_issues": [str(item) for item in grounded_summary.get("key_issues", []) if str(item).strip()][:8],
            "major_improvements": [str(item) for item in grounded_summary.get("major_improvements", []) if str(item).strip()][:8],
            "complexity_summary": str(grounded_summary.get("complexity_summary", "")),
            "final_verdict": str(grounded_summary.get("final_verdict", "")),
        },
        "stage_outputs": {
            "stage2": stage2,
            "stage3": stage3,
            "stage4": stage4,
            "stage5": stage5,
            "stage6": stage6,
        },
    }


def request_ai_practice_feedback(
    language: str,
    question_title: str,
    prompt: str,
    rubric: List[str],
    user_answer: str,
    topic: str | None = None,
    level: str | None = None,
    provider_override: str | None = None,
) -> Dict[str, Any]:
    enabled = os.getenv("ENABLE_AI_REVIEW", "false").lower() in {"1", "true", "yes"}
    if not enabled:
        return {
            "enabled": False,
            "status": "disabled",
            "provider": None,
            "model": None,
            "overall_score": 0,
            "rubric_score": 0,
            "rubric_max": max(1, len(rubric)),
            "strengths": [],
            "improvements": ["AI practice feedback is disabled."],
            "rubric_feedback": [],
            "corrected_answer": "AI practice feedback is disabled.",
        }

    provider_cfg = _load_provider_config(provider_override=provider_override)
    provider = str(provider_cfg.get("provider") or "groq")
    api_key = provider_cfg.get("api_key")
    base_url = provider_cfg.get("base_url")
    model = provider_cfg.get("model")

    if not base_url:
        return {
            "enabled": True,
            "status": "missing_base_url",
            "provider": provider,
            "model": model,
            "overall_score": 0,
            "rubric_score": 0,
            "rubric_max": max(1, len(rubric)),
            "strengths": [],
            "improvements": ["AI provider base URL is missing."],
            "rubric_feedback": [],
            "corrected_answer": "Unable to evaluate because AI provider base URL is missing.",
        }

    if not api_key:
        return {
            "enabled": True,
            "status": "missing_api_key",
            "provider": provider,
            "model": model,
            "overall_score": 0,
            "rubric_score": 0,
            "rubric_max": max(1, len(rubric)),
            "strengths": [],
            "improvements": ["AI API key is missing."],
            "rubric_feedback": [],
            "corrected_answer": "Unable to evaluate because AI API key is missing.",
        }

    prompt_text = (
        "You are a strict Python interview evaluator. Return ONLY JSON with keys: "
        "overall_score (0-100 integer), rubric_score (int), rubric_max (int), strengths (array), improvements (array), "
        "rubric_feedback (array of objects with keys criterion, covered, note), corrected_answer (string). "
        "Score the user's answer against the provided rubric. corrected_answer should be an improved model answer that directly addresses the prompt.\n"
        f"Language: {language}\n"
        f"Topic: {topic or 'general'}\n"
        f"Level: {level or 'general'}\n"
        f"Question title: {question_title}\n"
        f"Prompt: {prompt}\n"
        f"Rubric: {json.dumps(rubric, ensure_ascii=True)}\n"
        f"User answer:\n{user_answer}"
    )

    parsed = _chat_json_with_retry(
        base_url=str(base_url),
        api_key=str(api_key),
        model=str(model),
        prompt=prompt_text,
        required_keys=[
            "overall_score",
            "rubric_score",
            "rubric_max",
            "strengths",
            "improvements",
            "rubric_feedback",
            "corrected_answer",
        ],
        temperature=0.1,
        retries=2,
    )

    if not isinstance(parsed, dict):
        return {
            "enabled": True,
            "status": "invalid_response",
            "provider": provider,
            "model": model,
            "overall_score": 0,
            "rubric_score": 0,
            "rubric_max": max(1, len(rubric)),
            "strengths": [],
            "improvements": ["AI response was invalid."],
            "rubric_feedback": [],
            "corrected_answer": "AI evaluation failed due to invalid response format.",
        }

    rubric_max = int(parsed.get("rubric_max", max(1, len(rubric))))
    rubric_max = max(1, rubric_max)
    rubric_score = int(parsed.get("rubric_score", 0))
    rubric_score = max(0, min(rubric_max, rubric_score))
    overall_score = int(parsed.get("overall_score", round((rubric_score / rubric_max) * 100)))
    overall_score = max(0, min(100, overall_score))

    strengths = [str(item).strip() for item in parsed.get("strengths", []) if str(item).strip()][:8]
    improvements = [str(item).strip() for item in parsed.get("improvements", []) if str(item).strip()][:8]

    raw_rubric_feedback = parsed.get("rubric_feedback", [])
    rubric_feedback: List[Dict[str, Any]] = []
    if isinstance(raw_rubric_feedback, list):
        for item in raw_rubric_feedback[:12]:
            if not isinstance(item, dict):
                continue
            rubric_feedback.append(
                {
                    "criterion": str(item.get("criterion", "")).strip(),
                    "covered": bool(item.get("covered", False)),
                    "note": str(item.get("note", "")).strip(),
                }
            )

    corrected_answer = str(parsed.get("corrected_answer", "")).strip()
    if not corrected_answer:
        corrected_answer = "No corrected answer returned by AI."

    return {
        "enabled": True,
        "status": "ok",
        "provider": provider,
        "model": model,
        "overall_score": overall_score,
        "rubric_score": rubric_score,
        "rubric_max": rubric_max,
        "strengths": strengths,
        "improvements": improvements,
        "rubric_feedback": rubric_feedback,
        "corrected_answer": corrected_answer,
    }


def request_ai_quiz_feedback(
    language: str,
    topic: str,
    level: str,
    question: str,
    options: List[str],
    selected_index: int,
    provider_override: str | None = None,
) -> Dict[str, Any]:
    enabled = os.getenv("ENABLE_AI_REVIEW", "false").lower() in {"1", "true", "yes"}
    if not enabled:
        return {
            "enabled": False,
            "status": "disabled",
            "provider": None,
            "model": None,
            "is_correct": False,
            "confidence": 0.0,
            "explanation": "AI quiz feedback is disabled.",
        }

    provider_cfg = _load_provider_config(provider_override=provider_override)
    provider = str(provider_cfg.get("provider") or "groq")
    api_key = provider_cfg.get("api_key")
    base_url = provider_cfg.get("base_url")
    model = provider_cfg.get("model")

    if not base_url:
        return {
            "enabled": True,
            "status": "missing_base_url",
            "provider": provider,
            "model": model,
            "is_correct": False,
            "confidence": 0.0,
            "explanation": "AI provider base URL is missing.",
        }

    if not api_key:
        return {
            "enabled": True,
            "status": "missing_api_key",
            "provider": provider,
            "model": model,
            "is_correct": False,
            "confidence": 0.0,
            "explanation": "AI API key is missing.",
        }

    letters = ["A", "B", "C", "D"]
    rendered_options = []
    for idx, value in enumerate(options[:4]):
        rendered_options.append(f"{letters[idx]}. {value}")
    selected_letter = letters[selected_index] if 0 <= selected_index < 4 else "?"

    prompt_text = (
        "You are an objective Python MCQ evaluator. Return ONLY JSON with keys: "
        "is_correct (boolean), confidence (0-1 number), explanation (string). "
        "Judge whether the selected option is conceptually correct for the question. "
        "Keep explanation concise and educational.\n"
        f"Language: {language}\n"
        f"Topic: {topic}\n"
        f"Level: {level}\n"
        f"Question: {question}\n"
        f"Options:\n" + "\n".join(rendered_options) + "\n"
        f"Selected option: {selected_letter}. {options[selected_index] if 0 <= selected_index < len(options) else ''}"
    )

    parsed = _chat_json_with_retry(
        base_url=str(base_url),
        api_key=str(api_key),
        model=str(model),
        prompt=prompt_text,
        required_keys=["is_correct", "confidence", "explanation"],
        temperature=0.0,
        retries=2,
    )

    if not isinstance(parsed, dict):
        return {
            "enabled": True,
            "status": "invalid_response",
            "provider": provider,
            "model": model,
            "is_correct": False,
            "confidence": 0.0,
            "explanation": "AI returned an invalid response.",
        }

    confidence = parsed.get("confidence", 0.0)
    if not isinstance(confidence, (int, float)):
        confidence = 0.0

    return {
        "enabled": True,
        "status": "ok",
        "provider": provider,
        "model": model,
        "is_correct": bool(parsed.get("is_correct", False)),
        "confidence": float(max(0.0, min(1.0, confidence))),
        "explanation": str(parsed.get("explanation", "")).strip() or "No explanation provided.",
    }


def request_ai_learning_analytics(
    language: str,
    attempts: List[Dict[str, Any]],
    deterministic_payload: Dict[str, Any],
    provider_override: str | None = None,
) -> Dict[str, Any]:
    enabled = os.getenv("ENABLE_AI_REVIEW", "false").lower() in {"1", "true", "yes"}
    if not enabled:
        return {
            "enabled": False,
            "status": "disabled",
            "provider": None,
            "model": None,
            "summary": "AI learning analytics is disabled.",
            "risks": [],
            "opportunities": [],
            "next_actions": [],
            "study_plan": [],
            "forecast_commentary": "",
        }

    provider_cfg = _load_provider_config(provider_override=provider_override)
    provider = str(provider_cfg.get("provider") or "groq")
    api_key = provider_cfg.get("api_key")
    base_url = provider_cfg.get("base_url")
    model = provider_cfg.get("model")

    if not base_url:
        return {
            "enabled": True,
            "status": "missing_base_url",
            "provider": provider,
            "model": model,
            "summary": "AI analytics skipped because provider base URL is missing.",
            "risks": [],
            "opportunities": [],
            "next_actions": [],
            "study_plan": [],
            "forecast_commentary": "",
        }

    if not api_key:
        return {
            "enabled": True,
            "status": "missing_api_key",
            "provider": provider,
            "model": model,
            "summary": "AI analytics skipped because API key is missing.",
            "risks": [],
            "opportunities": [],
            "next_actions": [],
            "study_plan": [],
            "forecast_commentary": "",
        }

    condensed_attempts = attempts[-60:]
    prompt_text = (
        "You are an analytics strategist for coding practice performance. Return ONLY JSON with keys: "
        "summary (string), risks (array), opportunities (array), next_actions (array), study_plan (array), forecast_commentary (string). "
        "Use deterministic metrics as ground truth and generate practical, non-generic guidance. "
        "Each action must be concrete and measurable.\n"
        f"Primary language: {language}\n"
        f"Deterministic analytics: {json.dumps(deterministic_payload, ensure_ascii=True)}\n"
        f"Recent attempts (max 60): {json.dumps(condensed_attempts, ensure_ascii=True)}"
    )

    parsed = _chat_json_with_retry(
        base_url=str(base_url),
        api_key=str(api_key),
        model=str(model),
        prompt=prompt_text,
        required_keys=["summary", "risks", "opportunities", "next_actions", "study_plan", "forecast_commentary"],
        temperature=0.2,
        retries=2,
    )

    if not isinstance(parsed, dict):
        return {
            "enabled": True,
            "status": "invalid_response",
            "provider": provider,
            "model": model,
            "summary": "AI analytics returned an invalid response.",
            "risks": [],
            "opportunities": [],
            "next_actions": [],
            "study_plan": [],
            "forecast_commentary": "",
        }

    def _as_list(name: str, limit: int = 8) -> List[str]:
        data = parsed.get(name, [])
        if not isinstance(data, list):
            return []
        return [str(item).strip() for item in data if str(item).strip()][:limit]

    return {
        "enabled": True,
        "status": "ok",
        "provider": provider,
        "model": model,
        "summary": str(parsed.get("summary", "")).strip() or "AI analytics completed.",
        "risks": _as_list("risks"),
        "opportunities": _as_list("opportunities"),
        "next_actions": _as_list("next_actions", limit=6),
        "study_plan": _as_list("study_plan", limit=7),
        "forecast_commentary": str(parsed.get("forecast_commentary", "")).strip(),
    }
