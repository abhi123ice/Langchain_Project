function normalizeText(value) {
  return String(value || '').toLowerCase();
}

function uniq(items) {
  return Array.from(new Set(items.filter(Boolean)));
}

function inferTopicCandidates(language, issues, report, mlPatterns) {
  const issueText = [
    ...(Array.isArray(issues) ? issues.flatMap((issue) => [issue?.type, issue?.title, issue?.explanation, issue?.description, issue?.fix]) : []),
    ...(Array.isArray(mlPatterns?.focus_areas) ? mlPatterns.focus_areas : []),
    ...(Array.isArray(mlPatterns?.personal_weaknesses) ? mlPatterns.personal_weaknesses : []),
    report?.overview?.summary,
    report?.ai_review?.summary,
  ].map(normalizeText).join(' ');

  const candidates = [];

  if (/syntax|naming|scope|variable|undefined|reference|binding|import|module/.test(issueText)) {
    candidates.push('basics');
  }
  if (/loop|iteration|nested loop|boundary|index|range/.test(issueText)) {
    candidates.push('loops');
  }
  if (/array|list|map|dictionary|set|collection|type|schema|null|none|undefined/.test(issueText)) {
    candidates.push('data_types');
  }
  if (/condition|branch|guard clause|boolean|comparison/.test(issueText)) {
    candidates.push('conditionals');
  }
  if (/function|argument|parameter|return|signature|pure logic/.test(issueText)) {
    candidates.push('functions');
  }
  if (/class|object|encapsulation|inheritance|method/.test(issueText)) {
    candidates.push('oop');
  }
  if (/exception|error handling|throw|catch|panic|recover|result/.test(issueText)) {
    candidates.push('exceptions');
  }
  if (/file|stream|io|buffer/.test(issueText)) {
    candidates.push('file_handling');
  }
  if (/test|regression|edge case|coverage/.test(issueText)) {
    candidates.push('testing');
  }
  if (/performance|optimi|complexity|memory|latency|allocation/.test(issueText)) {
    if (language === 'javascript') candidates.push('node_runtime');
    else if (language === 'typescript') candidates.push('ts_tooling');
    else if (language === 'java') candidates.push('jvm_memory');
    else if (language === 'cpp') candidates.push('stl_algorithms');
    else if (language === 'csharp') candidates.push('linq');
    else if (language === 'go') candidates.push('go_tooling');
    else if (language === 'rust') candidates.push('ownership_borrowing');
    else candidates.push('loops');
  }
  if (/async|await|promise|concurrency|thread|goroutine|channel/.test(issueText)) {
    if (language === 'javascript') candidates.push('async_patterns');
    if (language === 'csharp') candidates.push('async_await');
    if (language === 'java') candidates.push('concurrency');
    if (language === 'go') candidates.push('goroutines_channels');
  }
  if (/type safety|strict null|generic|interface|type system/.test(issueText) && language === 'typescript') {
    candidates.push('type_system');
  }

  return uniq(candidates);
}

function buildSkillMap(issues, mlPatterns) {
  const issueList = Array.isArray(issues) ? issues : [];
  const issueText = issueList.flatMap((issue) => [issue?.type, issue?.title, issue?.explanation, issue?.description]).map(normalizeText).join(' ');
  const penalties = {
    fundamentals: /syntax|scope|undefined|import|naming|semantic/.test(issueText) ? 18 : 6,
    debugging: /runtime|logical|exception|error handling|trace|edge case/.test(issueText) ? 18 : 6,
    problemSolving: /logical|algorithm|loop|boundary|condition/.test(issueText) ? 18 : 8,
    codeQuality: /design|style|maintain|function|class|readability/.test(issueText) ? 16 : 8,
    performance: /performance|complexity|memory|latency|bottleneck/.test(issueText) ? 20 : 8,
  };

  const trendBonus = mlPatterns?.score_trend === 'improving' ? 6 : mlPatterns?.score_trend === 'declining' ? -6 : 0;
  const avgScore = Number(mlPatterns?.avg_score || 70);
  const scoreBias = Math.round((avgScore - 65) * 0.2);

  return [
    { key: 'fundamentals', label: 'Fundamentals', score: Math.max(20, Math.min(95, 78 - penalties.fundamentals + trendBonus + scoreBias)) },
    { key: 'debugging', label: 'Debugging', score: Math.max(20, Math.min(95, 76 - penalties.debugging + trendBonus + scoreBias)) },
    { key: 'problemSolving', label: 'Problem Solving', score: Math.max(20, Math.min(95, 74 - penalties.problemSolving + trendBonus + scoreBias)) },
    { key: 'codeQuality', label: 'Code Quality', score: Math.max(20, Math.min(95, 80 - penalties.codeQuality + trendBonus + scoreBias)) },
    { key: 'performance', label: 'Performance', score: Math.max(20, Math.min(95, 72 - penalties.performance + trendBonus + scoreBias)) },
  ];
}

function topIssue(issues) {
  if (!Array.isArray(issues) || issues.length === 0) return null;
  const severityWeight = { critical: 4, high: 3, medium: 2, low: 1 };
  return [...issues]
    .sort((a, b) => (severityWeight[String(b?.severity || '').toLowerCase()] || 0) - (severityWeight[String(a?.severity || '').toLowerCase()] || 0))[0];
}

export function buildStudentPlan({ language, issues, report, mlPatterns }) {
  const top = topIssue(issues);
  const candidates = inferTopicCandidates(language, issues, report, mlPatterns);
  const practiceTopic = candidates[0] || 'basics';
  const focusLabel = String(practiceTopic).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const topPattern = mlPatterns?.recurring_patterns?.[0]?.label || mlPatterns?.focus_areas?.[0] || top?.type || 'fundamentals';
  const urgency = mlPatterns?.risk_label === 'high'
    ? 'High priority: repeated issues are slowing progress.'
    : mlPatterns?.risk_label === 'medium'
      ? 'Moderate priority: good progress, but one weak area is repeating.'
      : 'Low risk: you can focus on sharpening one concept at a time.';

  const actionItems = uniq([
    top ? `Fix the highest-impact issue first: ${top.title || top.type || 'current blocker'}.` : 'Review the latest analysis before writing the next solution.',
    `Practice ${focusLabel} next to convert this feedback into repetition-based learning.`,
    mlPatterns?.score_trend === 'declining'
      ? 'Slow down on the next attempt and validate assumptions with one small test before running the whole solution.'
      : 'Keep momentum by solving one more problem in the same area while the concept is fresh.',
    String(topPattern).toLowerCase().includes('performance')
      ? 'Benchmark or reason about time complexity before refactoring hot paths.'
      : 'Write one edge-case test for the pattern that repeats most often.',
  ]).slice(0, 4);

  const reflectionPrompts = uniq([
    top ? `What assumption caused the ${top.title || top.type || 'top issue'}?` : 'What part of the solution felt uncertain while you were writing it?',
    `How would you explain the correct approach for ${focusLabel} to another student in two sentences?`,
    'What test case would have exposed this problem earlier?',
  ]).slice(0, 3);

  const hints = [
    top ? `Inspect the code around line ${top.line ?? 'the reported line'} and look for the smallest incorrect assumption.` : 'Start from the first reported issue and verify the surrounding control flow.',
    top?.explanation || top?.description || 'Compare the current behavior against the intended behavior before editing.',
    top?.suggested_fix || top?.fix || 'Try a minimal fix first, then re-run the same scenario and one edge case.',
  ];

  return {
    practiceTopic,
    focusLabel,
    urgency,
    topPattern: String(topPattern).replace(/_/g, ' '),
    actionItems,
    reflectionPrompts,
    skillMap: buildSkillMap(issues, mlPatterns),
    guidedHints: hints,
  };
}