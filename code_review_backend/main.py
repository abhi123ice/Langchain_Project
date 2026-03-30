from __future__ import annotations

import ast
import difflib
import keyword
import math
import os
import re
import statistics
import time

try:
    from dotenv import load_dotenv
    load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), "..", ".env"))
except ImportError:
    pass
from dataclasses import dataclass
from typing import Any, Dict, List, Literal, Tuple

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from ai_integration import request_ai_learning_analytics, request_ai_quiz_feedback, request_ai_repair, request_ai_review, request_ai_practice_feedback, run_ai_multistage_review

app = FastAPI(title="AI Code Reviewer", version="1.0.0")
REPORT_SCHEMA_VERSION = "2.0.0"

allowed_origins_raw = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
allowed_origins = [origin.strip() for origin in allowed_origins_raw.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    language: str = "python"
    code: str
    limit: int | None = Field(default=None, ge=1, le=200)
    offset: int = Field(default=0, ge=0)
    sort_by: Literal["severity", "line", "confidence", "title"] = "severity"
    sort_dir: Literal["asc", "desc"] = "desc"
    stable_tiebreak: bool = True
    enable_ai: bool = False
    ai_provider: Literal["groq", "openai", "chatgpt", "gemini", "custom"] | None = None
    ai_providers: List[Literal["groq", "openai", "chatgpt", "gemini", "custom"]] | None = None


class PracticeEvaluateRequest(BaseModel):
    language: str = "python"
    topic: str = "general"
    level: str = "general"
    question_title: str
    prompt: str
    rubric: List[str] = Field(default_factory=list)
    answer: str
    ai_provider: Literal["groq", "openai", "chatgpt", "gemini", "custom"] | None = None


class QuizEvaluateRequest(BaseModel):
    language: str = "python"
    topic: str = "general"
    level: str = "general"
    question: str
    options: List[str]
    selected_index: int = Field(ge=0, le=3)
    ai_provider: Literal["groq", "openai", "chatgpt", "gemini", "custom"] | None = None


class LearningAttempt(BaseModel):
    language: str = "python"
    topic: str = "general"
    percent: float = Field(ge=0, le=100)
    correct: int = Field(ge=0)
    total: int = Field(ge=0)
    timestamp: int | None = None


class QuizAnalyticsRequest(BaseModel):
    attempts: List[LearningAttempt] = Field(default_factory=list)
    language: str | None = None
    enable_ai: bool = False
    ai_provider: Literal["groq", "openai", "chatgpt", "gemini", "custom"] | None = None


class QuizMlInsightsRequest(BaseModel):
    attempts: List[LearningAttempt] = Field(default_factory=list)
    language: str | None = None


class CodeHistoryEntry(BaseModel):
    id: str | None = None
    language: str | None = "python"
    score: float | None = 0.0
    issueCount: int | None = 0
    timestamp: int | None = 0
    aiStatus: str | None = None
    summary: str | None = None
    issueTypes: List[str] = Field(default_factory=list)


class AnalyzeMlPatternsRequest(BaseModel):
    history: List[CodeHistoryEntry] = Field(default_factory=list)
    language: str | None = None


@dataclass
class PipelineContext:
    language: str
    code: str
    code_lines: List[str]
    tree: ast.AST | None
    raw_issues: List[Dict[str, Any]]
    complexity: Dict[str, Dict[str, str]]
    refactored_code: str


def _empty_complexity(reason: str) -> Dict[str, Dict[str, str]]:
    return {
        "time_complexity": {"value": "Unknown", "explanation": reason},
        "space_complexity": {"value": "Unknown", "explanation": reason},
    }


def _severity_from_type(issue_type: str) -> str:
    if issue_type in {"Syntax", "Runtime", "Security"}:
        return "Critical"
    if issue_type in {"Logical", "Performance"}:
        return "High"
    if issue_type in {"Semantic", "Design"}:
        return "Medium"
    return "Low"


def _confidence_from_issue(issue_type: str, error_name: str) -> float:
    type_base = {
        "Syntax": 0.98,
        "Runtime": 0.90,
        "Logical": 0.76,
        "Semantic": 0.70,
        "Performance": 0.72,
        "Security": 0.88,
        "Code Quality": 0.75,
        "Design": 0.68,
    }
    name_adjustment = {
        "SyntaxError": 0.0,
        "NameError": 0.03,
        "TypeError": 0.02,
        "ValueError": 0.01,
        "InfiniteLoop": -0.04,
        "PerformanceIssue": -0.03,
    }
    base = type_base.get(issue_type, 0.65)
    adjusted = base + name_adjustment.get(error_name, 0.0)
    return max(0.5, min(0.99, round(adjusted, 2)))


def _build_correction_detail(item: Dict[str, Any], fallback_snippet: str) -> Dict[str, str]:
    improved = item.get("improved_code", "") or fallback_snippet
    source = str(item.get("source", "deterministic"))
    strategy = "ai-suggested-fix" if source == "ai" else "deterministic-pattern-fix"
    return {
        "strategy": strategy,
        "before": fallback_snippet,
        "after": improved,
        "risk": "low" if item.get("error_name") in {"SyntaxError", "NameError", "TypeError", "ValueError"} else "medium",
    }


def _category_for_error_name(name: str) -> str:
    syntax = {"SyntaxError", "IndentationError", "TabError"}
    runtime = {
        "TypeError", "ZeroDivisionError", "ValueError", "IndexError", "KeyError", "AttributeError",
        "NameError", "UnboundLocalError", "RecursionError", "FileNotFoundError", "ImportError", "ModuleNotFoundError",
    }
    logical = {"InfiniteLoop", "IncorrectCondition", "OffByOneError"}
    semantic = {"SemanticIssue"}
    perf = {"PerformanceIssue"}
    security = {"SecurityIssue"}
    quality = {"CodeQualityIssue", "UnusedVariable", "RedundantCode", "DeadCode"}
    design = {"DesignIssue", "ConcurrencyIssue"}

    if name in syntax:
        return "Syntax"
    if name in runtime:
        return "Runtime"
    if name in logical:
        return "Logical"
    if name in semantic:
        return "Semantic"
    if name in perf:
        return "Performance"
    if name in security:
        return "Security"
    if name in quality:
        return "Code Quality"
    if name in design:
        return "Design"
    return "Code Quality"


def _line(code_lines: List[str], line_no: int) -> str:
    if 1 <= line_no <= len(code_lines):
        return code_lines[line_no - 1].rstrip()
    return ""


def _trend_label(delta: float) -> str:
    if delta >= 8:
        return "strongly improving"
    if delta >= 3:
        return "improving"
    if delta <= -8:
        return "declining"
    if delta <= -3:
        return "slightly declining"
    return "stable"


def _accuracy_band(avg: float) -> str:
    if avg >= 85:
        return "advanced"
    if avg >= 70:
        return "proficient"
    if avg >= 55:
        return "developing"
    return "foundational"


def _safe_accuracy(correct: int, total: int, percent: float) -> float:
    if total > 0:
        return max(0.0, min(1.0, correct / max(total, 1)))
    return max(0.0, min(1.0, percent / 100.0))


def _wilson_lower_bound(accuracy: float, n: int, z: float = 1.96) -> float:
    if n <= 0:
        return 0.0
    denom = 1.0 + (z * z / n)
    center = accuracy + (z * z / (2 * n))
    margin = z * math.sqrt((accuracy * (1 - accuracy) + (z * z / (4 * n))) / n)
    return max(0.0, min(1.0, (center - margin) / denom))


def _linear_regression_slope(values: List[float]) -> float:
    n = len(values)
    if n < 2:
        return 0.0
    sum_x = sum(range(1, n + 1))
    sum_y = sum(values)
    sum_xy = sum((idx + 1) * val for idx, val in enumerate(values))
    sum_xx = sum((idx + 1) ** 2 for idx in range(n))
    denom = (n * sum_xx) - (sum_x ** 2)
    if denom == 0:
        return 0.0
    return ((n * sum_xy) - (sum_x * sum_y)) / denom


def _ml_confidence(attempts_count: int, volatility: float) -> float:
    # More attempts and lower volatility should increase trust in ML signals.
    sample_component = min(0.6, 0.15 * math.log(attempts_count + 1))
    stability_component = max(0.0, 0.4 * (1.0 - min(volatility / 40.0, 1.0)))
    base = 0.2
    return round(max(0.1, min(0.98, base + sample_component + stability_component)), 3)


def _collect_defined_names(tree: ast.AST) -> set[str]:
    defined: set[str] = set()

    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            defined.add(node.id)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            defined.add(node.name)
            for arg in node.args.args + node.args.kwonlyargs:
                defined.add(arg.arg)
            if node.args.vararg:
                defined.add(node.args.vararg.arg)
            if node.args.kwarg:
                defined.add(node.args.kwarg.arg)
        if isinstance(node, ast.ClassDef):
            defined.add(node.name)
        if isinstance(node, ast.Import):
            for alias in node.names:
                defined.add(alias.asname or alias.name.split(".")[0])
        if isinstance(node, ast.ImportFrom):
            for alias in node.names:
                if alias.name == "*":
                    continue
                defined.add(alias.asname or alias.name)
        # Exception handler binding names: `except Exception as e:` defines `e`.
        if isinstance(node, ast.ExceptHandler) and node.name:
            defined.add(node.name)

    return defined


def _detect_issues(code: str) -> List[Dict[str, Any]]:
    code_lines = code.splitlines()
    issues: List[Dict[str, Any]] = []

    try:
        tree = ast.parse(code)
    except SyntaxError as e:
        line = int(e.lineno or 1)
        snippet = _line(code_lines, line)
        issues.append(
            {
                "error_name": "SyntaxError",
                "line": line,
                "title": "Syntax error",
                "description": f"{e.msg}",
                "code_snippet": snippet,
                "fix": "Correct the invalid syntax at this line (colons, brackets, indentation, or expression).",
                "improved_code": snippet,
            }
        )
        return issues

    assigned: Dict[str, int] = {}
    loaded: set[str] = set()
    defined_names = _collect_defined_names(tree)
    dict_like_names: set[str] = set()

    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            assigned[node.id] = getattr(node, "lineno", 1)
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
            loaded.add(node.id)
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Dict):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    dict_like_names.add(target.id)

    # Track functions whose return value is always str() so we can flag str+int misuse.
    str_returning_fns: set[str] = set()
    for fn_node in [n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef)]:
        for sub in ast.walk(fn_node):
            if (
                isinstance(sub, ast.Return)
                and sub.value is not None
                and isinstance(sub.value, ast.Call)
                and isinstance(sub.value.func, ast.Name)
                and sub.value.func.id == "str"
            ):
                str_returning_fns.add(fn_node.name)

    # Variables that are known to hold string values.
    str_assigned_vars: set[str] = set()
    const_assigned_values: Dict[str, Any] = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call):
            call = node.value
            if isinstance(call.func, ast.Name) and call.func.id in str_returning_fns | {"str"}:
                for target in node.targets:
                    if isinstance(target, ast.Name):
                        str_assigned_vars.add(target.id)
        # Also track direct string literal assignments.
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    str_assigned_vars.add(target.id)
        # Track simple constants for attribute/len checks.
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    const_assigned_values[target.id] = node.value.value

    # Placeholder names used in guarded access snippets; do not over-report NameError for these.
    guard_placeholder_names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.If) and isinstance(node.test, ast.Compare):
            cmp = node.test
            for name_node in ast.walk(cmp):
                if isinstance(name_node, ast.Name):
                    guard_placeholder_names.add(name_node.id)
        if isinstance(node, ast.For) and isinstance(node.target, ast.Name):
            guard_placeholder_names.add(node.target.id)

    # Name errors and code quality.
    builtins_names = set(__builtins__.keys()) if isinstance(__builtins__, dict) else set(dir(__builtins__))
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
            n = node.id
            if n in guard_placeholder_names:
                continue
            if n in builtins_names:
                continue
            if n in assigned or n in defined_names:
                continue
            # Basic allow list for common imported modules handled below.
            if n in {"True", "False", "None"}:
                continue
            if keyword.iskeyword(n):
                continue
            issues.append(
                {
                    "error_name": "NameError",
                    "line": getattr(node, "lineno", 1),
                    "title": "Undefined name",
                    "description": f"Name '{n}' may be undefined at runtime.",
                    "code_snippet": _line(code_lines, getattr(node, "lineno", 1)),
                    "fix": f"Define '{n}' before use or correct the variable name.",
                    "improved_code": _line(code_lines, getattr(node, "lineno", 1)),
                }
            )

    for name, line in assigned.items():
        if name not in loaded:
            issues.append(
                {
                    "error_name": "UnusedVariable",
                    "line": line,
                    "title": "Unused variable",
                    "description": f"Variable '{name}' is assigned but never used.",
                    "code_snippet": _line(code_lines, line),
                    "fix": "Remove the variable or use it in logic/output.",
                    "improved_code": "",
                }
            )

    def _previous_non_empty_line_text(line_number: int) -> str:
        idx = line_number - 2
        while idx >= 0:
            candidate = code_lines[idx].strip()
            if candidate:
                return candidate
            idx -= 1
        return ""

    # Line numbers already flagged for ZeroDivisionError by the AST walk (added later) — track and skip.
    _zdiv_ast_lines: set[int] = set()
    for _n in ast.walk(tree):
        if (
            isinstance(_n, ast.BinOp)
            and isinstance(_n.op, ast.Div)
            and isinstance(_n.right, ast.Constant)
            and _n.right.value == 0
        ):
            _zdiv_ast_lines.add(getattr(_n, "lineno", -1))

    # Runtime risk patterns.
    for i, raw in enumerate(code_lines, start=1):
        s = raw.strip()
        if ("/ 0" in s or "/0" in s) and i not in _zdiv_ast_lines:
            issues.append(
                {
                    "error_name": "ZeroDivisionError",
                    "line": i,
                    "title": "Division by zero",
                    "description": "This expression divides by zero and will raise at runtime.",
                    "code_snippet": raw,
                    "fix": "Add denominator validation before division.",
                    "improved_code": "if denominator == 0: raise ValueError('Cannot divide by zero')",
                }
            )
        if "input(" in s:
            # track risky conversion in nearby lines handled below
            pass
        if "eval(" in s or "exec(" in s:
            issues.append(
                {
                    "error_name": "SecurityIssue",
                    "line": i,
                    "title": "Unsafe dynamic execution",
                    "description": "Using eval/exec on dynamic input can lead to code injection.",
                    "code_snippet": raw,
                    "fix": "Replace eval/exec with explicit parsing or whitelisted operations.",
                    "improved_code": "# Replace eval/exec with safe parser/dispatcher",
                }
            )
        if "password" in s.lower() and "=" in s and ("\"" in s or "'" in s):
            issues.append(
                {
                    "error_name": "SecurityIssue",
                    "line": i,
                    "title": "Hardcoded secret",
                    "description": "Hardcoded credential detected.",
                    "code_snippet": raw,
                    "fix": "Move secret to environment variables or a secret manager.",
                    "improved_code": "password = os.getenv('APP_PASSWORD')",
                }
            )
        # Heuristic runtime checks for unchecked index/key access (identifier accessor only).
        generic_access = re.findall(r"\b([A-Za-z_]\w*)\s*\[\s*([A-Za-z_]\w*)\s*\]", s)
        for container_name, accessor_name in generic_access:
            if ".get(" in s:
                continue
            # Skip writes like arr[i] = value; this is not an index read risk.
            if re.match(r"^\s*[A-Za-z_]\w*\s*\[.+\]\s*=", s):
                continue
            # Skip returns; a common safe memoization pattern is guarded on the previous line.
            if s.startswith("return "):
                continue
            prev = _previous_non_empty_line_text(i)
            guarded_by_prev_membership = bool(
                prev and re.search(rf"^if\s+{re.escape(accessor_name)}\s+in\s+{re.escape(container_name)}\s*:", prev)
            )
            guarded_by_prev_bounds = bool(
                prev
                and accessor_name in prev
                and f"len({container_name})" in prev
                and "if" in prev
            )
            if guarded_by_prev_membership or guarded_by_prev_bounds:
                continue
            if any(token in s for token in ["if", "try", "except", "in "]):
                continue
            lower_name = container_name.lower()
            if container_name in dict_like_names or any(hint in lower_name for hint in ["dict", "map", "lookup", "cache", "data"]):
                issues.append(
                    {
                        "error_name": "KeyError",
                        "line": i,
                        "title": "Unchecked dictionary key access",
                        "description": f"Accessing '{container_name}[{accessor_name}]' without key guard may raise KeyError.",
                        "code_snippet": raw,
                        "fix": "Use dict.get(key, default) or check key existence before direct access.",
                        "improved_code": f"value = {container_name}.get({accessor_name}, None)",
                    }
                )
            else:
                issues.append(
                    {
                        "error_name": "IndexError",
                        "line": i,
                        "title": "Unchecked indexed access",
                        "description": f"Accessing '{container_name}[{accessor_name}]' without bounds checks may raise IndexError.",
                        "code_snippet": raw,
                        "fix": "Validate index bounds before indexing into sequences.",
                        "improved_code": f"if 0 <= {accessor_name} < len({container_name}):\n    value = {container_name}[{accessor_name}]",
                    }
                )

        # Detect literal-index/key access: my_list[5], my_dict["b"].
        # Pattern: identifier[integer] or identifier["string"] — not inside a try/if/except guard.
        if not any(token in s for token in ["if ", "try:", "except", "in "]):
            # Integer literal index: foo[5]
            for lit_match in re.finditer(r"\b([A-Za-z_]\w*)\s*\[\s*(\d+)\s*\]", s):
                container_name, idx_lit = lit_match.group(1), lit_match.group(2)
                # Skip writes
                if re.match(r"^\s*[A-Za-z_]\w*\s*\[.+\]\s*=", s):
                    continue
                if s.startswith("return "):
                    continue
                lower_name = container_name.lower()
                if container_name in dict_like_names or any(hint in lower_name for hint in ["dict", "map", "lookup", "cache", "data"]):
                    # Dict with integer key — could be KeyError too, but most common is IndexError for lists
                    pass
                issues.append(
                    {
                        "error_name": "IndexError",
                        "line": i,
                        "title": "Hard-coded index access",
                        "description": f"Accessing '{container_name}[{idx_lit}]' with a literal index may raise IndexError if the sequence is shorter than expected.",
                        "code_snippet": raw,
                        "fix": f"Guard with: if len({container_name}) > {idx_lit}: before accessing.",
                        "improved_code": f"if len({container_name}) > {idx_lit}:\n    value = {container_name}[{idx_lit}]",
                    }
                )
            # String literal key: foo["bar"] or foo['bar']
            for lit_match in re.finditer(r'\b([A-Za-z_]\w*)\s*\[\s*(["\'])([^"\']+)\2\s*\]', s):
                container_name, _q, key_lit = lit_match.group(1), lit_match.group(2), lit_match.group(3)
                if ".get(" in s:
                    continue
                if re.match(r"^\s*[A-Za-z_]\w*\s*\[.+\]\s*=", s):
                    continue
                if s.startswith("return "):
                    continue
                issues.append(
                    {
                        "error_name": "KeyError",
                        "line": i,
                        "title": "Unchecked literal key access",
                        "description": f"Accessing '{container_name}[\"{key_lit}\"]' without a key guard may raise KeyError.",
                        "code_snippet": raw,
                        "fix": f"Use: value = {container_name}.get('{key_lit}', None)",
                        "improved_code": f"value = {container_name}.get('{key_lit}', None)",
                    }
                )

    # Track functions where return uses direct division by a parameter.
    function_division_param_index: Dict[str, int] = {}
    for fn in [n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef)]:
        arg_names = [arg.arg for arg in fn.args.args]
        for node in ast.walk(fn):
            if isinstance(node, ast.Return) and isinstance(node.value, ast.BinOp) and isinstance(node.value.op, ast.Div):
                rhs = node.value.right
                if isinstance(rhs, ast.Name) and rhs.id in arg_names:
                    function_division_param_index[fn.name] = arg_names.index(rhs.id)

    # AST-based runtime/logical checks.
    for node in ast.walk(tree):
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div) and isinstance(node.right, ast.Constant) and node.right.value == 0:
            line = getattr(node, "lineno", 1)
            issues.append(
                {
                    "error_name": "ZeroDivisionError",
                    "line": line,
                    "title": "Division by literal zero",
                    "description": "Division by zero literal will always raise ZeroDivisionError.",
                    "code_snippet": _line(code_lines, line),
                    "fix": "Use a non-zero denominator or guard the operation.",
                    "improved_code": "if denominator == 0:\n    raise ValueError('Cannot divide by zero')",
                }
            )

        if isinstance(node, ast.FunctionDef):
            line = getattr(node, "lineno", 1)
            for arg in node.args.defaults:
                if isinstance(arg, (ast.List, ast.Dict, ast.Set)):
                    issues.append(
                        {
                            "error_name": "DesignIssue",
                            "line": line,
                            "title": "Mutable default argument",
                            "description": "Mutable default values are shared across function calls.",
                            "code_snippet": _line(code_lines, line),
                            "fix": "Use None default and create a new object inside the function.",
                            "improved_code": "def function(arg=None):\n    arg = [] if arg is None else arg",
                        }
                    )

        if isinstance(node, ast.ExceptHandler) and node.type is None:
            line = getattr(node, "lineno", 1)
            issues.append(
                {
                    "error_name": "CodeQualityIssue",
                    "line": line,
                    "title": "Bare except clause",
                    "description": "Bare except hides unexpected failures and makes debugging harder.",
                    "code_snippet": _line(code_lines, line),
                    "fix": "Catch specific exceptions and log contextual details.",
                    "improved_code": "except Exception as exc:\n    logger.exception('operation failed: %s', exc)",
                }
            )

        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
            line = getattr(node, "lineno", 1)
            text = _line(code_lines, line)
            left_op, right_op = node.left, node.right

            # Case 1: known-str variable + int literal  (e.g. product + 2)
            left_is_str_var = isinstance(left_op, ast.Name) and left_op.id in str_assigned_vars
            right_is_int_lit = isinstance(right_op, ast.Constant) and isinstance(right_op.value, int)
            # Case 2: int literal + known-str variable  (e.g. 2 + product)
            left_is_int_lit = isinstance(left_op, ast.Constant) and isinstance(left_op.value, int)
            right_is_str_var = isinstance(right_op, ast.Name) and right_op.id in str_assigned_vars
            # Case 3: str literal directly concatenated with a non-str variable (e.g. "prefix" + count)
            left_is_str_lit = isinstance(left_op, ast.Constant) and isinstance(left_op.value, str)
            right_is_non_str_name = isinstance(right_op, ast.Name) and right_op.id not in str_assigned_vars
            right_is_non_str_lit = isinstance(right_op, ast.Constant) and not isinstance(right_op.value, str)
            left_is_non_str_lit = isinstance(left_op, ast.Constant) and not isinstance(left_op.value, str)
            right_is_str_lit = isinstance(right_op, ast.Constant) and isinstance(right_op.value, str)

            if left_is_str_var and right_is_int_lit:
                var_name = left_op.id
                int_val = right_op.value
                improved = re.sub(
                    rf'\b{re.escape(var_name)}\s*\+\s*{re.escape(str(int_val))}\b',
                    f'int({var_name}) + {int_val}',
                    text,
                )
                issues.append({
                    "error_name": "TypeError",
                    "line": line,
                    "title": "String variable added to integer",
                    "description": f"'{var_name}' holds a string value (from str() conversion) but is being added to integer {int_val}. This raises TypeError at runtime.",
                    "code_snippet": text,
                    "fix": f"Convert to int before addition: int({var_name}) + {int_val}, or cast the integer as str: {var_name} + str({int_val})",
                    "improved_code": improved if improved != text else f"int({var_name}) + {int_val}",
                })
            elif left_is_int_lit and right_is_str_var:
                var_name = right_op.id
                int_val = left_op.value
                improved = re.sub(
                    rf'\b{re.escape(str(int_val))}\s*\+\s*{re.escape(var_name)}\b',
                    f'{int_val} + int({var_name})',
                    text,
                )
                issues.append({
                    "error_name": "TypeError",
                    "line": line,
                    "title": "Integer added to string variable",
                    "description": f"'{var_name}' holds a string value but is being added to integer {int_val}. This raises TypeError at runtime.",
                    "code_snippet": text,
                    "fix": f"Convert to int before addition: {int_val} + int({var_name})",
                    "improved_code": improved if improved != text else f"{int_val} + int({var_name})",
                })
            elif left_is_str_lit and right_is_non_str_name:
                var_name = right_op.id
                improved = re.sub(
                    rf'(?<![\w.])({re.escape(var_name)})(?![\w(])',
                    f'str({var_name})',
                    text,
                    count=1,
                )
                issues.append({
                    "error_name": "TypeError",
                    "line": line,
                    "title": "String literal concatenated with non-string variable",
                    "description": f"Concatenating a string literal with '{var_name}' may raise TypeError if it is not a string.",
                    "code_snippet": text,
                    "fix": f"Convert '{var_name}' to string: str({var_name})",
                    "improved_code": improved if improved != text else f"str({var_name})",
                })
            elif left_is_str_lit and right_is_non_str_lit:
                right_val = repr(right_op.value)
                improved = text.replace(f"+ {right_val}", f"+ str({right_val})")
                issues.append({
                    "error_name": "TypeError",
                    "line": line,
                    "title": "String literal concatenated with non-string literal",
                    "description": "Concatenating a string with a non-string literal raises TypeError.",
                    "code_snippet": text,
                    "fix": f"Convert the non-string literal to string: str({right_val})",
                    "improved_code": improved if improved != text else f"str({right_val})",
                })
            elif right_is_str_lit and left_is_non_str_lit:
                left_val = repr(left_op.value)
                improved = text.replace(f"{left_val} +", f"str({left_val}) +")
                issues.append({
                    "error_name": "TypeError",
                    "line": line,
                    "title": "Non-string literal concatenated with string literal",
                    "description": "Concatenating a non-string literal with a string raises TypeError.",
                    "code_snippet": text,
                    "fix": f"Convert the non-string literal to string: str({left_val})",
                    "improved_code": improved if improved != text else f"str({left_val})",
                })

        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "open":
            parent = None
            # Find parent lazily; this AST is small enough for a scan.
            for candidate in ast.walk(tree):
                for child in ast.iter_child_nodes(candidate):
                    if child is node:
                        parent = candidate
                        break
                if parent is not None:
                    break
            if not isinstance(parent, (ast.With, ast.withitem)):
                line = getattr(node, "lineno", 1)
                issues.append(
                    {
                        "error_name": "CodeQualityIssue",
                        "line": line,
                        "title": "File opened without context manager",
                        "description": "open() should usually be used with 'with' to ensure cleanup.",
                        "code_snippet": _line(code_lines, line),
                        "fix": "Wrap file usage in a with-statement.",
                        "improved_code": "with open(path, 'r', encoding='utf-8') as f:\n    data = f.read()",
                    }
                )

        if isinstance(node, ast.ExceptHandler) and isinstance(node.type, ast.Name) and node.type.id == "Exception":
            body_has_only_pass = len(node.body) == 1 and isinstance(node.body[0], ast.Pass)
            if body_has_only_pass:
                line = getattr(node, "lineno", 1)
                issues.append(
                    {
                        "error_name": "CodeQualityIssue",
                        "line": line,
                        "title": "Exception swallowed silently",
                        "description": "except Exception: pass hides failures and makes incidents hard to debug.",
                        "code_snippet": _line(code_lines, line),
                        "fix": "Log the exception or handle specific exception classes explicitly.",
                        "improved_code": "except Exception as exc:\n    logger.exception('operation failed: %s', exc)",
                    }
                )

        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in {"int", "float"}:
            line = getattr(node, "lineno", 1)
            text = _line(code_lines, line)
            issues.append(
                {
                    "error_name": "ValueError",
                    "line": line,
                    "title": "Risky numeric conversion",
                    "description": f"{node.func.id}() conversion may fail for invalid input.",
                    "code_snippet": text,
                    "fix": "Wrap conversion in try/except and handle invalid values.",
                    "improved_code": "try:\n    num = float(value)\nexcept ValueError:\n    num = None",
                }
            )

        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in function_division_param_index:
            param_index = function_division_param_index[node.func.id]
            if param_index < len(node.args):
                arg = node.args[param_index]
                if isinstance(arg, ast.Constant) and arg.value == 0:
                    line = getattr(node, "lineno", 1)
                    issues.append(
                        {
                            "error_name": "ZeroDivisionError",
                            "line": line,
                            "title": "Call passes zero to divisor parameter",
                            "description": f"Function '{node.func.id}' receives zero for a divisor parameter and may raise ZeroDivisionError.",
                            "code_snippet": _line(code_lines, line),
                            "fix": "Validate argument before function call or add denominator guard in function body.",
                            "improved_code": "if b == 0:\n    raise ValueError('b must be non-zero')",
                        }
                    )

        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "len" and node.args:
            arg0 = node.args[0]
            if isinstance(arg0, ast.Constant) and not isinstance(arg0.value, (str, bytes, list, tuple, dict, set)):
                line = getattr(node, "lineno", 1)
                issues.append(
                    {
                        "error_name": "TypeError",
                        "line": line,
                        "title": "Invalid len() operand",
                        "description": "len() argument is likely non-sized and can raise TypeError.",
                        "code_snippet": _line(code_lines, line),
                        "fix": "Use len() only on sized containers (list, dict, tuple, string, set).",
                        "improved_code": "# Ensure variable is a sized container before calling len()",
                    }
                )
            if isinstance(arg0, ast.Name) and arg0.id in const_assigned_values:
                value = const_assigned_values[arg0.id]
                if not isinstance(value, (str, bytes, list, tuple, dict, set)):
                    line = getattr(node, "lineno", 1)
                    issues.append(
                        {
                            "error_name": "TypeError",
                            "line": line,
                            "title": "Invalid len() operand",
                            "description": f"len() on variable '{arg0.id}' of inferred type '{type(value).__name__}' may raise TypeError.",
                            "code_snippet": _line(code_lines, line),
                            "fix": "Use len() only on sized containers or convert data to a collection first.",
                            "improved_code": "# Ensure variable is a sized container before calling len()",
                        }
                    )

        if isinstance(node, ast.Subscript):
            line = getattr(node, "lineno", 1)
            if isinstance(node.value, (ast.List, ast.Tuple)) and isinstance(node.slice, ast.Constant) and isinstance(node.slice.value, int):
                seq_len = len(node.value.elts)
                idx = int(node.slice.value)
                if idx >= seq_len or idx < -seq_len:
                    issues.append(
                        {
                            "error_name": "IndexError",
                            "line": line,
                            "title": "Out-of-range index on literal sequence",
                            "description": "Sequence index is outside valid bounds and can raise IndexError.",
                            "code_snippet": _line(code_lines, line),
                            "fix": "Validate index bounds before access.",
                            "improved_code": "if 0 <= idx < len(items):\n    value = items[idx]",
                        }
                    )
            if isinstance(node.value, ast.Dict) and isinstance(node.slice, ast.Constant):
                keys = []
                for key in node.value.keys:
                    if isinstance(key, ast.Constant):
                        keys.append(key.value)
                if keys and node.slice.value not in keys:
                    issues.append(
                        {
                            "error_name": "KeyError",
                            "line": line,
                            "title": "Missing key access on literal dict",
                            "description": "Dictionary key does not exist in literal map and can raise KeyError.",
                            "code_snippet": _line(code_lines, line),
                            "fix": "Use dict.get(key, default) or check key existence before access.",
                            "improved_code": "value = data.get(key, default_value)",
                        }
                    )

        if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Constant):
            const_value = node.value.value
            attr = node.attr
            if not hasattr(const_value, attr):
                line = getattr(node, "lineno", 1)
                issues.append(
                    {
                        "error_name": "AttributeError",
                        "line": line,
                        "title": "Invalid attribute access",
                        "description": f"Attribute '{attr}' is not available on literal type '{type(const_value).__name__}'.",
                        "code_snippet": _line(code_lines, line),
                        "fix": "Use valid attributes for the object type or convert to the intended type first.",
                        "improved_code": "# Use a valid attribute or convert object type first",
                    }
                )

        if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name):
            base = node.value.id
            if base in const_assigned_values:
                const_value = const_assigned_values[base]
                attr = node.attr
                if not hasattr(const_value, attr):
                    line = getattr(node, "lineno", 1)
                    issues.append(
                        {
                            "error_name": "AttributeError",
                            "line": line,
                            "title": "Invalid attribute access",
                            "description": f"Attribute '{attr}' is not available on inferred type '{type(const_value).__name__}' for '{base}'.",
                            "code_snippet": _line(code_lines, line),
                            "fix": "Use a valid attribute for the inferred type or convert before attribute access.",
                            "improved_code": "# Use a valid attribute or convert object type first",
                        }
                    )

        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div) and isinstance(node.right, ast.Name):
            line = getattr(node, "lineno", 1)
            denom = node.right.id
            line_text = _line(code_lines, line)
            if " if " not in line_text and "!= 0" not in line_text:
                issues.append(
                    {
                        "error_name": "ZeroDivisionError",
                        "line": line,
                        "title": "Potential division by variable denominator",
                        "description": f"Denominator '{denom}' may become zero at runtime.",
                        "code_snippet": line_text,
                        "fix": f"Guard denominator before division: if {denom} == 0: raise ValueError(...).",
                        "improved_code": f"if {denom} == 0:\n    raise ValueError('Cannot divide by zero')",
                    }
                )

        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
            if isinstance(node.func.value, ast.Name) and node.func.value.id == "os" and node.func.attr == "system":
                line = getattr(node, "lineno", 1)
                issues.append(
                    {
                        "error_name": "SecurityIssue",
                        "line": line,
                        "title": "Potential command injection",
                        "description": "os.system with dynamic input can execute arbitrary shell commands.",
                        "code_snippet": _line(code_lines, line),
                        "fix": "Use subprocess with explicit argument lists and strict input validation.",
                        "improved_code": "subprocess.run(['safe_cmd', arg], check=True)",
                    }
                )

            if isinstance(node.func.value, ast.Name) and node.func.value.id == "random" and node.func.attr == "random":
                line = getattr(node, "lineno", 1)
                issues.append(
                    {
                        "error_name": "SecurityIssue",
                        "line": line,
                        "title": "Insecure random for security-sensitive token",
                        "description": "random.random() is not cryptographically secure for token generation.",
                        "code_snippet": _line(code_lines, line),
                        "fix": "Use secrets.token_urlsafe() or secrets.token_hex() for secure tokens.",
                        "improved_code": "import secrets\ntoken = secrets.token_urlsafe(32)",
                    }
                )

        if isinstance(node, ast.For) and isinstance(node.iter, ast.Call) and isinstance(node.iter.func, ast.Name) and node.iter.func.id == "range":
            args = node.iter.args
            if len(args) == 1 and isinstance(args[0], ast.BinOp) and isinstance(args[0].op, ast.Add):
                left = args[0].left
                right = args[0].right
                is_len_plus_one = isinstance(left, ast.Call) and isinstance(left.func, ast.Name) and left.func.id == "len" and isinstance(right, ast.Constant) and right.value == 1
                if is_len_plus_one:
                    line = getattr(node, "lineno", 1)
                    issues.append(
                        {
                            "error_name": "OffByOneError",
                            "line": line,
                            "title": "Potential off-by-one loop bound",
                            "description": "range(len(x)+1) typically iterates one element beyond valid index range.",
                            "code_snippet": _line(code_lines, line),
                            "fix": "Use range(len(x)) unless inclusive upper bound is explicitly intended.",
                            "improved_code": _line(code_lines, line).replace("+ 1", ""),
                        }
                    )

        if isinstance(node, ast.If) and isinstance(node.test, ast.Constant) and node.test.value is False:
            line = getattr(node, "lineno", 1)
            issues.append(
                {
                    "error_name": "DeadCode",
                    "line": line,
                    "title": "Constant-false branch",
                    "description": "Branch guarded by 'if False' is unreachable dead code.",
                    "code_snippet": _line(code_lines, line),
                    "fix": "Remove dead branch or replace with a real runtime condition.",
                    "improved_code": "# Remove unreachable branch",
                }
            )

        if isinstance(node, ast.While) and isinstance(node.test, ast.Constant) and node.test.value is True:
            has_exit = any(isinstance(n, (ast.Break, ast.Return, ast.Raise)) for n in ast.walk(node))
            if not has_exit:
                line = getattr(node, "lineno", 1)
                issues.append(
                    {
                        "error_name": "InfiniteLoop",
                        "line": line,
                        "title": "Potential infinite loop",
                        "description": "Loop condition is always true without clear termination path.",
                        "code_snippet": _line(code_lines, line),
                        "fix": "Add a terminating condition, break, or counter guard.",
                        "improved_code": "if should_stop: break",
                    }
                )

        if isinstance(node, ast.FunctionDef):
            unreachable_line = None
            hit_terminal = False
            for statement in node.body:
                if hit_terminal:
                    unreachable_line = getattr(statement, "lineno", None)
                    break
                if isinstance(statement, (ast.Return, ast.Raise)):
                    hit_terminal = True
            if unreachable_line:
                issues.append(
                    {
                        "error_name": "DeadCode",
                        "line": unreachable_line,
                        "title": "Unreachable code",
                        "description": "Statement appears after a terminal return/raise in the same block.",
                        "code_snippet": _line(code_lines, unreachable_line),
                        "fix": "Remove unreachable statement or move it before return/raise.",
                        "improved_code": "",
                    }
                )

    # Pattern-level safety checks for risky input + conversion in same assignment chain.
    for i, raw in enumerate(code_lines, start=1):
        s = raw.strip()
        if re.search(r"\b(int|float)\s*\(\s*input\s*\(", s):
            issues.append(
                {
                    "error_name": "ValueError",
                    "line": i,
                    "title": "Direct numeric conversion from input",
                    "description": "Converting user input directly can fail and terminate execution.",
                    "code_snippet": raw,
                    "fix": "Read input first and handle conversion with try/except.",
                    "improved_code": "raw_value = input().strip()\ntry:\n    value = int(raw_value)\nexcept ValueError:\n    value = None",
                }
            )

        # Basic SQL query string assembly with direct input concatenation.
        if "select" in s.lower() and "+" in s and any(tok in s.lower() for tok in ["input", "user", "name", "query"]):
            issues.append(
                {
                    "error_name": "SecurityIssue",
                    "line": i,
                    "title": "Potential SQL injection string concatenation",
                    "description": "Building SQL queries through string concatenation can enable injection.",
                    "code_snippet": raw,
                    "fix": "Use parameterized queries/prepared statements instead of string concatenation.",
                    "improved_code": "cursor.execute('SELECT * FROM users WHERE name = %s', (user,))",
                }
            )

    # Function-level advanced checks.
    for fn in [n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef)]:
        fn_name = fn.name
        arg_names = [arg.arg for arg in fn.args.args if arg.arg not in {"self", "cls"}]
        returns = [n.value for n in ast.walk(fn) if isinstance(n, ast.Return) and n.value is not None]
        # Inconsistent return literal types (semantic mismatch).
        literal_types = {
            type(ret.value).__name__
            for ret in returns
            if isinstance(ret, ast.Constant)
        }
        if len(literal_types) >= 2:
            line = getattr(fn, "lineno", 1)
            issues.append(
                {
                    "error_name": "SemanticIssue",
                    "line": line,
                    "title": "Inconsistent return types",
                    "description": f"Function '{fn_name}' returns multiple incompatible literal types: {sorted(literal_types)}.",
                    "code_snippet": _line(code_lines, line),
                    "fix": "Return a consistent type across all branches or normalize output values.",
                    "improved_code": "# Normalize all return branches to one type",
                }
            )

        # Recursive call without obvious base-condition can overflow recursion depth.
        self_calls = [n for n in ast.walk(fn) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == fn_name]
        has_if = any(isinstance(n, ast.If) for n in ast.walk(fn))
        if self_calls and not has_if:
            line = getattr(fn, "lineno", 1)
            issues.append(
                {
                    "error_name": "RecursionError",
                    "line": line,
                    "title": "Recursive function missing base case",
                    "description": f"Function '{fn_name}' recursively calls itself without an obvious base condition.",
                    "code_snippet": _line(code_lines, line),
                    "fix": "Add a base condition to stop recursion before recursive calls.",
                    "improved_code": "if n <= 0:\n    return base_value",
                }
            )

        # Advisory contract check: base-case numeric logic without explicit negative-input guard.
        if arg_names:
            primary = arg_names[0]
            has_small_base = False
            has_negative_guard = False
            for cond in [n for n in ast.walk(fn) if isinstance(n, ast.If) and isinstance(n.test, ast.Compare)]:
                cmp = cond.test
                if not isinstance(cmp.left, ast.Name) or cmp.left.id != primary or not cmp.comparators:
                    continue
                rhs = cmp.comparators[0]
                if not isinstance(rhs, ast.Constant) or not isinstance(rhs.value, (int, float)):
                    continue
                if rhs.value <= 1 and any(isinstance(op, (ast.LtE, ast.Eq)) for op in cmp.ops):
                    has_small_base = True
                if rhs.value <= 0 and any(isinstance(op, (ast.Lt, ast.LtE)) for op in cmp.ops):
                    has_negative_guard = True

            if has_small_base and not has_negative_guard:
                line = getattr(fn, "lineno", 1)
                issues.append(
                    {
                        "error_name": "ValueError",
                        "type": "Code Quality",
                        "line": line,
                        "title": "Missing negative input guard",
                        "description": f"Function '{fn_name}' handles small base values but does not guard negative '{primary}'.",
                        "code_snippet": _line(code_lines, line),
                        "fix": f"Add: if {primary} < 0: raise ValueError(...)",
                        "improved_code": f"if {primary} < 0:\n    raise ValueError('{fn_name}() requires {primary} >= 0')",
                    }
                )

        # except Exception: pass handled elsewhere; detect local race-like global increments.
        has_global_decl = any(isinstance(n, ast.Global) for n in ast.walk(fn))
        has_global_augassign = any(isinstance(n, ast.AugAssign) and isinstance(n.target, ast.Name) for n in ast.walk(fn))
        if has_global_decl and has_global_augassign:
            line = getattr(fn, "lineno", 1)
            issues.append(
                {
                    "error_name": "ConcurrencyIssue",
                    "line": line,
                    "title": "Shared state update without synchronization",
                    "description": "Global mutable state is updated and may race under concurrent execution.",
                    "code_snippet": _line(code_lines, line),
                    "fix": "Protect shared updates with threading.Lock or use thread-safe data structures.",
                    "improved_code": "with lock:\n    count += 1",
                }
            )

    # Detect built-in shadowing assignments.
    shadowable_builtins = {"list", "dict", "set", "str", "int", "float", "tuple", "max", "min", "sum"}
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id in shadowable_builtins:
                    line = getattr(node, "lineno", 1)
                    issues.append(
                        {
                            "error_name": "CodeQualityIssue",
                            "line": line,
                            "title": "Builtin name shadowed",
                            "description": f"Assignment shadows Python builtin '{target.id}', reducing readability and safety.",
                            "code_snippet": _line(code_lines, line),
                            "fix": f"Rename variable '{target.id}' to a non-builtin identifier.",
                            "improved_code": f"{target.id}_value = ...",
                        }
                    )

    # Detect socket object usage without close().
    socket_var_names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call):
            call = node.value
            if isinstance(call.func, ast.Attribute) and isinstance(call.func.value, ast.Name):
                if call.func.value.id == "socket" and call.func.attr == "socket":
                    for target in node.targets:
                        if isinstance(target, ast.Name):
                            socket_var_names.add(target.id)
    for sock_name in socket_var_names:
        has_close = any(
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Attribute)
            and isinstance(node.func.value, ast.Name)
            and node.func.value.id == sock_name
            and node.func.attr == "close"
            for node in ast.walk(tree)
        )
        if not has_close:
            issues.append(
                {
                    "error_name": "CodeQualityIssue",
                    "line": 1,
                    "title": "Resource may not be closed",
                    "description": f"Socket '{sock_name}' appears to be created without an explicit close().",
                    "code_snippet": "",
                    "fix": "Close socket in finally block or use context-managed wrappers.",
                    "improved_code": f"{sock_name}.close()",
                }
            )

    # Detect repeated string concatenation inside loops.
    for loop in [n for n in ast.walk(tree) if isinstance(n, (ast.For, ast.While))]:
        for node in ast.walk(loop):
            if isinstance(node, ast.AugAssign) and isinstance(node.op, ast.Add) and isinstance(node.target, ast.Name):
                target_name = node.target.id
                if target_name in str_assigned_vars:
                    line = getattr(node, "lineno", 1)
                    issues.append(
                        {
                            "error_name": "PerformanceIssue",
                            "line": line,
                            "title": "String concatenation in loop",
                            "description": "Repeated string concatenation in loops is costly; use list accumulation and ''.join().",
                            "code_snippet": _line(code_lines, line),
                            "fix": "Append pieces to a list and join once after the loop.",
                            "improved_code": "parts.append(piece)\nresult = ''.join(parts)",
                        }
                    )

    # Simple performance signal: nested loops depth.
    max_loop_depth = 0

    def walk(n: ast.AST, depth: int = 0) -> None:
        nonlocal max_loop_depth
        is_loop = isinstance(n, (ast.For, ast.While, ast.AsyncFor))
        nd = depth + 1 if is_loop else depth
        max_loop_depth = max(max_loop_depth, nd)
        for c in ast.iter_child_nodes(n):
            walk(c, nd)

    walk(tree, 0)
    if max_loop_depth >= 3:
        issues.append(
            {
                "error_name": "PerformanceIssue",
                "line": 1,
                "title": "High loop nesting",
                "description": f"Detected nested loop depth {max_loop_depth}, likely O(n^{max_loop_depth}) behavior.",
                "code_snippet": "",
                "fix": "Reduce nested iteration, use hashing/memoization/vectorized operations.",
                "improved_code": "# Use dict/set lookups or precomputed maps",
            }
        )

    # Deduplicate by (type, line, title)
    dedup = {}
    for i in issues:
        key = (i["error_name"], int(i["line"]), i["title"])
        dedup[key] = i
    return list(dedup.values())


def _parse_and_detect(language: str, code: str) -> PipelineContext:
    code_lines = code.splitlines()
    raw_issues = _detect_issues(code)

    try:
        tree = ast.parse(code)
        complexity = _complexity(tree)
    except Exception:
        tree = None
        complexity = _empty_complexity("Syntax parsing failed.")

    return PipelineContext(
        language=language,
        code=code,
        code_lines=code_lines,
        tree=tree,
        raw_issues=raw_issues,
        complexity=complexity,
        refactored_code="",
    )


def _analyze_loop_diagnostics(tree: ast.AST, code_lines: List[str]) -> Dict[str, Any]:
    max_depth = 0
    bottlenecks: List[Dict[str, Any]] = []
    redundant_loops: List[Dict[str, Any]] = []
    inefficient_conditions: List[Dict[str, Any]] = []
    infinite_risks: List[Dict[str, Any]] = []

    parent_map: Dict[ast.AST, ast.AST] = {}
    for parent in ast.walk(tree):
        for child in ast.iter_child_nodes(parent):
            parent_map[child] = parent

    def walk(node: ast.AST, depth: int = 0) -> None:
        nonlocal max_depth
        is_loop = isinstance(node, (ast.For, ast.While, ast.AsyncFor))
        nd = depth + 1 if is_loop else depth
        max_depth = max(max_depth, nd)
        for child in ast.iter_child_nodes(node):
            walk(child, nd)

    walk(tree, 0)

    for node in ast.walk(tree):
        if isinstance(node, (ast.For, ast.While, ast.AsyncFor)):
            line = getattr(node, "lineno", 1)
            if isinstance(parent_map.get(node), (ast.For, ast.While, ast.AsyncFor)):
                bottlenecks.append(
                    {
                        "line": line,
                        "type": "nested_loop",
                        "message": f"Nested loop at line {line} may increase time complexity.",
                    }
                )

            if isinstance(node, ast.For) and isinstance(node.iter, ast.Name):
                parent = parent_map.get(node)
                if isinstance(parent, ast.For) and isinstance(parent.iter, ast.Name) and parent.iter.id == node.iter.id:
                    redundant_loops.append(
                        {
                            "line": line,
                            "message": f"Inner loop re-iterates '{node.iter.id}' and may be redundant.",
                        }
                    )

            if isinstance(node, ast.While):
                if isinstance(node.test, ast.Constant) and node.test.value is True:
                    has_exit = any(isinstance(n, (ast.Break, ast.Return, ast.Raise)) for n in ast.walk(node))
                    if not has_exit:
                        infinite_risks.append(
                            {
                                "line": line,
                                "message": "while True loop has no explicit break/return/raise path.",
                            }
                        )

            if isinstance(node, ast.For):
                for child in ast.walk(node):
                    if isinstance(child, ast.If):
                        cond_text = _line(code_lines, getattr(child, "lineno", line))
                        if cond_text and len(cond_text) > 80:
                            inefficient_conditions.append(
                                {
                                    "line": getattr(child, "lineno", line),
                                    "message": "Complex condition inside loop may be costly; consider precomputing.",
                                }
                            )

    return {
        "loop_depth": max_depth,
        "bottlenecks": bottlenecks[:20],
        "redundant_loops": redundant_loops[:20],
        "inefficient_conditions": inefficient_conditions[:20],
        "infinite_loop_risks": infinite_risks[:20],
    }


def _run_static_analysis(language: str, context: PipelineContext) -> Dict[str, Any]:
    syntax_errors: List[Dict[str, Any]] = []
    lint_findings: List[Dict[str, Any]] = []
    type_findings: List[Dict[str, Any]] = []

    if language.strip().lower() == "python" and context.tree is None:
        syntax_errors.append(
            {
                "line": 1,
                "message": "Syntax parsing failed for provided code.",
                "severity": "Critical",
            }
        )

    for item in context.raw_issues:
        name = str(item.get("error_name", ""))
        line = int(item.get("line", 1))
        message = str(item.get("description", item.get("title", "Issue detected")))

        if name in {"TypeError", "ValueError", "AttributeError"}:
            type_findings.append({"line": line, "message": message, "severity": "High"})
        if name in {"CodeQualityIssue", "UnusedVariable", "DeadCode", "DesignIssue"}:
            lint_findings.append({"line": line, "message": message, "severity": "Medium"})

    quality_checks = {
        "parse_ok": bool(context.tree is not None),
        "has_syntax_failures": bool(syntax_errors),
        "has_lint_findings": bool(lint_findings),
        "has_type_findings": bool(type_findings),
    }

    return {
        "syntax": syntax_errors,
        "lint": lint_findings,
        "type": type_findings,
        "summary": {
            "syntax_count": len(syntax_errors),
            "lint_count": len(lint_findings),
            "type_count": len(type_findings),
            "total_findings": len(syntax_errors) + len(lint_findings) + len(type_findings),
            "quality_checks": quality_checks,
        },
    }


def _runtime_coverage(issues: List[Dict[str, Any]]) -> Dict[str, Any]:
    tracked = {
        "ZeroDivisionError": 0,
        "ValueError": 0,
        "TypeError": 0,
        "IndexError": 0,
        "KeyError": 0,
        "AttributeError": 0,
        "NameError": 0,
        "RecursionError": 0,
        "FileNotFoundError": 0,
        "ImportError": 0,
    }

    for issue in issues:
        name = str(issue.get("error_name", ""))
        if name in tracked:
            tracked[name] += 1

    covered = sum(1 for count in tracked.values() if count > 0)
    return {
        "tracked_exceptions": tracked,
        "covered_exception_types": covered,
        "coverage_ratio": round(covered / max(1, len(tracked)), 3),
        "detected_runtime_risks": [name for name, count in tracked.items() if count > 0],
    }


def _contextualize_issue_fix(
    error_name: str,
    line: int,
    code_snippet: str,
    improved_code: str,
    fix: str,
    code_lines: List[str],
) -> Tuple[str, str]:
    if not code_snippet:
        return improved_code, fix

    if error_name == "ValueError":
        match = re.match(r"^(\s*)([A-Za-z_]\w*)\s*=\s*(int|float)\((.+)\)\s*$", code_snippet)
        if match:
            indent, lhs, caster, rhs = match.groups()
            contextual = "\n".join(
                [
                    f"{indent}try:",
                    f"{indent}    {lhs} = {caster}({rhs.strip()})",
                    f"{indent}except ValueError:",
                    f"{indent}    {lhs} = None",
                ]
            )
            return contextual, "Wrap conversion in try/except and keep the same variable assignment target."

    return improved_code, fix


def _normalize_and_categorize_issues(raw_issues: List[Dict[str, Any]], code_lines: List[str]) -> Tuple[List[Dict[str, Any]], Dict[str, List[Dict[str, Any]]]]:
    issues: List[Dict[str, Any]] = []
    categories: Dict[str, List[Dict[str, Any]]] = {
        "syntax": [],
        "runtime": [],
        "logical": [],
        "semantic": [],
        "performance": [],
        "security": [],
        "code_quality": [],
        "design": [],
    }

    valid_issue_types = {"Syntax", "Runtime", "Logical", "Semantic", "Performance", "Security", "Code Quality", "Design"}

    for idx, item in enumerate(raw_issues, start=1):
        explicit_type = str(item.get("type", "")).strip()
        issue_type = explicit_type if explicit_type in valid_issue_types else _category_for_error_name(item.get("error_name", ""))
        severity = _severity_from_type(issue_type)
        error_name = item.get("error_name", "Issue")

        line = int(item.get("line", 0))
        code_snippet = item.get("code_snippet", "") or _line(code_lines, line)
        improved_code = item.get("improved_code", "")
        issue_fix = item.get("fix", "Apply a minimal safe correction.")
        # Only fall back to code_snippet when the issue actually has a meaningful suggestion;
        # some issues (e.g. UnusedVariable) intentionally leave improved_code empty so the
        # corrector skips rewriting the line.
        _no_suggestion_types = {"UnusedVariable", "InfiniteLoop", "DeadCode"}
        if not improved_code and code_snippet and str(item.get("error_name", "")) not in _no_suggestion_types:
            improved_code = code_snippet

        improved_code, issue_fix = _contextualize_issue_fix(
            str(error_name),
            line,
            code_snippet,
            str(improved_code),
            str(issue_fix),
            code_lines,
        )

        correction = _build_correction_detail(item, code_snippet)
        provided_confidence = item.get("confidence", None)
        confidence = _confidence_from_issue(issue_type, error_name)
        if isinstance(provided_confidence, (float, int)):
            confidence = max(0.5, min(0.99, float(provided_confidence)))
        source = str(item.get("source", "deterministic"))

        normalized = {
            "id": f"ISSUE-{idx:03d}",
            "error_name": error_name,
            "type": issue_type,
            "severity": severity,
            "confidence": confidence,
            "source": source,
            "line": line,
            "title": item.get("title", item.get("error_name", "Issue")),
            "description": item.get("description", ""),
            "code_snippet": code_snippet,
            "fix": issue_fix,
            "improved_code": improved_code,
            "correction": correction,
        }

        issues.append(normalized)
        bucket = issue_type.lower().replace(" ", "_")
        if bucket in categories:
            categories[bucket].append(normalized)

    return issues, categories


def _dedupe_normalized_issues(issues: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], int]:
    deduped: Dict[Tuple[str, int, str], Dict[str, Any]] = {}
    removed = 0
    for issue in issues:
        key = (str(issue.get("type", "")), int(issue.get("line", 0)), str(issue.get("title", "")))
        existing = deduped.get(key)
        if existing is None:
            deduped[key] = issue
            continue
        removed += 1
        # Prefer deterministic issue in tie, else higher confidence.
        existing_is_ai = existing.get("source") == "ai"
        incoming_is_ai = issue.get("source") == "ai"
        if existing_is_ai and not incoming_is_ai:
            deduped[key] = issue
            continue
        if float(issue.get("confidence", 0.0)) > float(existing.get("confidence", 0.0)):
            deduped[key] = issue
    return list(deduped.values()), removed


def _confidence_breakdown(issues: List[Dict[str, Any]]) -> Dict[str, Any]:
    if not issues:
        return {
            "overall_average": 0.0,
            "by_source": {"deterministic": 0.0, "ai": 0.0},
            "high_confidence_count": 0,
        }

    overall_avg = round(sum(float(issue.get("confidence", 0.0)) for issue in issues) / len(issues), 3)
    by_source: Dict[str, List[float]] = {"deterministic": [], "ai": []}
    for issue in issues:
        src = "ai" if issue.get("source") == "ai" else "deterministic"
        by_source[src].append(float(issue.get("confidence", 0.0)))

    source_avg = {
        src: (round(sum(vals) / len(vals), 3) if vals else 0.0)
        for src, vals in by_source.items()
    }
    high_conf_count = sum(1 for issue in issues if float(issue.get("confidence", 0.0)) >= 0.85)

    return {
        "overall_average": overall_avg,
        "by_source": source_avg,
        "high_confidence_count": high_conf_count,
    }


def _categorize_normalized_issues(issues: List[Dict[str, Any]]) -> Dict[str, List[Dict[str, Any]]]:
    categories: Dict[str, List[Dict[str, Any]]] = {
        "syntax": [],
        "runtime": [],
        "logical": [],
        "semantic": [],
        "performance": [],
        "security": [],
        "code_quality": [],
        "design": [],
    }

    for issue in issues:
        bucket = issue.get("type", "Code Quality").lower().replace(" ", "_")
        if bucket in categories:
            categories[bucket].append(issue)

    return categories


def _issue_sort_value(issue: Dict[str, Any], by: str) -> Any:
    severity_rank = {
        "Critical": 4,
        "High": 3,
        "Medium": 2,
        "Low": 1,
    }

    if by == "line":
        return int(issue.get("line", 0))
    if by == "confidence":
        return float(issue.get("confidence", 0.0))
    if by == "title":
        return str(issue.get("title", "")).lower()
    if by == "severity":
        return severity_rank.get(str(issue.get("severity", "Low")), 1)
    return str(issue.get(by, "")).lower()


def _sort_issues(
    issues: List[Dict[str, Any]],
    sort_by: str,
    sort_dir: str,
    stable_tiebreak: bool = True,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, str]]]:
    plan: List[Tuple[str, str]] = [(sort_by, sort_dir)]

    if stable_tiebreak:
        fallback_map: Dict[str, List[Tuple[str, str]]] = {
            "severity": [("line", "asc"), ("confidence", "desc"), ("title", "asc")],
            "line": [("severity", "desc"), ("confidence", "desc"), ("title", "asc")],
            "confidence": [("severity", "desc"), ("line", "asc"), ("title", "asc")],
            "title": [("severity", "desc"), ("line", "asc"), ("confidence", "desc")],
        }
        for fallback in fallback_map.get(sort_by, []):
            if fallback not in plan:
                plan.append(fallback)

    sorted_issues = list(issues)
    for by, direction in reversed(plan):
        sorted_issues = sorted(
            sorted_issues,
            key=lambda issue, criterion=by: _issue_sort_value(issue, criterion),
            reverse=(direction == "desc"),
        )

    sort_plan = [{"by": by, "dir": direction} for by, direction in plan]
    return sorted_issues, sort_plan


def _complexity(tree: ast.AST) -> Dict[str, Dict[str, str]]:
    max_loop_depth = 0
    has_recursion = False
    has_memoized_recursion = False
    has_sorting = False
    comp_depth = 0

    funcs = [n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef)]
    for fn in funcs:
        for deco in fn.decorator_list:
            if isinstance(deco, ast.Name) and deco.id in {"lru_cache", "cache"}:
                has_memoized_recursion = True
            if isinstance(deco, ast.Attribute) and deco.attr in {"lru_cache", "cache"}:
                has_memoized_recursion = True
        for n in ast.walk(fn):
            if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == fn.name:
                has_recursion = True

    for n in ast.walk(tree):
        if isinstance(n, ast.Call):
            if isinstance(n.func, ast.Name) and n.func.id in {"sorted"}:
                has_sorting = True
            if isinstance(n.func, ast.Attribute) and n.func.attr in {"sort"}:
                has_sorting = True
        if isinstance(n, (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
            comp_depth = max(comp_depth, len(n.generators))

    def walk(n: ast.AST, depth: int = 0) -> None:
        nonlocal max_loop_depth
        is_loop = isinstance(n, (ast.For, ast.While, ast.AsyncFor))
        nd = depth + 1 if is_loop else depth
        max_loop_depth = max(max_loop_depth, nd)
        for c in ast.iter_child_nodes(n):
            walk(c, nd)

    walk(tree, 0)
    effective_depth = max(max_loop_depth, comp_depth)

    if has_recursion and has_memoized_recursion:
        time_c = "O(n)"
        time_exp = "Recursive pattern detected with caching, typically linear over distinct states."
    elif has_recursion:
        time_c = "O(2^n)"
        time_exp = "Recursive calls detected; without memoization recursion can grow exponentially."
    elif effective_depth <= 0 and has_sorting:
        time_c = "O(n log n)"
        time_exp = "Sorting operation detected."
    elif effective_depth <= 0:
        time_c = "O(1)"
        time_exp = "No loops/recursion or bulk operations detected in main execution paths."
    elif effective_depth == 1 and has_sorting:
        time_c = "O(n log n)"
        time_exp = "Single-pass logic plus sorting dominates runtime."
    elif effective_depth == 1:
        time_c = "O(n)"
        time_exp = "Single-level iteration over input-sized data."
    elif effective_depth == 2:
        time_c = "O(n^2)"
        time_exp = "Nested loops indicate quadratic scaling."
    else:
        time_c = f"O(n^{effective_depth})"
        time_exp = "Deep loop nesting indicates polynomial growth."

    has_dynamic_containers = any(isinstance(n, (ast.List, ast.Dict, ast.Set, ast.ListComp, ast.SetComp, ast.DictComp)) for n in ast.walk(tree))
    if has_recursion:
        space_c = "O(n)"
        space_exp = "Recursive call stack growth detected."
    elif has_dynamic_containers:
        space_c = "O(n)"
        space_exp = "Dynamic containers/comprehensions are used."
    else:
        space_c = "O(1)"
        space_exp = "No major dynamic container growth detected."

    return {
        "time_complexity": {"value": time_c, "explanation": time_exp},
        "space_complexity": {"value": space_c, "explanation": space_exp},
    }


def _grade(overall: int) -> str:
    if overall >= 90:
        return "A"
    if overall >= 80:
        return "B"
    if overall >= 70:
        return "C"
    if overall >= 60:
        return "D"
    return "F"


def _refactor_minimal(code: str) -> str:
    out = code
    out = out.replace("== done", "== 'done'")
    out = out.replace("sum(number)", "sum(numbers)")
    out = out.replace('print("The average is: " + average)', 'print(f"The average is: {average}")')
    return out


def _build_corrected_code(code: str, issues: List[Dict[str, Any]], ai_result: Dict[str, Any]) -> str:
    ai_corrected = str(ai_result.get("corrected_code", "")).strip()
    if ai_result.get("status") == "ok" and ai_corrected:
        return ai_corrected

    lines = code.splitlines()

    def _recent_assigned_name(before_line: int) -> str | None:
        for idx in range(before_line - 2, -1, -1):
            match = re.match(r"^\s*([A-Za-z_]\w*)\s*=", lines[idx])
            if match:
                return match.group(1)
        return None

    line_replacements: Dict[int, List[str]] = {}
    for issue in issues:
        line_no = int(issue.get("line", 0))
        error_name = str(issue.get("error_name", ""))
        issue_type = str(issue.get("type", ""))
        improved_raw = str(issue.get("improved_code", ""))
        improved = improved_raw if improved_raw else ""
        if line_no <= 0 or line_no > len(lines) or not improved.strip():
            continue

        original_line = lines[line_no - 1]

        # Use safe one-line denominator substitution for literal division-by-zero.
        if error_name == "ZeroDivisionError":
            if re.search(r"/\s*0\b", original_line):
                safe_line = re.sub(r"/\s*0\b", "/ 1", original_line)
                line_replacements.setdefault(line_no, [safe_line])
                continue

        # Prefer context-aware rewrite for int()/float() conversion assignments.
        if error_name == "ValueError":
            match = re.match(r"^(\s*)([A-Za-z_]\w*)\s*=\s*(int|float)\((.+)\)\s*$", original_line)
            if match:
                indent, lhs, caster, rhs = match.groups()
                replacement_lines = [
                    f"{indent}try:",
                    f"{indent}    {lhs} = {caster}({rhs.strip()})",
                    f"{indent}except ValueError:",
                    f"{indent}    {lhs} = None",
                ]
                line_replacements.setdefault(line_no, replacement_lines)
                continue
            call_match = re.match(r"^(\s*)(int|float)\((.+)\)\s*$", original_line)
            if call_match:
                indent, caster, rhs = call_match.groups()
                replacement_lines = [
                    f"{indent}try:",
                    f"{indent}    {caster}({rhs.strip()})",
                    f"{indent}except ValueError:",
                    f"{indent}    pass",
                ]
                line_replacements.setdefault(line_no, replacement_lines)
                continue

        # For NameError on a print() call, comment out the offending line rather than
        # silently substituting a different variable (which is semantically wrong).
        if error_name == "NameError":
            match = re.match(r"^(\s*)print\(([^()]+)\)\s*$", original_line)
            if match:
                indent, name_expr = match.groups()
                unknown_name = name_expr.strip()
                line_replacements.setdefault(
                    line_no,
                    [f"{indent}# NameError: '{unknown_name}' is not defined — fix before printing"],
                )
                continue

        # Skip non-local suggestions that are not safe as direct line replacements.
        if error_name in {"InfiniteLoop", "PerformanceIssue", "SecurityIssue", "DeadCode", "DesignIssue"}:
            continue
        if issue_type in {"Security", "Design"}:
            continue
        if error_name in {"IndexError", "KeyError"}:
            # Only rewrite direct value reads like "value = data[key]".
            read_match = re.match(r"^(\s*)([A-Za-z_]\w*)\s*=\s*([A-Za-z_]\w*)\s*\[\s*([A-Za-z_]\w*)\s*\]\s*$", original_line)
            if not read_match:
                continue
            indent, lhs, container_name, accessor_name = read_match.groups()
            if error_name == "KeyError":
                replacement_lines = [f"{indent}{lhs} = {container_name}.get({accessor_name}, None)"]
            else:
                replacement_lines = [
                    f"{indent}if 0 <= {accessor_name} < len({container_name}):",
                    f"{indent}    {lhs} = {container_name}[{accessor_name}]",
                    f"{indent}else:",
                    f"{indent}    {lhs} = None",
                ]
            line_replacements.setdefault(line_no, replacement_lines)
            continue
        if "break" in improved and "while" not in improved and "for" not in improved:
            continue
        if improved.startswith("#"):
            continue

        replacement_lines = improved.splitlines()
        line_replacements.setdefault(line_no, replacement_lines)

    if not line_replacements:
        return _refactor_minimal(code)

    rebuilt: List[str] = []
    for idx, raw in enumerate(lines, start=1):
        replacement = line_replacements.get(idx)
        if replacement:
            rebuilt.extend(replacement)
        else:
            rebuilt.append(raw)

    candidate = "\n".join(rebuilt)
    return candidate if candidate.strip() else _refactor_minimal(code)


def _derive_suggestions(
    issues: List[Dict[str, Any]],
    complexity: Dict[str, Dict[str, str]],
    ai_recommendations: List[str],
) -> List[str]:
    suggestions: List[str] = []
    suggestions.extend([str(item).strip() for item in ai_recommendations if str(item).strip()])

    types = {str(issue.get("type", "")) for issue in issues}
    names = {str(issue.get("error_name", "")) for issue in issues}
    time_value = str(complexity.get("time_complexity", {}).get("value", ""))

    if "Runtime" in types or {"ValueError", "TypeError", "NameError"} & names:
        suggestions.append("Add explicit input validation and targeted exception handling for runtime-prone paths.")
    if "Security" in types:
        suggestions.append("Remove dynamic execution and hardcoded secrets; rely on whitelisted parsing and environment-managed secrets.")
    if "Performance" in types or time_value.startswith("O(n^") or time_value in {"O(n^2)", "O(n^3)"}:
        suggestions.append("Reduce nested iterations using hash-based lookups, memoization, batching, or precomputed maps.")
    if "Code Quality" in types or "Design" in types:
        suggestions.append("Refactor into smaller pure functions and remove dead/unreachable paths to improve maintainability.")

    suggestions.extend(
        [
            "Add focused unit tests for boundary cases, invalid inputs, and error branches.",
            "Use explicit type-aware transformations at data ingress points.",
        ]
    )

    deduped: List[str] = []
    seen: set[str] = set()
    for text in suggestions:
        key = text.lower()
        if key in seen:
            continue
        seen.add(key)
        deduped.append(text)
    return deduped[:10]


def _fn_first_numeric_param(fn: ast.FunctionDef) -> str | None:
    """Return the first non-self/cls positional parameter name if it looks numeric."""
    for arg in fn.args.args:
        if arg.arg in {"self", "cls"}:
            continue
        ann = arg.annotation
        if ann is None:
            return arg.arg
        if isinstance(ann, ast.Name) and ann.id in {"int", "float", "number"}:
            return arg.arg
    return None


def _fn_has_negative_guard(fn: ast.FunctionDef, param: str) -> bool:
    """Return True if fn contains an explicit `if <param> < 0` / `<= -1` guard."""
    for node in ast.walk(fn):
        if not isinstance(node, ast.If):
            continue
        test = node.test
        if isinstance(test, ast.Compare):
            left = test.left
            if isinstance(left, ast.Name) and left.id == param and test.comparators:
                comp = test.comparators[0]
                if isinstance(comp, ast.Constant) and isinstance(comp.value, (int, float)):
                    if comp.value <= 0 and any(isinstance(op, (ast.Lt, ast.LtE)) for op in test.ops):
                        return True
        # Also detect: if param < 0
        if isinstance(test, ast.Compare):
            left = test.left
            if isinstance(left, ast.Name) and left.id == param:
                for op, comp in zip(test.ops, test.comparators):
                    if isinstance(op, ast.Lt) and isinstance(comp, ast.Constant) and comp.value == 0:
                        return True
    return False


def _fn_has_small_base_case(fn: ast.FunctionDef, param: str) -> bool:
    """Return True if fn has a base case like `if n <= 1` or `if n == 0`."""
    for node in ast.walk(fn):
        if not isinstance(node, ast.If):
            continue
        test = node.test
        if isinstance(test, ast.Compare):
            left = test.left
            if isinstance(left, ast.Name) and left.id == param and test.comparators:
                comp = test.comparators[0]
                if isinstance(comp, ast.Constant) and isinstance(comp.value, (int, float)):
                    if comp.value <= 1 and any(isinstance(op, (ast.LtE, ast.Eq)) for op in test.ops):
                        return True
    return False


def _derive_edge_case_warnings(
    language: str,
    tree: ast.AST | None,
    issues: List[Dict[str, Any]],
    complexity: Dict[str, Dict[str, str]],
) -> List[Dict[str, str]]:
    warnings: List[Dict[str, str]] = []
    if language.strip().lower() != "python" or tree is None:
        return warnings

    issue_names = {str(item.get("error_name", "")) for item in issues}

    for fn in [n for n in ast.walk(tree) if isinstance(n, ast.FunctionDef)]:
        param = _fn_first_numeric_param(fn)
        if param is None:
            continue

        # Proactive: any function with a small-value base case but no negative guard.
        if _fn_has_small_base_case(fn, param) and not _fn_has_negative_guard(fn, param):
            warnings.append(
                {
                    "case": "Negative Input",
                    "issue": f"Function '{fn.name}' has a base case for small values but no guard against negative '{param}'.",
                    "fix": f"Add: if {param} < 0: raise ValueError(f\"{{fn.name}}() requires {param} >= 0, got {{{param}}}\")",
                    "fn_name": fn.name,
                    "param": param,
                }
            )

        # Recursive functions without RecursionError guard.
        has_self_call = any(
            isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == fn.name
            for node in ast.walk(fn)
        )
        if has_self_call and "RecursionError" not in issue_names:
            warnings.append(
                {
                    "case": "Large Input Depth",
                    "issue": f"Recursive function '{fn.name}' may hit Python's default recursion limit for large inputs.",
                    "fix": "Consider iterative/tabulation fallback for large values or add sys.setrecursionlimit with a document note.",
                    "fn_name": fn.name,
                    "param": param,
                }
            )

    time_value = str(complexity.get("time_complexity", {}).get("value", ""))
    if time_value in {"O(n^2)", "O(n^3)"} or time_value.startswith("O(n^"):
        warnings.append(
            {
                "case": "Scalability",
                "issue": f"Estimated time complexity is {time_value}, which may degrade significantly for large inputs.",
                "fix": "Profile hot paths and reduce nested scans with precomputed maps or memoization.",
            }
        )

    deduped: List[Dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for item in warnings:
        key = (item.get("case", ""), item.get("fn_name", item.get("issue", "")))
        if key in seen:
            continue
        seen.add(key)
        deduped.append(item)
    return deduped[:8]


def _apply_edge_case_fixes(
    language: str,
    code: str,
    warnings: List[Dict[str, str]],
) -> str:
    """Inject proactive guards into corrected code based on edge-case warnings."""
    if language.strip().lower() != "python" or not code.strip() or not warnings:
        return code

    # Parse the candidate corrected code.
    try:
        patched_tree = ast.parse(code)
    except SyntaxError:
        return code  # Don't touch if already broken.

    # Build fn_name -> body first-line number in corrected code.
    fn_body_start: Dict[str, int] = {}
    fn_param_name: Dict[str, str] = {}
    for fn in ast.walk(patched_tree):
        if isinstance(fn, ast.FunctionDef) and fn.body:
            fn_body_start[fn.name] = fn.body[0].lineno
            p = _fn_first_numeric_param(fn)
            if p:
                fn_param_name[fn.name] = p

    lines = code.splitlines()
    insertions: Dict[int, List[str]] = {}  # line_no (1-based) -> lines to insert BEFORE

    for warning in warnings:
        if warning.get("case") != "Negative Input":
            continue

        fn_name = warning.get("fn_name", "")
        if not fn_name or fn_name not in fn_body_start:
            continue

        # Skip if the corrected code already has a negative guard for this function.
        fn_node = next(
            (n for n in ast.walk(patched_tree) if isinstance(n, ast.FunctionDef) and n.name == fn_name),
            None,
        )
        if fn_node is None:
            continue
        param = fn_param_name.get(fn_name, warning.get("param", "n"))
        if _fn_has_negative_guard(fn_node, param):
            continue

        body_start = fn_body_start[fn_name]
        if body_start < 1 or body_start > len(lines):
            continue

        # Detect indentation from the body's first line.
        body_line = lines[body_start - 1]
        indent = body_line[: len(body_line) - len(body_line.lstrip())]

        guard = [
            f"{indent}if {param} < 0:",
            f'{indent}    raise ValueError(f"{fn_name}() requires {param} >= 0, got {{{param}}}")',
        ]
        insertions.setdefault(body_start, guard)

    if not insertions:
        return code

    rebuilt: List[str] = []
    for idx, raw in enumerate(lines, start=1):
        pre_insert = insertions.get(idx)
        if pre_insert:
            rebuilt.extend(pre_insert)
        rebuilt.append(raw)

    candidate = "\n".join(rebuilt)
    # Validate the patched output before returning.
    try:
        ast.parse(candidate)
        return candidate
    except SyntaxError:
        return code  # Revert if injection broke syntax.


def _validate_corrected_code(language: str, code: str) -> Dict[str, Any]:
    if language.strip().lower() != "python":
        return {
            "is_valid": bool(code.strip()),
            "error": "",
            "checked": False,
            "note": "Validation currently implemented for python only.",
        }

    try:
        ast.parse(code)
        return {
            "is_valid": True,
            "error": "",
            "checked": True,
            "note": "AST parse succeeded.",
        }
    except SyntaxError as exc:
        return {
            "is_valid": False,
            "error": f"{exc.msg} (line {exc.lineno})",
            "checked": True,
            "note": "AST parse failed.",
        }


def _compute_score(issues: List[Dict[str, Any]], complexity: Dict[str, Dict[str, str]], categories: Dict[str, List[Dict[str, Any]]]) -> Dict[str, int | str]:
    critical = sum(1 for issue in issues if issue["severity"] == "Critical")
    high = sum(1 for issue in issues if issue["severity"] == "High")
    medium = sum(1 for issue in issues if issue["severity"] == "Medium")

    readability = max(0, 25 - min(15, len(issues)))
    maintainability = max(0, 25 - min(15, medium + high + critical))
    performance = max(
        0,
        25
        - (
            10
            if complexity["time_complexity"]["value"].startswith("O(n^")
            else 4
            if "O(n)" in complexity["time_complexity"]["value"]
            else 0
        ),
    )
    security = max(0, 25 - min(20, len(categories["security"]) * 6))
    overall = readability + maintainability + performance + security

    return {
        "readability": readability,
        "maintainability": maintainability,
        "performance": performance,
        "security": security,
        "overall": overall,
        "grade": _grade(overall),
    }


def _build_ui_payload(
    issues: List[Dict[str, Any]],
    score: Dict[str, int | str],
    complexity: Dict[str, Dict[str, str]],
    categories: Dict[str, List[Dict[str, Any]]],
    total_issues: int,
) -> Dict[str, Any]:
    critical = sum(1 for issue in issues if issue["severity"] == "Critical")
    high = sum(1 for issue in issues if issue["severity"] == "High")
    overall = int(score["overall"])

    issue_distribution = {
        "syntax": len(categories["syntax"]),
        "runtime": len(categories["runtime"]),
        "logical": len(categories["logical"]),
        "semantic": len(categories["semantic"]),
        "performance": len(categories["performance"]),
        "security": len(categories["security"]),
        "code_quality": len(categories["code_quality"]),
        "design": len(categories["design"]),
    }

    return {
        "badges": [
            {"label": "Critical" if critical else "Stable", "color": "red" if critical else "green"},
            {"label": f"High: {high}", "color": "orange" if high else "blue"},
            {"label": f"Score: {overall}", "color": "green" if overall >= 80 else "yellow"},
        ],
        "charts": {
            "issue_distribution": issue_distribution,
            "score_breakdown": {
                "readability": int(score["readability"]),
                "maintainability": int(score["maintainability"]),
                "performance": int(score["performance"]),
                "security": int(score["security"]),
                "overall": overall,
            },
        },
        "summary_cards": [
            {"title": "Total Issues", "value": str(total_issues), "icon": "bug"},
            {"title": "Critical Issues", "value": str(critical), "icon": "alert-triangle"},
            {"title": "Score", "value": str(overall), "icon": "gauge"},
            {
                "title": "Complexity",
                "value": f"{complexity['time_complexity']['value']} / {complexity['space_complexity']['value']}",
                "icon": "activity",
            },
        ],
    }


def _pick_best_ai_result(
    language: str,
    original_code: str,
    deterministic_issues: List[Dict[str, Any]],
    candidates: List[Dict[str, Any]],
) -> Dict[str, Any]:
    if not candidates:
        return {
            "enabled": True,
            "status": "invalid_response",
            "provider": None,
            "model": None,
            "issues": [],
            "summary": "No AI candidates produced.",
            "analysis_sections": {
                "root_cause_analysis": "No AI candidates produced.",
                "optimization_analysis": "No optimization analysis available.",
                "security_analysis": "No security analysis available.",
                "refactoring_rationale": "No refactoring rationale available.",
            },
            "recommendations": [],
            "corrected_code": original_code,
            "comparison": {},
            "summary_structured": {},
            "stage_outputs": {},
            "issues": [],
        }

    def _candidate_score(candidate: Dict[str, Any]) -> Tuple[float, bool, bool, int, int]:
        status_ok = str(candidate.get("status", "")) == "ok"
        corrected = str(candidate.get("corrected_code", "") or "")
        validation = _validate_corrected_code(language, corrected)
        is_valid = bool(validation.get("is_valid", False)) if validation.get("checked", False) else False
        changed = int(candidate.get("comparison", {}).get("changed_lines", 0) or 0)
        ai_issue_count = len(candidate.get("issues", []))

        score = 0.0
        if status_ok:
            score += 100.0
        if is_valid:
            score += 60.0
        if corrected.strip() and corrected.strip() != original_code.strip():
            score += 20.0
        score += min(20.0, float(max(0, changed)))
        score += min(15.0, float(ai_issue_count))
        if deterministic_issues and corrected.strip() == original_code.strip():
            score -= 15.0

        # Tuple order gives deterministic tie-breaks:
        # score, valid, status_ok, changed_lines, ai_issue_count
        return score, is_valid, status_ok, changed, ai_issue_count

    ranked = sorted(candidates, key=_candidate_score, reverse=True)
    best = dict(ranked[0])
    best["ensemble"] = {
        "enabled": True,
        "providers_tried": [str(c.get("provider") or "") for c in candidates],
        "candidate_count": len(candidates),
        "selected_provider": best.get("provider"),
        "selected_model": best.get("model"),
    }
    return best


def _build_report(
    language: str,
    code: str,
    limit: int | None = None,
    offset: int = 0,
    sort_by: str = "severity",
    sort_dir: str = "desc",
    stable_tiebreak: bool = True,
    enable_ai: bool = False,
    ai_provider: str | None = None,
    ai_providers: List[str] | None = None,
) -> Dict[str, Any]:
    started = time.perf_counter()
    context = _parse_and_detect(language, code)
    loop_diagnostics = _analyze_loop_diagnostics(context.tree, context.code_lines) if context.tree else {
        "loop_depth": 0,
        "bottlenecks": [],
        "redundant_loops": [],
        "inefficient_conditions": [],
        "infinite_loop_risks": [],
    }
    static_analysis = _run_static_analysis(language, context)
    context.refactored_code = _refactor_minimal(code)
    repair_meta: Dict[str, Any] = {
        "attempted": False,
        "status": "not_needed",
        "notes": "",
        "final_valid": True,
        "final_error": "",
    }

    ai_result = {
        "enabled": False,
        "status": "disabled",
        "provider": None,
        "model": None,
        "issues": [],
        "summary": "AI review disabled.",
        "analysis_sections": {
            "root_cause_analysis": "AI review disabled.",
            "optimization_analysis": "No optimization analysis available.",
            "security_analysis": "No security analysis available.",
            "refactoring_rationale": "No refactoring rationale available.",
        },
        "recommendations": [],
    }
    raw_issues = list(context.raw_issues)
    if enable_ai:
        requested_providers: List[str] = []
        if ai_providers:
            seen: set[str] = set()
            for item in ai_providers:
                normalized = str(item or "").strip().lower()
                if normalized in {"groq", "openai", "chatgpt", "gemini", "custom"} and normalized not in seen:
                    seen.add(normalized)
                    requested_providers.append(normalized)
        elif ai_provider:
            requested_providers = [str(ai_provider).strip().lower()]

        if requested_providers:
            ai_candidates: List[Dict[str, Any]] = []
            for provider_name in requested_providers:
                candidate = run_ai_multistage_review(
                    context.language,
                    context.code,
                    context.raw_issues,
                    context.complexity,
                    provider_override=provider_name,
                )
                ai_candidates.append(candidate)
            ai_result = _pick_best_ai_result(
                context.language,
                context.code,
                context.raw_issues,
                ai_candidates,
            )
        else:
            ai_result = run_ai_multistage_review(
                context.language,
                context.code,
                context.raw_issues,
                context.complexity,
                provider_override=ai_provider,
            )

        raw_issues.extend(ai_result.get("issues", []))

    normalized_issues, _ = _normalize_and_categorize_issues(raw_issues, context.code_lines)
    pre_dedupe_count = len(normalized_issues)
    all_issues, dedupe_removed = _dedupe_normalized_issues(normalized_issues)
    runtime_analysis = _runtime_coverage(all_issues)
    edge_case_warnings = _derive_edge_case_warnings(context.language, context.tree, all_issues, context.complexity)
    all_categories = _categorize_normalized_issues(all_issues)
    score = _compute_score(all_issues, context.complexity, all_categories)
    confidence_meta = _confidence_breakdown(all_issues)
    context.refactored_code = _build_corrected_code(context.code, all_issues, ai_result)
    # Proactively inject edge-case fixes (e.g. negative input guards) into corrected code.
    context.refactored_code = _apply_edge_case_fixes(context.language, context.refactored_code, edge_case_warnings)
    derived_suggestions = _derive_suggestions(all_issues, context.complexity, ai_result.get("recommendations", []))

    validation = _validate_corrected_code(context.language, context.refactored_code)
    repair_meta["final_valid"] = bool(validation.get("is_valid", True))
    repair_meta["final_error"] = str(validation.get("error", ""))

    # Keep deterministic output safe: if non-AI correction became invalid, revert to original code.
    if (
        not enable_ai
        and validation.get("checked") is True
        and not validation.get("is_valid", True)
    ):
        context.refactored_code = context.code
        validation = _validate_corrected_code(context.language, context.refactored_code)
        repair_meta["final_valid"] = bool(validation.get("is_valid", True))
        repair_meta["final_error"] = str(validation.get("error", ""))

    if (
        enable_ai
        and ai_result.get("status") == "ok"
        and validation.get("checked") is True
        and not validation.get("is_valid", True)
    ):
        repair_meta["attempted"] = True
        repair_result = request_ai_repair(
            context.language,
            context.code,
            context.refactored_code,
            all_issues,
            provider_override=str(ai_result.get("provider") or ai_provider or ""),
        )
        repair_meta["status"] = str(repair_result.get("status", "unknown"))
        repair_meta["notes"] = str(repair_result.get("repair_notes", ""))

        repaired_candidate = str(repair_result.get("repaired_code", "")).strip()
        if repaired_candidate:
            repaired_validation = _validate_corrected_code(context.language, repaired_candidate)
            if repaired_validation.get("is_valid", False):
                context.refactored_code = repaired_candidate
                ai_result["corrected_code"] = repaired_candidate
                repair_meta["final_valid"] = True
                repair_meta["final_error"] = ""
            else:
                repair_meta["final_valid"] = False
                repair_meta["final_error"] = str(repaired_validation.get("error", ""))

    sorted_issues, sort_plan = _sort_issues(
        all_issues,
        sort_by=sort_by,
        sort_dir=sort_dir,
        stable_tiebreak=stable_tiebreak,
    )

    total_issues = len(sorted_issues)
    safe_offset = max(0, offset)
    safe_limit = total_issues if limit is None else max(1, min(200, limit))
    paged_issues = sorted_issues[safe_offset:safe_offset + safe_limit]
    paged_categories = _categorize_normalized_issues(paged_issues)
    ui_payload = _build_ui_payload(paged_issues, score, context.complexity, paged_categories, total_issues)

    analysis_time = f"{(time.perf_counter() - started):.3f}s"
    optimized_code = ai_result.get("corrected_code", context.refactored_code) or context.refactored_code
    diff_preview = ai_result.get("comparison", {}).get("diff_preview")
    if not isinstance(diff_preview, list) or not diff_preview:
        diff_preview = list(
            difflib.unified_diff(
                context.code.splitlines(),
                str(optimized_code).splitlines(),
                fromfile="original.py",
                tofile="optimized.py",
                lineterm="",
            )
        )[:120]

    execution_flow = [
        "Stage 1: Parsed code and ran static analysis checks.",
        f"Stage 2: Detected {len(all_issues)} normalized issues.",
        f"Stage 2a: Runtime risk coverage includes {runtime_analysis.get('covered_exception_types', 0)} tracked exception classes.",
        "Stage 3: Generated corrected/optimized code candidates.",
        "Stage 4: Estimated time and space complexity.",
        "Stage 5: Compared original and corrected code via diff.",
        "Stage 6: Produced structured summary and recommendations.",
    ]

    learning_insights = [
        "Guard arithmetic operations where denominator may become zero.",
        "Validate external input before numeric conversion or indexing.",
        "Track loop depth and avoid redundant nested scans for scalability.",
        "Prefer dictionary .get() and explicit key checks before direct map access.",
        "Treat static and runtime findings as complementary signals during remediation.",
    ]

    if total_issues == 0 and edge_case_warnings:
        overview_summary = f"No concrete errors detected, but {len(edge_case_warnings)} edge-case warnings were identified for robustness."
    else:
        overview_summary = f"Detected {total_issues} issues across runtime, logic, quality, and design dimensions."

    return {
        "schema_version": REPORT_SCHEMA_VERSION,
        "overview": {
            "purpose": f"Review and improve {context.language} code quality, correctness, performance, and security.",
            "summary": overview_summary,
            "paradigm": "Static analysis + rule-based engineering review",
            "pipeline": [
                "parse",
                "detect",
                "normalize",
                "score",
                "assemble",
            ],
            "components": [
                "Parser stage",
                "Detector stage",
                "Normalizer stage",
                "Scoring stage",
                "Report assembler",
            ],
        },
        "pipeline_metadata": {
            "version": "1.1.0",
            "schema_version": REPORT_SCHEMA_VERSION,
            "detectors": ["syntax", "runtime", "logic", "security", "complexity", "quality", "design"],
            "stages": [
                "static_analysis",
                "error_explanation",
                "correction_optimization",
                "complexity_analysis",
                "code_comparison",
                "summary_generation",
            ],
            "fix_mode": "deterministic+ai" if ai_result.get("status") == "ok" else "deterministic",
            "sort": {
                "by": sort_by,
                "dir": sort_dir,
                "stable_tiebreak": stable_tiebreak,
                "plan": sort_plan,
            },
        },
        "ai_review": {
            "enabled": bool(enable_ai),
            "status": ai_result.get("status", "disabled"),
            "provider": ai_result.get("provider"),
            "model": ai_result.get("model"),
            "ensemble": ai_result.get("ensemble", {"enabled": False}),
            "summary": ai_result.get("summary", "AI review disabled."),
            "analysis_sections": ai_result.get("analysis_sections", {}),
            "recommendations": ai_result.get("recommendations", []),
            "corrected_code": ai_result.get("corrected_code", context.refactored_code),
            "comparison": ai_result.get("comparison", {}),
            "summary_structured": ai_result.get("summary_structured", {}),
            "ai_issue_count": len(ai_result.get("issues", [])),
            "merge": {
                "pre_dedupe_issue_count": pre_dedupe_count,
                "dedupe_removed": dedupe_removed,
                "final_issue_count": len(all_issues),
            },
            "confidence_breakdown": confidence_meta,
            "stage_outputs": ai_result.get("stage_outputs", {}),
            "corrected_code_validation": {
                "checked": bool(validation.get("checked", False)),
                "is_valid": bool(repair_meta.get("final_valid", True)),
                "error": str(repair_meta.get("final_error", "")),
                "repair": repair_meta,
            },
        },
        "metrics": {
            "time_complexity": context.complexity["time_complexity"],
            "space_complexity": context.complexity["space_complexity"],
            "loop_depth": loop_diagnostics.get("loop_depth", 0),
            "analysis_time": analysis_time,
        },
        "static_analysis": static_analysis,
        "runtime_analysis": runtime_analysis,
        "performance_analysis": loop_diagnostics,
        "optimized_code": optimized_code,
        "diff_view": diff_preview,
        "execution_flow": execution_flow,
        "key_learning_insights": learning_insights,
        "issues": paged_issues,
        "categorized_issues": paged_categories,
        "pagination": {
            "total": total_issues,
            "returned": len(paged_issues),
            "offset": safe_offset,
            "limit": safe_limit,
            "has_next": (safe_offset + len(paged_issues)) < total_issues,
        },
        "score": score,
        "highlights": {
            "strengths": [
                "Structured issue detection with line-level snippets",
                "Pipeline stages are explicitly separated",
                "Complexity estimation included",
                "UI-ready issue and chart payload",
            ],
            "critical_issues": [f"Line {i['line']}: {i['title']}" for i in all_issues if i["severity"] == "Critical"],
            "quick_fixes": [i["fix"] for i in all_issues[:5]],
        },
        "edge_cases": edge_case_warnings,
        "edge_case_warnings": edge_case_warnings,
        "refactored_code": context.refactored_code,
        "suggestions": [
            *derived_suggestions,
        ],
        "ui": ui_payload,
        "pdf": {
            "title": "AI Code Review Report",
            "sections": ["Overview", "Issues", "Metrics", "Score", "Refactored Code", "Suggestions"],
        },
    }


@app.get("/health")
def health() -> Dict[str, Any]:
    return {"status": "ok", "service": "AI Code Reviewer"}


@app.post("/analyze")
def analyze(payload: AnalyzeRequest) -> Dict[str, Any]:
    code = payload.code or ""
    if not code.strip():
        raise HTTPException(status_code=400, detail="Code cannot be empty")
    return _build_report(
        payload.language,
        code,
        limit=payload.limit,
        offset=payload.offset,
        sort_by=payload.sort_by,
        sort_dir=payload.sort_dir,
        stable_tiebreak=payload.stable_tiebreak,
        enable_ai=payload.enable_ai,
        ai_provider=payload.ai_provider,
        ai_providers=payload.ai_providers,
    )


@app.post("/practice/evaluate")
def practice_evaluate(payload: PracticeEvaluateRequest) -> Dict[str, Any]:
    prompt = payload.prompt or ""
    answer = payload.answer or ""
    if not prompt.strip():
        raise HTTPException(status_code=400, detail="Practice prompt cannot be empty")
    if not answer.strip():
        raise HTTPException(status_code=400, detail="Answer cannot be empty")

    return request_ai_practice_feedback(
        language=payload.language,
        question_title=payload.question_title,
        prompt=prompt,
        rubric=payload.rubric,
        user_answer=answer,
        topic=payload.topic,
        level=payload.level,
        provider_override=payload.ai_provider,
    )


@app.post("/quiz/evaluate")
def quiz_evaluate(payload: QuizEvaluateRequest) -> Dict[str, Any]:
    if not payload.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty")
    if not isinstance(payload.options, list) or len(payload.options) != 4:
        raise HTTPException(status_code=400, detail="Quiz options must have exactly 4 items")

    return request_ai_quiz_feedback(
        language=payload.language,
        topic=payload.topic,
        level=payload.level,
        question=payload.question,
        options=[str(item) for item in payload.options],
        selected_index=payload.selected_index,
        provider_override=payload.ai_provider,
    )


@app.post("/quiz/analytics")
def quiz_analytics(payload: QuizAnalyticsRequest) -> Dict[str, Any]:
    attempts = payload.attempts or []
    if len(attempts) < 1:
        raise HTTPException(status_code=400, detail="At least 1 quiz attempt is required for analytics")

    selected_language = (payload.language or "").strip().lower()
    normalized: List[Dict[str, Any]] = []
    for item in attempts:
        language = str(item.language or "python").strip().lower()
        topic = str(item.topic or "general").strip().lower()
        if selected_language and language != selected_language:
            continue

        total = int(item.total)
        correct = int(item.correct)
        if total <= 0:
            score = float(item.percent)
        else:
            score = round((correct / max(total, 1)) * 100.0, 2)

        normalized.append(
            {
                "language": language,
                "topic": topic,
                "score": max(0.0, min(100.0, score)),
                "timestamp": int(item.timestamp or 0),
            }
        )

    if len(normalized) < 1:
        raise HTTPException(status_code=400, detail="Not enough attempts for selected language analytics")

    normalized.sort(key=lambda x: x["timestamp"])
    scores = [float(x["score"]) for x in normalized]

    overall_avg = round(sum(scores) / len(scores), 2)
    recent_window = scores[-5:]
    prev_window = scores[-10:-5] if len(scores) >= 10 else scores[:-5]
    recent_avg = round(sum(recent_window) / len(recent_window), 2)
    prev_avg = round(sum(prev_window) / len(prev_window), 2) if prev_window else recent_avg
    trend_delta = round(recent_avg - prev_avg, 2)
    trend = _trend_label(trend_delta)

    score_std = round(statistics.pstdev(scores), 2) if len(scores) > 1 else 0.0

    topic_rollup: Dict[Tuple[str, str], List[float]] = {}
    for row in normalized:
        key = (row["language"], row["topic"])
        topic_rollup.setdefault(key, []).append(row["score"])

    topic_summary: List[Dict[str, Any]] = []
    for (language, topic), vals in topic_rollup.items():
        topic_summary.append(
            {
                "language": language,
                "topic": topic,
                "attempts": len(vals),
                "avg_percent": round(sum(vals) / len(vals), 2),
            }
        )

    topic_summary.sort(key=lambda x: x["avg_percent"], reverse=True)
    strengths = topic_summary[:3]
    focus_topics = sorted(topic_summary, key=lambda x: x["avg_percent"])[:3]

    actions: List[str] = []
    for item in focus_topics:
        actions.append(
            f"Focus {item['language']} / {item['topic']} with 2 targeted sessions this week (current avg {item['avg_percent']}%)."
        )

    if trend_delta <= 0:
        actions.append("Switch to shorter mixed-topic practice blocks and review every wrong answer explanation.")
    else:
        actions.append("Preserve your current routine and increase difficulty on topics already above 75%.")

    if score_std >= 20:
        actions.append("Your performance variability is high; prioritize consistency with fixed daily quizzes.")
    else:
        actions.append("Your consistency is improving; keep a steady cadence and raise challenge gradually.")

    language_label = selected_language or normalized[-1]["language"]
    summary = (
        f"You are currently {_accuracy_band(overall_avg)} in {language_label}. "
        f"Recent trend is {trend} ({trend_delta:+.2f} points) with an average of {overall_avg}% "
        f"across {len(normalized)} attempts."
    )

    deterministic = {
        "language": language_label,
        "attempts": len(normalized),
        "overall_avg": overall_avg,
        "recent_avg": recent_avg,
        "previous_avg": prev_avg,
        "trend": trend,
        "trend_delta": trend_delta,
        "consistency_std": score_std,
        "level_band": _accuracy_band(overall_avg),
        "strengths": strengths,
        "focus_topics": focus_topics,
        "next_actions": actions[:5],
        "summary": summary,
    }

    ai_insights: Dict[str, Any] = {
        "enabled": False,
        "status": "disabled",
        "summary": "AI analytics disabled for this request.",
        "risks": [],
        "opportunities": [],
        "next_actions": [],
        "study_plan": [],
        "forecast_commentary": "",
        "provider": None,
        "model": None,
    }

    if bool(payload.enable_ai):
        ai_insights = request_ai_learning_analytics(
            language=language_label,
            attempts=normalized,
            deterministic_payload=deterministic,
            provider_override=payload.ai_provider,
        )

    return {
        "status": "ok",
        "analytics": {
            **deterministic,
            "ai_insights": ai_insights,
        },
    }


@app.post("/quiz/ml-insights")
def quiz_ml_insights(payload: QuizMlInsightsRequest) -> Dict[str, Any]:
    attempts = payload.attempts or []
    if len(attempts) < 1:
        raise HTTPException(status_code=400, detail="At least 1 quiz attempt is required for ML insights")

    selected_language = (payload.language or "").strip().lower()
    normalized: List[Dict[str, Any]] = []
    for item in attempts:
        language = str(item.language or "python").strip().lower()
        if selected_language and language != selected_language:
            continue
        topic = str(item.topic or "general").strip().lower()
        accuracy = _safe_accuracy(int(item.correct), int(item.total), float(item.percent))
        normalized.append(
            {
                "language": language,
                "topic": topic,
                "accuracy": accuracy,
                "score": round(accuracy * 100.0, 2),
                "timestamp": int(item.timestamp or 0),
            }
        )

    if len(normalized) < 1:
        raise HTTPException(status_code=400, detail="Not enough attempts for selected language ML insights")

    normalized.sort(key=lambda x: x["timestamp"])
    scores = [float(x["score"]) for x in normalized]
    avg_score = round(sum(scores) / len(scores), 2)
    std_score = round(statistics.pstdev(scores), 2) if len(scores) > 1 else 0.0
    slope = round(_linear_regression_slope(scores[-12:]), 4)

    topic_rows: Dict[Tuple[str, str], List[float]] = {}
    for row in normalized:
        key = (row["language"], row["topic"])
        topic_rows.setdefault(key, []).append(float(row["accuracy"]))

    mastery_by_topic: List[Dict[str, Any]] = []
    for (language, topic), vals in topic_rows.items():
        n = len(vals)
        avg_acc = sum(vals) / n
        conservative = _wilson_lower_bound(avg_acc, n)
        mastery = round(((0.7 * avg_acc) + (0.3 * conservative)) * 100.0, 2)
        uncertainty = round(1.0 / math.sqrt(n), 4)
        expected_gain = round((1.0 - avg_acc) * uncertainty * 100.0, 2)
        recommendation_confidence = round(max(0.1, min(0.98, (1.0 - uncertainty) * 0.75 + conservative * 0.25)), 3)
        mastery_by_topic.append(
            {
                "language": language,
                "topic": topic,
                "attempts": n,
                "mastery": mastery,
                "uncertainty": uncertainty,
                "expected_gain": expected_gain,
                "recommendation_confidence": recommendation_confidence,
            }
        )

    mastery_by_topic.sort(key=lambda x: x["mastery"], reverse=True)

    # Deduplicate the three lists so the same topic never appears in more than one
    top_mastery = mastery_by_topic[:3]
    top_keys = {(t["language"], t["topic"]) for t in top_mastery}

    low_mastery_all = sorted(mastery_by_topic, key=lambda x: x["mastery"])
    low_mastery = [t for t in low_mastery_all if (t["language"], t["topic"]) not in top_keys][:3]
    low_keys = {(t["language"], t["topic"]) for t in low_mastery}

    # next_best = highest expected gain, excluding topics already shown above
    all_gain_sorted = sorted(mastery_by_topic, key=lambda x: x["expected_gain"], reverse=True)
    excluded_keys = top_keys | low_keys
    high_gain_targets = [t for t in all_gain_sorted if (t["language"], t["topic"]) not in excluded_keys][:3]
    # If all topics are already covered in top/low, fall back to top expected-gain (excluding top_mastery only)
    if not high_gain_targets:
        high_gain_targets = [t for t in all_gain_sorted if (t["language"], t["topic"]) not in top_keys][:3]

    anomalies: List[str] = []
    if len(scores) >= 5:
        mean = sum(scores[:-1]) / max(1, len(scores) - 1)
        baseline_std = statistics.pstdev(scores[:-1]) if len(scores[:-1]) > 1 else 0.0
        if baseline_std > 0 and scores[-1] < (mean - 1.5 * baseline_std):
            anomalies.append("Latest attempt is significantly below your recent baseline.")
    if len(scores) >= 8 and abs(slope) < 0.05 and 40 <= avg_score <= 80:
        anomalies.append("Performance plateau detected: progress is stable but slow.")
    if std_score >= 20:
        anomalies.append("High variability detected: consistency may need focused revision cycles.")

    trend_label = "improving" if slope > 0.25 else "declining" if slope < -0.25 else "stable"
    ml_confidence = _ml_confidence(len(normalized), std_score)

    return {
        "status": "ok",
        "ml_insights": {
            "model": "adaptive-learning-v1",
            "ml_confidence": ml_confidence,
            "language": selected_language or normalized[-1]["language"],
            "attempts": len(normalized),
            "trend_label": trend_label,
            "trend_slope": slope,
            "avg_score": avg_score,
            "volatility": std_score,
            "top_mastery_topics": top_mastery,
            "weak_mastery_topics": low_mastery,
            "next_best_topics": high_gain_targets,
            "anomalies": anomalies,
        },
    }


@app.post("/analyze/ml-patterns")
def analyze_ml_patterns(payload: AnalyzeMlPatternsRequest) -> Dict[str, Any]:
    history = payload.history or []
    selected_language = (payload.language or "").strip().lower()

    # Filter by language if specified
    entries = [
        e for e in history
        if not selected_language or (e.language or "python").strip().lower() == selected_language
    ]

    if len(entries) < 1:
        raise HTTPException(status_code=400, detail="At least 1 history entry is required for ML pattern analysis")

    # Sort chronologically
    entries.sort(key=lambda x: int(x.timestamp or 0))

    # ── Score trend ──────────────────────────────────────────────────────────
    scores = [float(e.score or 0) for e in entries]
    avg_score = round(sum(scores) / len(scores), 2)
    slope = round(_linear_regression_slope(scores[-12:]), 4)
    trend_label = "improving" if slope > 0.5 else "declining" if slope < -0.5 else "stable"

    # ── Issue count trend ────────────────────────────────────────────────────
    issue_counts = [int(e.issueCount or 0) for e in entries]
    avg_issues = round(sum(issue_counts) / len(issue_counts), 1)
    issue_slope = round(_linear_regression_slope(issue_counts[-12:]), 4)
    issue_trend = "fewer issues" if issue_slope < -0.1 else "more issues" if issue_slope > 0.1 else "stable"

    # ── Recurring issue types from issueTypes arrays ─────────────────────────
    issue_type_counts: Dict[str, int] = {}
    for e in entries:
        seen = set()
        for it in (e.issueTypes or []):
            key = str(it).strip().lower()
            if key and key not in seen:
                issue_type_counts[key] = issue_type_counts.get(key, 0) + 1
                seen.add(key)

    total_sessions = max(1, len(entries))
    recurring = sorted(
        [
            {
                "type": k,
                "sessions": v,
                "frequency": round(v / total_sessions, 2),
                "label": k.replace("_", " ").title(),
            }
            for k, v in issue_type_counts.items()
            if v >= max(1, total_sessions // 3)  # appears in at least 1/3 of sessions
        ],
        key=lambda x: x["frequency"],
        reverse=True,
    )[:6]

    # ── Personal weakness = highest frequency recurring types ─────────────────
    weaknesses = [r["label"] for r in recurring[:3]]

    # ── Risk signal: blend of recent avg score drop and issue count rise ──────
    recent_scores = scores[-3:] if len(scores) >= 3 else scores
    recent_issues = issue_counts[-3:] if len(issue_counts) >= 3 else issue_counts
    recent_avg_score = sum(recent_scores) / max(1, len(recent_scores))
    recent_avg_issues = sum(recent_issues) / max(1, len(recent_issues))

    # Risk: lower score + more issues = higher risk
    score_risk = max(0.0, (70.0 - recent_avg_score) / 70.0)
    issue_risk = min(1.0, recent_avg_issues / 10.0)
    risk_score = round((score_risk * 0.6 + issue_risk * 0.4) * 100, 1)
    risk_label = "high" if risk_score >= 60 else "medium" if risk_score >= 30 else "low"

    # ── Focus recommendations (deduped from recurring types) ─────────────────
    focus_areas = [r["label"] for r in recurring[:4]]
    if not focus_areas:
        focus_areas = ["Continue writing clean code — no recurring issues found!"]

    ml_confidence = _ml_confidence(len(entries), statistics.pstdev(scores) if len(scores) > 1 else 0.0)

    return {
        "status": "ok",
        "ml_patterns": {
            "model": "code-pattern-analyzer-v1",
            "sessions": len(entries),
            "ml_confidence": ml_confidence,
            "avg_score": avg_score,
            "score_trend": trend_label,
            "score_slope": slope,
            "avg_issues_per_session": avg_issues,
            "issue_trend": issue_trend,
            "risk_score": risk_score,
            "risk_label": risk_label,
            "recurring_patterns": recurring,
            "personal_weaknesses": weaknesses,
            "focus_areas": focus_areas,
        },
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)

