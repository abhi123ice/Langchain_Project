from __future__ import annotations

from fastapi.testclient import TestClient

from main import app


def run_check() -> int:
    client = TestClient(app)

    response = client.get("/health")
    if response.status_code != 200:
        print("FAIL: /health status", response.status_code)
        return 1

    payload = {
        "language": "python",
        "code": "name = input()\nvalue = int(name)\nprint(total)",
        "enable_ai": False,
        "sort_by": "severity",
        "sort_dir": "desc",
        "stable_tiebreak": True,
        "limit": 10,
        "offset": 0,
    }
    response = client.post("/analyze", json=payload)
    if response.status_code != 200:
        print("FAIL: /analyze status", response.status_code)
        return 1

    body = response.json()
    required = [
        "schema_version",
        "overview",
        "pipeline_metadata",
        "ai_review",
        "issues",
        "pagination",
        "score",
    ]
    missing = [k for k in required if k not in body]
    if missing:
        print("FAIL: missing keys", missing)
        return 1

    if not isinstance(body.get("issues"), list):
        print("FAIL: issues is not a list")
        return 1

    print("PASS: backend integration checks succeeded")
    print("schema_version:", body.get("schema_version"))
    print("issues_returned:", len(body.get("issues", [])))
    print("ai_status:", body.get("ai_review", {}).get("status"))
    return 0


if __name__ == "__main__":
    raise SystemExit(run_check())
