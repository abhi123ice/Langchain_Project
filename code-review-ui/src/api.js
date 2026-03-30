const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

export async function analyzeCode({ language, code, limit, offset, sortBy, sortDir, stableTiebreak, enableAi, aiProvider, aiProviders }) {
  const payload = { language, code };
  if (typeof limit === "number") {
    payload.limit = limit;
  }
  if (typeof offset === "number") {
    payload.offset = offset;
  }
  if (typeof sortBy === "string" && sortBy.trim()) {
    payload.sort_by = sortBy;
  }
  if (typeof sortDir === "string" && sortDir.trim()) {
    payload.sort_dir = sortDir;
  }
  if (typeof stableTiebreak === "boolean") {
    payload.stable_tiebreak = stableTiebreak;
  }
  if (typeof enableAi === "boolean") {
    payload.enable_ai = enableAi;
  }
  if (typeof aiProvider === "string" && aiProvider.trim()) {
    payload.ai_provider = aiProvider;
  }
  if (Array.isArray(aiProviders) && aiProviders.length > 0) {
    payload.ai_providers = aiProviders;
  }

  const response = await fetch(`${API_BASE}/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const data = await response.json();
      if (data?.detail) {
        detail = data.detail;
      }
    } catch {
      // Keep generic message when response is not JSON.
    }
    throw new Error(detail);
  }

  return response.json();
}

export async function evaluatePracticeAnswer({ language, topic, level, questionTitle, prompt, rubric, answer, aiProvider }) {
  const payload = {
    language,
    topic,
    level,
    question_title: questionTitle,
    prompt,
    rubric: Array.isArray(rubric) ? rubric : [],
    answer,
  };
  if (typeof aiProvider === "string" && aiProvider.trim()) {
    payload.ai_provider = aiProvider;
  }

  const response = await fetch(`${API_BASE}/practice/evaluate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const data = await response.json();
      if (data?.detail) detail = data.detail;
    } catch {
      // Keep generic message.
    }
    throw new Error(detail);
  }

  return response.json();
}

export async function evaluateQuizAnswer({ language, topic, level, question, options, selectedIndex, aiProvider }) {
  const payload = {
    language,
    topic,
    level,
    question,
    options: Array.isArray(options) ? options : [],
    selected_index: selectedIndex,
  };
  if (typeof aiProvider === "string" && aiProvider.trim()) {
    payload.ai_provider = aiProvider;
  }

  const response = await fetch(`${API_BASE}/quiz/evaluate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const data = await response.json();
      if (data?.detail) detail = data.detail;
    } catch {
      // Keep generic message.
    }
    throw new Error(detail);
  }

  return response.json();
}

export async function getQuizAnalytics({ attempts, language, enableAi, aiProvider }) {
  const payload = {
    attempts: Array.isArray(attempts) ? attempts : [],
  };

  if (typeof language === "string" && language.trim()) {
    payload.language = language;
  }
  if (typeof enableAi === "boolean") {
    payload.enable_ai = enableAi;
  }
  if (typeof aiProvider === "string" && aiProvider.trim()) {
    payload.ai_provider = aiProvider;
  }

  const response = await fetch(`${API_BASE}/quiz/analytics`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const data = await response.json();
      if (data?.detail) detail = data.detail;
    } catch {
      // Keep generic message.
    }
    throw new Error(detail);
  }

  return response.json();
}

export async function getQuizMlInsights({ attempts, language }) {
  const payload = {
    attempts: Array.isArray(attempts) ? attempts : [],
  };

  if (typeof language === "string" && language.trim()) {
    payload.language = language;
  }

  const response = await fetch(`${API_BASE}/quiz/ml-insights`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const data = await response.json();
      if (data?.detail) detail = data.detail;
    } catch {
      // Keep generic message.
    }
    throw new Error(detail);
  }

  return response.json();
}

export async function getAnalyzeMlPatterns({ history, language }) {
  const payload = {
    history: Array.isArray(history) ? history : [],
  };

  if (typeof language === "string" && language.trim()) {
    payload.language = language;
  }

  const response = await fetch(`${API_BASE}/analyze/ml-patterns`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const data = await response.json();
      if (data?.detail) detail = data.detail;
    } catch {
      // Keep generic message for analyze ml patterns.
    }
    throw new Error(detail);
  }

  return response.json();
}
