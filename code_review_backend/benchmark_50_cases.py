from __future__ import annotations

import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import List

from main import _build_report


@dataclass
class Case:
    case_id: int
    title: str
    tier: str  # current | advanced
    code: str
    expected_errors: List[str]


CASES: List[Case] = [
    Case(1, "syntax_missing_colon", "current", "def f()\n    return 1\n", ["SyntaxError"]),
    Case(2, "undefined_name", "current", "print(total)\n", ["NameError"]),
    Case(3, "division_by_zero_literal", "current", "x = 10 / 0\n", ["ZeroDivisionError"]),
    Case(4, "eval_usage", "current", "user = input()\nprint(eval(user))\n", ["SecurityIssue"]),
    Case(5, "exec_usage", "current", "cmd = input()\nexec(cmd)\n", ["SecurityIssue"]),
    Case(6, "hardcoded_password", "current", "password = 'secret123'\n", ["SecurityIssue"]),
    Case(7, "mutable_default_list", "current", "def add(x, items=[]):\n    items.append(x)\n    return items\n", ["DesignIssue"]),
    Case(8, "bare_except", "current", "try:\n    x = 1/0\nexcept:\n    pass\n", ["CodeQualityIssue"]),
    Case(9, "int_input_conversion", "current", "age = int(input())\n", ["ValueError"]),
    Case(10, "float_conversion", "current", "value = float(raw)\n", ["ValueError", "NameError"]),
    Case(11, "invalid_len_operand", "current", "print(len(5))\n", ["TypeError"]),
    Case(12, "literal_index_out_of_range", "current", "x = [1, 2][10]\n", ["IndexError"]),
    Case(13, "literal_missing_key", "current", "x = {'a': 1}['b']\n", ["KeyError"]),
    Case(14, "invalid_attribute", "current", "x = 5\nprint(x.append)\n", ["AttributeError"]),
    Case(15, "infinite_while_true", "current", "while True:\n    x = 1\n", ["InfiniteLoop"]),
    Case(16, "dead_code_after_return", "current", "def f():\n    return 1\n    print('unreachable')\n", ["DeadCode"]),
    Case(17, "deep_nested_loops", "current", "for i in a:\n    for j in b:\n        for k in c:\n            print(i, j, k)\n", ["PerformanceIssue"]),
    Case(18, "str_plus_int_from_fn", "current", "def multiply(a, b):\n    return str(a*b)\nproduct = multiply(2, 3)\nprint(product + 2)\n", ["TypeError"]),
    Case(19, "int_plus_str_from_fn", "current", "def multiply(a, b):\n    return str(a*b)\nproduct = multiply(2, 3)\nprint(2 + product)\n", ["TypeError"]),
    Case(20, "str_literal_plus_non_str", "current", "count = 3\nprint('count=' + count)\n", ["TypeError"]),
    Case(21, "open_without_with", "current", "f = open('a.txt')\ndata = f.read()\n", ["CodeQualityIssue"]),
    Case(22, "unused_variable", "current", "x = 10\nprint('done')\n", ["UnusedVariable"]),
    Case(23, "division_by_zero_no_space", "current", "result = value/0\n", ["ZeroDivisionError"]),
    Case(24, "unchecked_dict_access", "current", "value = data[key]\n", ["KeyError", "NameError"]),
    Case(25, "unchecked_index_access", "current", "value = arr[i]\n", ["IndexError", "NameError"]),
    Case(26, "pass_zero_to_divisor_fn", "current", "def div(a, b):\n    return a / b\nprint(div(10, 0))\n", ["ZeroDivisionError"]),
    Case(27, "direct_numeric_conversion_from_input", "current", "n = int(input())\nprint(n)\n", ["ValueError"]),
    Case(28, "hardcoded_password_doublequote", "current", 'password = "abc"\n', ["SecurityIssue"]),
    Case(29, "name_error_in_expr", "current", "x = 5\nprint(x + y)\n", ["NameError"]),
    Case(30, "len_on_float", "current", "num = 1.2\nprint(len(num))\n", ["TypeError"]),
    Case(31, "bare_except_with_log", "current", "try:\n    risky()\nexcept:\n    print('err')\n", ["CodeQualityIssue", "NameError"]),
    Case(32, "mutable_default_dict", "current", "def add(k, v, d={}):\n    d[k] = v\n    return d\n", ["DesignIssue"]),
    Case(33, "dead_code_after_raise", "current", "def f():\n    raise ValueError('x')\n    return 1\n", ["DeadCode"]),
    Case(34, "guarded_dict_access_clean", "current", "if key in data:\n    print(data[key])\n", []),
    Case(35, "guarded_list_access_clean", "current", "if 0 <= i < len(arr):\n    print(arr[i])\n", []),
    Case(36, "none_attribute_runtime", "advanced", "x = None\nprint(x.lower())\n", ["AttributeError"]),
    Case(37, "possible_zero_division_variable", "advanced", "den = get_den()\nprint(10 / den)\n", ["ZeroDivisionError"]),
    Case(38, "missing_recursive_base", "advanced", "def rec(n):\n    return rec(n-1)\n", ["RecursionError"]),
    Case(39, "socket_not_closed", "advanced", "import socket\ns = socket.socket()\ns.connect(('localhost', 80))\n", ["CodeQualityIssue"]),
    Case(40, "sql_injection_string_build", "advanced", "user = input()\nquery = 'SELECT * FROM users WHERE name=' + user\n", ["SecurityIssue"]),
    Case(41, "command_injection_os_system", "advanced", "import os\ncmd = input()\nos.system(cmd)\n", ["SecurityIssue"]),
    Case(42, "insecure_random_token", "advanced", "import random\ntoken = str(random.random())\n", ["SecurityIssue"]),
    Case(43, "thread_race_condition", "advanced", "import threading\ncount = 0\ndef inc():\n    global count\n    count += 1\n", ["ConcurrencyIssue"]),
    Case(44, "string_concat_in_loop", "advanced", "s = ''\nfor i in items:\n    s += i\n", ["PerformanceIssue"]),
    Case(45, "except_pass_swallow", "advanced", "try:\n    work()\nexcept Exception:\n    pass\n", ["CodeQualityIssue"]),
    Case(46, "off_by_one", "advanced", "arr=[1,2,3]\nfor i in range(len(arr)+1):\n    print(arr[i])\n", ["OffByOneError", "IndexError"]),
    Case(47, "constant_false_branch", "advanced", "if False:\n    print('never')\n", ["DeadCode"]),
    Case(48, "inconsistent_return_types", "advanced", "def f(x):\n    if x > 0:\n        return 1\n    return '1'\n", ["SemanticIssue"]),
    Case(49, "shadow_builtin", "advanced", "list = [1,2]\nprint(list)\n", ["CodeQualityIssue"]),
    Case(50, "negative_input_contract", "advanced", "def fibonacci(n):\n    if n <= 1:\n        return n\n    return fibonacci(n-1) + fibonacci(n-2)\n", ["ValueError"]),
]


def run() -> dict:
    results = []
    missed_counter: Counter[str] = Counter()
    false_positive_cases = 0

    for case in CASES:
        report = _build_report("python", case.code, enable_ai=False)
        detected = {str(item.get("error_name", "")) for item in report.get("issues", [])}
        expected = set(case.expected_errors)

        passed = expected.issubset(detected)
        if not expected and report.get("issues"):
            false_positive_cases += 1

        missed = sorted(expected - detected)
        for m in missed:
            missed_counter[m] += 1

        results.append(
            {
                "case_id": case.case_id,
                "title": case.title,
                "tier": case.tier,
                "expected": sorted(expected),
                "detected": sorted(detected),
                "missed": missed,
                "passed": passed,
                "issue_count": len(report.get("issues", [])),
            }
        )

    total = len(results)
    total_passed = sum(1 for r in results if r["passed"])

    current = [r for r in results if r["tier"] == "current"]
    advanced = [r for r in results if r["tier"] == "advanced"]

    def pct(p: int, t: int) -> float:
        return round((p / t) * 100, 1) if t else 0.0

    current_passed = sum(1 for r in current if r["passed"])
    advanced_passed = sum(1 for r in advanced if r["passed"])

    improvements = []
    if missed_counter["SecurityIssue"] > 0:
        improvements.append("Expand security detector to include os.system, SQL string building, and insecure random token generation.")
    if missed_counter["RecursionError"] > 0:
        improvements.append("Add recursion analysis for missing/weak base cases and deep recursion risk scoring.")
    if missed_counter["OffByOneError"] > 0:
        improvements.append("Implement loop boundary analysis for range(len(x)+1) and similar off-by-one patterns.")
    if missed_counter["SemanticIssue"] > 0:
        improvements.append("Add type-consistency checks for function return paths (e.g., int vs str branches).")
    if missed_counter["ConcurrencyIssue"] > 0:
        improvements.append("Add concurrency detector for shared mutable state updates without locks.")
    if false_positive_cases > 0:
        improvements.append("Reduce false positives by introducing guard-aware control-flow checks before flagging runtime access risks.")

    summary = {
        "total_cases": total,
        "passed_cases": total_passed,
        "pass_rate_percent": pct(total_passed, total),
        "current_tier": {
            "total": len(current),
            "passed": current_passed,
            "pass_rate_percent": pct(current_passed, len(current)),
        },
        "advanced_tier": {
            "total": len(advanced),
            "passed": advanced_passed,
            "pass_rate_percent": pct(advanced_passed, len(advanced)),
        },
        "false_positive_cases": false_positive_cases,
        "most_missed_error_types": missed_counter.most_common(10),
        "improvement_ideas": improvements,
    }

    payload = {
        "summary": summary,
        "results": results,
    }

    out_path = Path(__file__).with_name("benchmark_50_cases_report.json")
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload


if __name__ == "__main__":
    output = run()
    print("50-case benchmark complete")
    print(json.dumps(output["summary"], indent=2))
    print("Report written to benchmark_50_cases_report.json")
