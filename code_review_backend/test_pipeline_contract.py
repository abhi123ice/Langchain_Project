import main
import ai_integration
from main import AnalyzeRequest, _build_report, analyze, health
from fastapi.testclient import TestClient
from main import app


def test_health_endpoint_shape() -> None:
    data = health()
    assert data["status"] == "ok"
    assert data["service"] == "AI Code Reviewer"


def test_report_contract_sections() -> None:
    report = _build_report("python", "x=1\nprint(x)")

    required_top_keys = {
        "schema_version",
        "overview",
        "pipeline_metadata",
        "ai_review",
        "metrics",
        "issues",
        "categorized_issues",
        "pagination",
        "score",
        "highlights",
        "edge_cases",
        "refactored_code",
        "suggestions",
        "ui",
        "pdf",
    }
    assert required_top_keys.issubset(report.keys())

    assert report["schema_version"] == "2.0.0"
    assert report["overview"]["pipeline"] == ["parse", "detect", "normalize", "score", "assemble"]
    assert report["pipeline_metadata"]["fix_mode"] == "deterministic"
    assert report["pipeline_metadata"]["schema_version"] == "2.0.0"
    assert report["ai_review"]["status"] in {"disabled", "missing_api_key", "missing_base_url", "request_failed", "invalid_response"}
    assert "provider" in report["ai_review"]
    assert "merge" in report["ai_review"]
    assert "confidence_breakdown" in report["ai_review"]
    assert "analysis_sections" in report["ai_review"]
    assert "recommendations" in report["ai_review"]
    assert "corrected_code" in report["ai_review"]
    assert "corrected_code_validation" in report["ai_review"]
    assert report["pipeline_metadata"]["sort"]["by"] == "severity"
    assert report["pipeline_metadata"]["sort"]["dir"] == "desc"
    assert report["pipeline_metadata"]["sort"]["stable_tiebreak"] is True
    assert len(report["pipeline_metadata"]["sort"]["plan"]) >= 1
    assert "time_complexity" in report["metrics"]
    assert "space_complexity" in report["metrics"]
    assert "overall" in report["score"]
    assert "grade" in report["score"]
    assert isinstance(report["ui"]["summary_cards"], list)
    categorized_total = sum(len(items) for items in report["categorized_issues"].values())
    assert categorized_total == len(report["issues"])
    assert report["pagination"]["returned"] == len(report["issues"])


def test_analyze_detects_nameerror_and_valueerror_risk() -> None:
    payload = AnalyzeRequest(
        language="python",
        code="name = input()\nvalue = int(name)\nprint(total)",
    )
    report = analyze(payload)

    issue_names = {issue["title"] for issue in report["issues"]}
    issue_types = {issue["type"] for issue in report["issues"]}

    assert "Undefined name" in issue_names
    assert "Risky numeric conversion" in issue_names
    assert "Runtime" in issue_types

    for issue in report["issues"]:
        assert "confidence" in issue
        assert "correction" in issue
        assert "strategy" in issue["correction"]


def test_http_analyze_success_shape() -> None:
    client = TestClient(app)
    response = client.post(
        "/analyze",
        json={"language": "python", "code": "x=1\nprint(x)"},
    )
    assert response.status_code == 200
    data = response.json()
    assert "overview" in data
    assert data["pipeline_metadata"]["version"] == "1.1.0"


def test_http_analyze_empty_code_400() -> None:
    client = TestClient(app)
    response = client.post(
        "/analyze",
        json={"language": "python", "code": "   "},
    )
    assert response.status_code == 400
    assert response.json()["detail"] == "Code cannot be empty"


def test_pagination_applies_offset_and_limit() -> None:
    report = _build_report(
        "python",
        "name = input()\nvalue = int(name)\nprint(total)",
        limit=1,
        offset=1,
    )

    assert report["pagination"]["limit"] == 1
    assert report["pagination"]["offset"] == 1
    assert report["pagination"]["returned"] <= 1


def test_sorting_by_line_ascending() -> None:
    report = _build_report(
        "python",
        "print(total)\nvalue = int(name)\nname = input()",
        sort_by="line",
        sort_dir="asc",
    )

    lines = [issue["line"] for issue in report["issues"]]
    assert lines == sorted(lines)


def test_sort_plan_disables_fallback_when_stable_tiebreak_off() -> None:
    report = _build_report(
        "python",
        "print(total)\nvalue = int(name)\nname = input()",
        sort_by="line",
        sort_dir="asc",
        stable_tiebreak=False,
    )

    assert report["pipeline_metadata"]["sort"]["stable_tiebreak"] is False
    assert report["pipeline_metadata"]["sort"]["plan"] == [{"by": "line", "dir": "asc"}]


def test_http_analyze_with_pagination() -> None:
    client = TestClient(app)
    response = client.post(
        "/analyze",
        json={
            "language": "python",
            "code": "name = input()\nvalue = int(name)\nprint(total)",
            "limit": 1,
            "offset": 0,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["pagination"]["limit"] == 1
    assert data["pagination"]["returned"] <= 1


def test_http_analyze_with_sorting() -> None:
    client = TestClient(app)
    response = client.post(
        "/analyze",
        json={
            "language": "python",
            "code": "print(total)\nvalue = int(name)\nname = input()",
            "sort_by": "line",
            "sort_dir": "asc",
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["pipeline_metadata"]["sort"]["by"] == "line"
    assert data["pipeline_metadata"]["sort"]["dir"] == "asc"


def test_http_analyze_sorting_without_stable_tiebreak() -> None:
    client = TestClient(app)
    response = client.post(
        "/analyze",
        json={
            "language": "python",
            "code": "print(total)\nvalue = int(name)\nname = input()",
            "sort_by": "line",
            "sort_dir": "asc",
            "stable_tiebreak": False,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["pipeline_metadata"]["sort"]["stable_tiebreak"] is False
    assert data["pipeline_metadata"]["sort"]["plan"] == [{"by": "line", "dir": "asc"}]


def test_hybrid_ai_merge(monkeypatch) -> None:
    def fake_ai_multistage(language, code, deterministic_issues, deterministic_complexity, provider_override=None):
        return {
            "enabled": True,
            "status": "ok",
            "provider": provider_override or "groq",
            "model": "fake-model",
            "summary": "AI found one extra semantic issue.",
            "analysis_sections": {
                "root_cause_analysis": "Variable naming is too vague for maintainability.",
                "optimization_analysis": "No performance bottleneck detected in this snippet.",
                "security_analysis": "No direct security issue detected in this snippet.",
                "refactoring_rationale": "Improved naming makes the code easier to maintain.",
            },
            "recommendations": [
                "Use descriptive variable names.",
                "Keep print-path variables self-explanatory.",
            ],
            "corrected_code": "total_count = 1\nprint(total_count)",
            "comparison": {
                "changed_lines": 2,
                "notable_changes": ["Renamed variable to total_count."],
                "diff_preview": ["-x = 1", "+total_count = 1"],
            },
            "summary_structured": {
                "overall_rating": "8/10",
                "key_issues": ["Variable naming issue"],
                "major_improvements": ["Improved naming"],
                "complexity_summary": "Complexity remains constant.",
                "final_verdict": "Code is now clearer and safer.",
            },
            "stage_outputs": {
                "stage2": {},
                "stage3": {},
                "stage4": {},
                "stage5": {},
                "stage6": {},
            },
            "issues": [
                {
                    "error_name": "SemanticIssue",
                    "type": "Semantic",
                    "line": 1,
                    "title": "Clarify variable naming",
                    "description": "Variable name is vague and harms readability.",
                    "fix": "Rename variable to a descriptive name.",
                    "improved_code": "total_count = 1",
                    "confidence": 0.83,
                    "source": "ai",
                }
            ],
        }

    monkeypatch.setattr(main, "run_ai_multistage_review", fake_ai_multistage)
    monkeypatch.setattr(
        main,
        "request_ai_repair",
        lambda *args, **kwargs: {
            "status": "ok",
            "provider": "openai",
            "model": "fake-model",
            "repaired_code": args[2],
            "repair_notes": "No repair needed.",
            "valid": True,
        },
    )

    report = _build_report("python", "x = 1\nprint(x)", enable_ai=True, ai_provider="openai")
    assert report["ai_review"]["status"] == "ok"
    assert report["ai_review"]["provider"] == "openai"
    assert report["pipeline_metadata"]["fix_mode"] == "deterministic+ai"
    assert any(issue["source"] == "ai" for issue in report["issues"])
    assert report["ai_review"]["merge"]["final_issue_count"] == len(report["issues"])
    assert "overall_average" in report["ai_review"]["confidence_breakdown"]
    assert "root_cause_analysis" in report["ai_review"]["analysis_sections"]
    assert report["ai_review"]["recommendations"]
    assert report["ai_review"]["summary_structured"]["overall_rating"] == "8/10"
    assert report["ai_review"]["comparison"]["changed_lines"] == 2
    assert "total_count" in report["refactored_code"]
    assert report["ai_review"]["corrected_code_validation"]["is_valid"] is True


def test_ai_repair_second_pass_fixes_invalid_corrected_code(monkeypatch) -> None:
    def fake_ai_multistage(language, code, deterministic_issues, deterministic_complexity, provider_override=None):
        return {
            "enabled": True,
            "status": "ok",
            "provider": provider_override or "groq",
            "model": "fake-model",
            "summary": "AI generated corrected code.",
            "analysis_sections": {
                "root_cause_analysis": "Syntax mismatch in generated block.",
                "optimization_analysis": "Minor opportunities only.",
                "security_analysis": "No direct security issue.",
                "refactoring_rationale": "Simplified flow.",
            },
            "recommendations": ["Add tests for generated code validity."],
            "corrected_code": "def add(a, b):\nprint(a + b)",
            "comparison": {
                "changed_lines": 1,
                "notable_changes": ["Changed function body formatting."],
                "diff_preview": ["-print(a + b)", "+    print(a + b)"],
            },
            "summary_structured": {
                "overall_rating": "7/10",
                "key_issues": ["Indentation error"],
                "major_improvements": ["Fixed indentation"],
                "complexity_summary": "No complexity change.",
                "final_verdict": "Code is syntactically valid after repair.",
            },
            "stage_outputs": {
                "stage2": {},
                "stage3": {},
                "stage4": {},
                "stage5": {},
                "stage6": {},
            },
            "issues": [],
        }

    def fake_ai_repair(language, original_code, candidate_code, findings, provider_override=None):
        return {
            "status": "ok",
            "provider": provider_override or "groq",
            "model": "fake-model",
            "repaired_code": "def add(a, b):\n    print(a + b)",
            "repair_notes": "Fixed indentation in function body.",
            "valid": True,
        }

    monkeypatch.setattr(main, "run_ai_multistage_review", fake_ai_multistage)
    monkeypatch.setattr(main, "request_ai_repair", fake_ai_repair)

    report = _build_report("python", "def add(a, b):\n    return a + b", enable_ai=True, ai_provider="groq")
    assert report["ai_review"]["corrected_code_validation"]["repair"]["attempted"] is True
    assert report["ai_review"]["corrected_code_validation"]["is_valid"] is True
    assert "    print(a + b)" in report["refactored_code"]


def test_complexity_detects_sorting_pattern() -> None:
    report = _build_report(
        "python",
        "nums = [3, 1, 2]\nnums.sort()\nprint(nums)",
    )
    assert report["metrics"]["time_complexity"]["value"] == "O(n log n)"


def test_suggestions_are_input_specific() -> None:
    report = _build_report(
        "python",
        "user = input()\nvalue = int(user)\nprint(value / 0)",
    )
    suggestions = [s.lower() for s in report["suggestions"]]
    assert any("input validation" in s for s in suggestions)


def test_corrected_code_comments_out_undefined_print_name() -> None:
    report = _build_report(
        "python",
        "name = input()\nvalue = int(name)\nprint(total)",
    )
    corrected = report["refactored_code"]
    # The corrector should not blindly substitute a nearby variable;
    # instead it should leave a descriptive comment for the developer.
    assert "total" in corrected or "NameError" in corrected
    assert "print(value)" not in corrected


def test_issue_level_improved_code_is_contextual_for_valueerror_and_nameerror() -> None:
    report = _build_report(
        "python",
        "name = input()\nvalue = int(name)\nprint(total)",
    )
    by_title = {issue["title"]: issue for issue in report["issues"]}

    assert "Risky numeric conversion" in by_title
    assert "Undefined name" in by_title

    value_fix = by_title["Risky numeric conversion"]["improved_code"]
    name_fix = by_title["Undefined name"]["improved_code"]

    assert "value = int(name)" in value_fix
    assert "except ValueError:" in value_fix
    # improved_code for NameError should keep the original line, not substitute a random variable.
    assert "print(" in name_fix
    assert "print(value)" not in name_fix


def test_http_analyze_with_ai_provider_field() -> None:
    client = TestClient(app)
    response = client.post(
        "/analyze",
        json={
            "language": "python",
            "code": "x=1\nprint(x)",
            "enable_ai": False,
            "ai_provider": "openai",
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert "ai_review" in data


def test_http_analyze_with_ai_providers_field() -> None:
    client = TestClient(app)
    response = client.post(
        "/analyze",
        json={
            "language": "python",
            "code": "x=1\nprint(x)",
            "enable_ai": False,
            "ai_providers": ["groq", "openai"],
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert "ai_review" in data


def test_http_analyze_accepts_chatgpt_and_gemini_providers() -> None:
    client = TestClient(app)
    response = client.post(
        "/analyze",
        json={
            "language": "python",
            "code": "x=1\nprint(x)",
            "enable_ai": False,
            "ai_provider": "gemini",
            "ai_providers": ["chatgpt", "gemini"],
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert "ai_review" in data


def test_fibonacci_memo_and_tabulation_are_not_false_positive_runtime_accesses() -> None:
    code = (
        "def fibonacci(n, memo=None):\n"
        "    if memo is None:\n"
        "        memo = {}\n"
        "    if n in memo:\n"
        "        return memo[n]\n"
        "    if n <= 1:\n"
        "        return n\n"
        "    memo[n] = fibonacci(n - 1, memo) + fibonacci(n - 2, memo)\n"
        "    return memo[n]\n"
        "def fib_tab(n):\n"
        "    if n <= 1:\n"
        "        return n\n"
        "    dp = [0] * (n + 1)\n"
        "    dp[1] = 1\n"
        "    for i in range(2, n + 1):\n"
        "        dp[i] = dp[i - 1] + dp[i - 2]\n"
        "    return dp[n]\n"
        "result = fibonacci(5)\n"
        "print(\"Fibonacci:\", result)\n"
        "print(fib_tab(5))\n"
    )

    report = _build_report("python", code)
    runtime_titles = {issue["title"] for issue in report["issues"] if issue["type"] == "Runtime"}

    assert "Unchecked dictionary key access" not in runtime_titles
    assert "Unchecked indexed access" not in runtime_titles
    assert "memo.get(" not in report["refactored_code"]
    assert "value = dp[i]" not in report["refactored_code"]


def test_fibonacci_still_produces_edge_case_warnings_when_no_errors() -> None:
    code = (
        "def fibonacci(n, memo=None):\n"
        "    if memo is None:\n"
        "        memo = {}\n"
        "    if n in memo:\n"
        "        return memo[n]\n"
        "    if n <= 1:\n"
        "        return n\n"
        "    memo[n] = fibonacci(n - 1, memo) + fibonacci(n - 2, memo)\n"
        "    return memo[n]\n"
        "result = fibonacci(5)\n"
        "print(result)\n"
    )

    report = _build_report("python", code)
    advisory_matches = [
        issue for issue in report["issues"]
        if issue["error_name"] == "ValueError" and issue["title"] == "Missing negative input guard"
    ]
    assert advisory_matches
    assert advisory_matches[0]["type"] == "Code Quality"
    assert advisory_matches[0]["severity"] == "Low"
    assert report["edge_cases"]
    warnings_text = " ".join(item.get("issue", "") for item in report["edge_cases"])
    assert "no guard against negative" in warnings_text.lower()
    assert "recursion" in warnings_text.lower()
    assert "edge_case_warnings" in report


def test_fibonacci_corrected_code_injects_negative_guard_automatically() -> None:
    code = (
        "def fibonacci(n, memo=None):\n"
        "    if memo is None:\n"
        "        memo = {}\n"
        "    if n in memo:\n"
        "        return memo[n]\n"
        "    if n <= 1:\n"
        "        return n\n"
        "    memo[n] = fibonacci(n - 1, memo) + fibonacci(n - 2, memo)\n"
        "    return memo[n]\n"
        "def fib_tab(n):\n"
        "    if n <= 1:\n"
        "        return n\n"
        "    dp = [0] * (n + 1)\n"
        "    dp[1] = 1\n"
        "    for i in range(2, n + 1):\n"
        "        dp[i] = dp[i - 1] + dp[i - 2]\n"
        "    return dp[n]\n"
        "result = fibonacci(5)\n"
        "print('Fibonacci:', result)\n"
        "print(fib_tab(5))\n"
    )

    report = _build_report("python", code)
    corrected = report["refactored_code"]

    # Negative guard must be auto-injected for both functions.
    assert "if n < 0:" in corrected
    assert "raise ValueError" in corrected

    # Injected code must still be syntactically valid.
    import ast as _ast
    try:
        _ast.parse(corrected)
    except SyntaxError as exc:
        raise AssertionError(f"Injected corrected code has syntax error: {exc}") from exc


def test_multiply_str_result_plus_int_detected_and_fixed_correctly() -> None:
    code = (
        "def multiply(a, b):\n"
        "    result = a * b\n"
        "    return str(result)\n"
        "x = 5\n"
        "y = \"3\"\n"
        "product = multiply(x, y)\n"
        "print(\"Product is:\", product + 2)\n"
    )

    report = _build_report("python", code)

    # Must detect exactly the str+int TypeError — not introduce a fake NameError for 'value'.
    type_error_issues = [i for i in report["issues"] if i["error_name"] == "TypeError"]
    assert type_error_issues, "Expected a TypeError issue for product + 2"
    assert all("value" not in i["improved_code"] for i in type_error_issues), \
        "improved_code must not introduce undefined variable 'value'"

    # Corrected code must not contain undefined 'value'.
    corrected = report["refactored_code"]
    assert "value}" not in corrected and "f'Value:" not in corrected, \
        f"Corrected code must not use undefined 'value': got {corrected!r}"

    # Corrected code must fix the actual bug: int(product) + 2.
    assert "int(product)" in corrected, \
        f"Corrected code should contain int(product): got {corrected!r}"

    import ast as _ast
    try:
        _ast.parse(corrected)
    except SyntaxError as exc:
        raise AssertionError(f"Corrected code has syntax error: {exc}") from exc


def test_clean_code_no_false_typedef_fires() -> None:
    code = (
        "name = \"Alice\"\n"
        "greeting = \"Hello, \" + name\n"
        "print(greeting)\n"
    )

    report = _build_report("python", code)
    # 'name' is a str, so "Hello, " + name is valid — no TypeError should fire.
    type_errors = [i for i in report["issues"] if i["error_name"] == "TypeError"]
    assert not type_errors, f"False-positive TypeError on valid str+str: {type_errors}"


def test_generic_numeric_function_gets_negative_guard_too() -> None:
    code = (
        "def factorial(n):\n"
        "    if n <= 1:\n"
        "        return 1\n"
        "    return n * factorial(n - 1)\n"
        "print(factorial(5))\n"
    )

    report = _build_report("python", code)
    warnings_text = " ".join(item.get("issue", "") for item in report["edge_cases"])
    assert "factorial" in warnings_text
    assert "negative" in warnings_text.lower()
    corrected = report["refactored_code"]
    assert "if n < 0:" in corrected


def test_missing_negative_guard_reported_as_advisory_valueerror() -> None:
    code = (
        "def factorial(n):\n"
        "    if n <= 1:\n"
        "        return 1\n"
        "    return n * factorial(n - 1)\n"
        "print(factorial(5))\n"
    )

    report = _build_report("python", code)
    matches = [
        issue for issue in report["issues"]
        if issue["error_name"] == "ValueError" and issue["title"] == "Missing negative input guard"
    ]
    assert matches, "Expected advisory ValueError for missing negative input guard"
    assert matches[0]["type"] == "Code Quality"
    assert matches[0]["severity"] == "Low"


def test_risky_operation_sample_produces_syntax_valid_corrected_code() -> None:
    code = (
        "def risky_operation():\n"
        "    print('Starting risky operations...\\n')\n"
        "    result = 10 / 0\n"
        "    print(undefined_variable)\n"
        "    my_list = [1, 2, 3]\n"
        "    print(my_list[5])\n"
        "    my_dict = {'a': 1}\n"
        "    print(my_dict['b'])\n"
        "    print('Number: ' + 5)\n"
        "    int('abc')\n"
        "try:\n"
        "    risky_operation()\n"
        "except Exception as e:\n"
        "    print(f'An error occurred: {type(e).__name__} - {e}')\n"
        "finally:\n"
        "    print('Cleanup complete')\n"
    )

    report = _build_report("python", code)
    corrected = report["refactored_code"]

    # Must be syntactically valid.
    import ast as _ast
    _ast.parse(corrected)

    # ZeroDivisionError must appear exactly once (no duplicate from regex+AST).
    zdiv_issues = [i for i in report["issues"] if i["error_name"] == "ZeroDivisionError"]
    assert len(zdiv_issues) == 1, f"Expected 1 ZeroDivisionError, got {len(zdiv_issues)}"

    # ZeroDivisionError corrected to / 1.
    assert "10 / 1" in corrected or "/ 1" in corrected

    # NameError on exception handler bindings (e, be) must NOT fire.
    nameerror_lines = {i["line"] for i in report["issues"] if i["error_name"] == "NameError"}
    # Lines 13-14 are the except-handler bodies; they should not be flagged.
    assert 13 not in nameerror_lines and 14 not in nameerror_lines

    # undefined_variable should be commented out, not substituted with a nearby variable.
    assert "print(undefined_variable)" not in corrected
    assert "print(result)" not in corrected

    # IndexError and KeyError with literal indices/keys must be detected.
    error_names = {i["error_name"] for i in report["issues"]}
    assert "IndexError" in error_names, "Expected IndexError for my_list[5]"
    assert "KeyError" in error_names, "Expected KeyError for my_dict['b']"

    # TypeError fix applied.
    assert "print('Number: ' + str(5))" in corrected or "print(\"Number: \" + str(5))" in corrected
    # ValueError wrapped.
    assert "try:" in corrected and "except ValueError:" in corrected



def test_multistage_review_grounds_recommendations_and_comparison(monkeypatch) -> None:
    monkeypatch.setenv("ENABLE_AI_REVIEW", "true")
    monkeypatch.setenv("AI_API_KEY", "test-key")
    monkeypatch.setenv("AI_API_BASE", "https://example.invalid/v1")
    monkeypatch.setenv("AI_MODEL", "fake-model")

    staged_outputs = iter(
        [
            {
                "issues": [
                    {
                        "error_name": "ValueError",
                        "line": 2,
                        "title": "Risky numeric conversion",
                        "description": "int conversion may fail",
                        "root_cause": "unchecked input conversion",
                        "fix": "guard conversion",
                        "type": "Runtime",
                        "confidence": 0.8,
                    }
                ],
                "key_issues": ["Unchecked numeric parsing"],
                "analysis_sections": {
                    "root_cause_analysis": "Unchecked conversion from user input.",
                    "optimization_analysis": "No major optimization needed.",
                    "security_analysis": "No direct security risk.",
                    "refactoring_rationale": "Improve runtime resilience.",
                },
            },
            {
                "corrected_code": "name = input()\nvalue = int(name)\nprint(value)",
                "recommendations": ["Add tests", "Refactor code"],
                "major_improvements": [],
            },
            {
                "time_complexity": {"value": "O(n)", "explanation": "single pass"},
                "space_complexity": {"value": "O(1)", "explanation": "constant extra space"},
                "complexity_summary": "Complexity unchanged.",
            },
            {
                "changed_lines": 99,
                "notable_changes": ["Model-claimed large rewrite."],
                "diff_preview": ["-fake", "+fake"],
            },
            {
                "overall_rating": "",
                "key_issues": [],
                "major_improvements": [],
                "complexity_summary": "",
                "final_verdict": "",
                "summary": "",
            },
        ]
    )

    def fake_chat_json_with_retry(**kwargs):
        return next(staged_outputs)

    monkeypatch.setattr(ai_integration, "_chat_json_with_retry", fake_chat_json_with_retry)

    original_code = "name = input()\nvalue = int(name)\nprint(value)"
    deterministic_issues = [
        {
            "error_name": "ValueError",
            "line": 2,
            "title": "Risky numeric conversion",
            "description": "Conversion may fail",
            "fix": "Wrap conversion",
            "improved_code": "try:\n    value = int(name)\nexcept ValueError:\n    value = None",
        }
    ]

    result = ai_integration.run_ai_multistage_review(
        "python",
        original_code,
        deterministic_issues,
        {
            "time_complexity": {"value": "O(n)", "explanation": "single pass"},
            "space_complexity": {"value": "O(1)", "explanation": "constant extra space"},
        },
    )

    assert result["status"] == "ok"
    assert result["comparison"]["changed_lines"] > 0
    assert all(rec.lower() != "add tests" for rec in result["recommendations"])
    assert any("line 2" in rec.lower() for rec in result["recommendations"])
    assert result["summary_structured"]["final_verdict"]


def test_ai_ensemble_selects_best_valid_provider(monkeypatch) -> None:
    def fake_ai_multistage(language, code, deterministic_issues, deterministic_complexity, provider_override=None):
        provider = provider_override or "groq"
        if provider == "groq":
            corrected = "def add(a, b):\nprint(a + b)"
            summary = "Groq candidate invalid syntax"
            changed = 1
        else:
            corrected = "def add(a, b):\n    return a + b"
            summary = "OpenAI candidate valid"
            changed = 2

        return {
            "enabled": True,
            "status": "ok",
            "provider": provider,
            "model": "fake-model",
            "summary": summary,
            "analysis_sections": {
                "root_cause_analysis": "RCA",
                "optimization_analysis": "OPT",
                "security_analysis": "SEC",
                "refactoring_rationale": "REF",
            },
            "recommendations": [f"Provider {provider} recommendation"],
            "corrected_code": corrected,
            "comparison": {
                "changed_lines": changed,
                "notable_changes": ["change"],
                "diff_preview": ["-x", "+y"],
            },
            "summary_structured": {
                "overall_rating": "8/10",
                "key_issues": ["issue"],
                "major_improvements": ["improvement"],
                "complexity_summary": "No change",
                "final_verdict": "ok",
            },
            "stage_outputs": {
                "stage2": {},
                "stage3": {},
                "stage4": {},
                "stage5": {},
                "stage6": {},
            },
            "issues": [],
        }

    monkeypatch.setattr(main, "run_ai_multistage_review", fake_ai_multistage)

    report = _build_report(
        "python",
        "def add(a, b):\n    return a + b",
        enable_ai=True,
        ai_providers=["groq", "openai"],
    )

    assert report["ai_review"]["provider"] == "openai"
    assert report["ai_review"]["ensemble"]["enabled"] is True
    assert report["ai_review"]["ensemble"]["selected_provider"] == "openai"
    assert report["ai_review"]["corrected_code_validation"]["is_valid"] is True


def test_provider_specific_env_precedence_for_multi_provider(monkeypatch) -> None:
    monkeypatch.setenv("AI_API_KEY", "global-key")
    monkeypatch.setenv("AI_API_BASE", "https://global.invalid/v1")
    monkeypatch.setenv("OPENAI_API_KEY", "openai-key")
    monkeypatch.setenv("OPENAI_API_BASE", "https://openai.invalid/v1")
    monkeypatch.setenv("OPENAI_MODEL", "openai-model")

    cfg = ai_integration._load_provider_config(provider_override="openai")

    assert cfg["provider"] == "openai"
    assert cfg["api_key"] == "openai-key"
    assert cfg["base_url"] == "https://openai.invalid/v1"
    assert cfg["model"] == "openai-model"


def test_provider_specific_env_precedence_for_chatgpt(monkeypatch) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", "openai-key")
    monkeypatch.setenv("CHATGPT_API_KEY", "chatgpt-key")
    monkeypatch.setenv("CHATGPT_API_BASE", "https://chatgpt.invalid/v1")
    monkeypatch.setenv("CHATGPT_MODEL", "gpt-4.1-mini")

    cfg = ai_integration._load_provider_config(provider_override="chatgpt")

    assert cfg["provider"] == "chatgpt"
    assert cfg["api_key"] == "chatgpt-key"
    assert cfg["base_url"] == "https://chatgpt.invalid/v1"
    assert cfg["model"] == "gpt-4.1-mini"


def test_provider_specific_env_precedence_for_gemini(monkeypatch) -> None:
    monkeypatch.setenv("AI_API_KEY", "global-key")
    monkeypatch.setenv("GEMINI_API_KEY", "gemini-key")
    monkeypatch.setenv("GEMINI_API_BASE", "https://gemini.invalid/openai")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-2.5-flash")

    cfg = ai_integration._load_provider_config(provider_override="gemini")

    assert cfg["provider"] == "gemini"
    assert cfg["api_key"] == "gemini-key"
    assert cfg["base_url"] == "https://gemini.invalid/openai"
    assert cfg["model"] == "gemini-2.5-flash"
