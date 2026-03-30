import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { MessagesSquare, HelpCircle, CheckCircle2, XCircle, RefreshCw, ExternalLink, BookOpen } from 'lucide-react';

function toTitle(text) {
  return String(text || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function getQuestionDifficulty(type, severity) {
  const t = String(type || '').toLowerCase();
  const s = String(severity || '').toLowerCase();

  if (s === 'critical') return { label: 'Hard', tone: 'text-red-300 bg-red-900/40 border-red-700' };
  if (/security|performance|complex|design|architecture/.test(t) || s === 'high') {
    return { label: 'Hard', tone: 'text-red-300 bg-red-900/40 border-red-700' };
  }
  if (/runtime|exception|type|logic|semantic/.test(t) || s === 'medium') {
    return { label: 'Medium', tone: 'text-amber-300 bg-amber-900/40 border-amber-700' };
  }
  return { label: 'Easy', tone: 'text-emerald-300 bg-emerald-900/40 border-emerald-700' };
}

function getResourcesForIssue(issue, language) {
  const t = String(issue?.type || '').toLowerCase();
  const title = String(issue?.title || '').toLowerCase();
  const explanation = String(issue?.explanation || issue?.description || '').toLowerCase();
  const snippet = String(issue?.code_snippet || '').toLowerCase();
  const context = [t, title, explanation, snippet].join(' ');
  const lang = String(language || '').toLowerCase();

  const languageArticle = {
    python: { title: 'Python Errors And Exceptions', url: 'https://docs.python.org/3/tutorial/errors.html' },
    javascript: { title: 'JS Error Handling Guide', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Control_flow_and_error_handling' },
    typescript: { title: 'TypeScript Narrowing', url: 'https://www.typescriptlang.org/docs/handbook/2/narrowing.html' },
    java: { title: 'Java Exceptions Tutorial', url: 'https://docs.oracle.com/javase/tutorial/essential/exceptions/' },
    cpp: { title: 'C++ Exception Handling', url: 'https://en.cppreference.com/w/cpp/language/exceptions' },
    csharp: { title: 'C# Exceptions', url: 'https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/exceptions/' },
    go: { title: 'Go Errors Are Values', url: 'https://go.dev/blog/errors-are-values' },
    rust: { title: 'Rust Error Handling', url: 'https://doc.rust-lang.org/book/ch09-00-error-handling.html' },
  };

  const bySubError = [
    {
      match: /divide by zero|division by zero|\b1\s*\/\s*0\b|zerodivisionerror/,
      data: {
        articles: [
          languageArticle[lang] || { title: 'General Error Handling Patterns', url: 'https://martinfowler.com/articles/replaceThrowWithNotification.html' },
          { title: 'Defensive Programming In Practice', url: 'https://www.geeksforgeeks.org/software-engineering-defensive-programming/' },
        ],
      },
    },
    {
      match: /null pointer|null reference|none type|null dereference|nullptr|nil pointer/,
      data: {
        articles: [
          { title: 'Null Object Pattern (Martin Fowler)', url: 'https://martinfowler.com/eaaCatalog/specialCase.html' },
          { title: 'C++ Pointer Safety Basics', url: 'https://en.cppreference.com/w/cpp/language/pointer' },
        ],
      },
    },
    {
      match: /index out of range|out of bounds|indexerror|array index|vector\[\d+\]/,
      data: {
        articles: [
          { title: 'Python IndexError Guidance', url: 'https://docs.python.org/3/library/exceptions.html#IndexError' },
          { title: 'C++ std::vector Access And Bounds', url: 'https://en.cppreference.com/w/cpp/container/vector/at' },
        ],
      },
    },
    {
      match: /sql injection|injection|xss|csrf|command injection|unsafe query/,
      data: {
        articles: [
          { title: 'OWASP Injection Prevention Cheat Sheet', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Injection_Prevention_Cheat_Sheet.html' },
          { title: 'OWASP Top 10', url: 'https://owasp.org/www-project-top-ten/' },
        ],
      },
    },
    {
      match: /infinite loop|dead loop|while\s*\(\s*true\s*\)|recursionerror|stack overflow/,
      data: {
        articles: [
          { title: 'Python RecursionError', url: 'https://docs.python.org/3/library/exceptions.html#RecursionError' },
          { title: 'Java StackOverflowError', url: 'https://docs.oracle.com/javase/8/docs/api/java/lang/StackOverflowError.html' },
        ],
      },
    },
    {
      match: /type error|type mismatch|cannot convert|casting|invalid literal|classcastexception/,
      data: {
        articles: [
          { title: 'TypeScript Everyday Types', url: 'https://www.typescriptlang.org/docs/handbook/2/everyday-types.html' },
          { title: 'Python Built-in Types', url: 'https://docs.python.org/3/library/stdtypes.html' },
        ],
      },
    },
  ];

  const matchedSubError = bySubError.find((rule) => rule.match.test(context));
  if (matchedSubError) return matchedSubError.data;

  if (/security|inject|xss|csrf|auth|unsafe|vulnerab/.test(t)) {
    return {
      articles: [
        { title: 'OWASP Top 10', url: 'https://owasp.org/www-project-top-ten/' },
        { title: 'OWASP Cheat Sheet Series', url: 'https://cheatsheetseries.owasp.org/' },
      ],
    };
  }

  if (/performance|complex|loop|memory|latency|bottleneck/.test(t)) {
    return {
      articles: [
        { title: 'Big-O Cheat Sheet', url: 'https://www.bigocheatsheet.com/' },
        { title: 'How To Think About Time Complexity', url: 'https://www.freecodecamp.org/news/big-o-cheat-sheet-time-complexity-chart/' },
      ],
    };
  }

  if (/runtime|exception|zero|index|null|bounds|panic/.test(t)) {
    return {
      articles: [
        languageArticle[lang] || { title: 'General Error Handling Patterns', url: 'https://martinfowler.com/articles/replaceThrowWithNotification.html' },
        { title: 'Defensive Programming Techniques', url: 'https://www.geeksforgeeks.org/software-engineering-defensive-programming/' },
      ],
    };
  }

  if (/syntax|parse/.test(t)) {
    return {
      articles: [
        languageArticle[lang] || { title: 'Language Specification References', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference' },
        { title: 'Compiler Errors: Common Causes And Fixes', url: 'https://www.geeksforgeeks.org/what-are-compiler-errors/' },
      ],
    };
  }

  if (/type|casting|conversion/.test(t)) {
    return {
      articles: [
        { title: 'TypeScript Type Compatibility', url: 'https://www.typescriptlang.org/docs/handbook/type-compatibility.html' },
        languageArticle[lang] || { title: 'Language Type System Docs', url: 'https://docs.python.org/3/library/stdtypes.html' },
      ],
    };
  }

  if (/logic|semantic|condition|branch/.test(t)) {
    return {
      articles: [
        { title: 'Refactoring Conditional Logic', url: 'https://refactoring.guru/refactoring/techniques/simplifying-conditional-expressions' },
        { title: 'How To Write Better Unit Tests', url: 'https://martinfowler.com/articles/practical-test-pyramid.html' },
      ],
    };
  }

  return {
    articles: [
      languageArticle[lang] || { title: 'General Debugging Techniques', url: 'https://martinfowler.com/articles/nonDeterminism.html' },
      { title: 'Code Review Best Practices', url: 'https://google.github.io/eng-practices/review/reviewer/' },
    ],
  };
}

function buildInterviewerExpectation({ type, severity, line, title, explanation, fix }) {
  const typeText = String(type || '').toLowerCase();
  const severityText = String(severity || '').toLowerCase();

  const base = [
    `Point to the exact faulty line (${line}) and describe the broken behavior in one sentence.`,
    `Propose the smallest safe fix and explain why it removes the failure mode.`,
    'Name one normal-case and one edge-case test to prove the correction.',
  ];

  if (/security|inject|xss|csrf|auth|unsafe|vulnerab/.test(typeText)) {
    return [
      `Explain the exploit path for \"${title}\" and business impact clearly.`,
      'Apply defense-in-depth: validation, sanitization/encoding, and least privilege.',
      'Mention secure defaults plus a negative test that attempts the attack vector.',
      severityText === 'critical' ? 'Call out urgency, blast radius, and immediate containment steps.' : 'Prioritize remediation and include monitoring/logging for abuse detection.',
    ].join('\n');
  }

  if (/performance|complex|loop|memory|latency|bottleneck/.test(typeText)) {
    return [
      `Describe why \"${title}\" is inefficient and where the hot path is.`,
      'Compare before/after complexity and justify any tradeoffs in readability or memory.',
      'Show a concrete optimization and explain correctness is unchanged.',
      'Use benchmark-style validation (input scale, baseline, improved result).',
    ].join('\n');
  }

  if (/runtime|exception|zero|index|null|bounds|panic/.test(typeText) || /runtime|exception|zero|index|null|bounds/.test(String(explanation || '').toLowerCase())) {
    return [
      `Identify the runtime trigger at line ${line} and why it fails under specific input/state.`,
      'Add guard checks or safer access patterns and keep failure behavior predictable.',
      'Explain fallback/error-handling behavior for invalid inputs.',
      'Demonstrate with one failing test before and one passing test after the fix.',
    ].join('\n');
  }

  if (/syntax|parse/.test(typeText)) {
    return [
      'Locate the exact syntax violation and state the violated language rule.',
      'Correct only the malformed statement without changing program intent.',
      'Confirm parser/compiler success after the minimal patch.',
      'Provide a quick sanity run to verify behavior still matches expectations.',
    ].join('\n');
  }

  if (/type|casting|conversion/.test(typeText)) {
    return [
      'Explain the type mismatch and where the contract is violated.',
      'Fix by explicit conversion, stronger typing, or interface alignment.',
      'Mention how the fix prevents similar type regressions.',
      'Include one test for valid type flow and one for invalid input flow.',
    ].join('\n');
  }

  if (/style|quality|readab|naming|design|maintain/.test(typeText)) {
    return [
      `Explain why \"${title}\" hurts maintainability or readability.`,
      'Refactor with clear naming/structure while preserving behavior.',
      'Show how the change improves reviewability and future bug prevention.',
      'Validate with unchanged outputs and cleaner code paths.',
    ].join('\n');
  }

  if (severityText === 'critical' || severityText === 'high') {
    return [
      ...base,
      'Discuss risk impact and why this fix should be prioritized immediately.',
    ].join('\n');
  }

  return base.join('\n');
}

function buildQuestion(issue, idx, language) {
  const type = String(issue?.type || 'general_issue').toLowerCase();
  const title = issue?.title || toTitle(type);
  const line = issue?.line ?? 'N/A';
  const severity = String(issue?.severity || 'medium').toLowerCase();
  const explanation = issue?.explanation || issue?.description || 'No explanation available.';
  const fix = issue?.suggested_fix || issue?.fix || issue?.improved_code || 'No direct fix was provided.';
  const snippet = issue?.code_snippet || '';
  const languageName = toTitle(language || 'code');
  const severityPrefix = severity === 'critical'
    ? '[Critical Scenario] '
    : severity === 'high'
      ? '[High-Risk Scenario] '
      : '';

  let question = `${severityPrefix}Walk me through the root cause of this ${toTitle(type)} issue at line ${line} and provide a safe correction plan.`;
  let expectedPoints = [
    'Identify the immediate bug cause.',
    'Explain runtime impact and risk.',
    'Propose a concrete code-level fix.',
  ];

  if (/security|inject|xss|csrf|auth|unsafe|vulnerab/.test(type)) {
    question = `${severityPrefix}In this ${languageName} snippet, how could an attacker abuse this flaw and what layered mitigations would you implement first?`;
    expectedPoints = [
      'Describe exploit path and threat impact.',
      'Prioritize immediate containment + durable fix.',
      'Apply validation/sanitization/authorization controls.',
      'Define at least one abuse-case security test.',
    ];
  } else if (/performance|complex|loop|memory|latency|bottleneck/.test(type)) {
    question = `${severityPrefix}This looks like a performance hotspot in ${languageName}. How would you refactor it while preserving behavior, and what complexity change do you expect?`;
    expectedPoints = [
      'State current complexity and dominant cost.',
      'Propose a concrete optimization with new complexity.',
      'Discuss tradeoffs (memory/readability/maintainability).',
      'Explain how to benchmark before vs after.',
    ];
  } else if (/runtime|exception|zero|index|null|bounds|panic/.test(type)) {
    question = `${severityPrefix}What specific input/state triggers this runtime failure, and how would you make the code fail-safe?`;
    expectedPoints = [
      'Name exact trigger condition and failure mode.',
      'Add guard checks or safe access path.',
      'Define predictable error-handling behavior.',
      'Show failing-then-passing test evidence.',
    ];
  } else if (/syntax|parse/.test(type)) {
    question = `${severityPrefix}At line ${line}, what language rule is being violated, and what is the minimal syntax-safe patch?`;
    expectedPoints = [
      'Identify exact grammar/syntax violation.',
      'Provide minimal correction without changing intent.',
      'Confirm successful compile/parse after patch.',
    ];
  } else if (/type|casting|conversion/.test(type)) {
    question = `${severityPrefix}Where is the type contract broken here, and how would you redesign the types to prevent recurrence?`;
    expectedPoints = [
      'Pinpoint incompatible type flow.',
      'Fix with explicit conversion or stronger types/interfaces.',
      'Add tests for both valid and invalid type paths.',
    ];
  } else if (/logic|semantic|condition|branch/.test(type)) {
    question = `${severityPrefix}Why is this logic incorrect even if it compiles, and what test would expose the wrong behavior immediately?`;
    expectedPoints = [
      'Explain incorrect decision path/branching.',
      'Propose corrected algorithm/condition.',
      'Provide a test case that fails before and passes after.',
    ];
  } else if (/style|quality|readab|naming|design|maintain/.test(type)) {
    question = `${severityPrefix}How would you refactor this ${toTitle(type)} issue to improve maintainability without changing outputs?`;
    expectedPoints = [
      'Describe maintainability/readability pain point.',
      'Provide behavior-preserving refactor strategy.',
      'Mention reviewability and long-term reliability gains.',
    ];
  }

  if (severity === 'critical') {
    expectedPoints = [
      'Explain incident-level impact and blast radius.',
      ...expectedPoints,
      'Describe rollback/containment strategy if fix is delayed.',
    ];
  }

  const answer = [
    `Issue: ${title} (Severity: ${toTitle(severity)})`,
    `Root Cause: ${explanation}`,
    `Fix Strategy: ${fix}`,
    'Validation: Add at least 2 edge-case tests and 1 normal-case test to confirm behavior remains correct.',
  ].join('\n');

  const errorWhere = [
    `Line: ${line}`,
    snippet ? `Code: ${snippet}` : 'Code: Not provided in report',
  ].join('\n');

  const interviewerExpectation = buildInterviewerExpectation({
    type,
    severity,
    line,
    title,
    explanation,
    fix,
  });

  const resources = getResourcesForIssue(issue, language);

  return {
    id: `${type}-${idx}`,
    type,
    severity,
    difficulty: getQuestionDifficulty(type, severity),
    title,
    line,
    errorWhat: explanation,
    errorWhere,
    interviewerExpectation,
    resources,
    question,
    expectedPoints,
    answer,
  };
}

function severityTone(sev) {
  const s = String(sev || '').toLowerCase();
  if (s === 'critical') return 'text-red-400';
  if (s === 'high') return 'text-orange-400';
  if (s === 'medium') return 'text-yellow-400';
  return 'text-blue-400';
}

export default function InterviewMode({ issues, language }) {
  const safeIssues = Array.isArray(issues) ? issues : [];
  if (safeIssues.length === 0) return null;

  const questions = useMemo(() => safeIssues.slice(0, 6).map((issue, idx) => buildQuestion(issue, idx, language)), [safeIssues, language]);
  const [revealedIds, setRevealedIds] = useState([]);
  const [completedIds, setCompletedIds] = useState([]);

  const toggleReveal = (id) => {
    setRevealedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleComplete = (id) => {
    setCompletedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const resetRound = () => {
    setRevealedIds([]);
    setCompletedIds([]);
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="card p-6"
    >
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <MessagesSquare size={18} className="text-fuchsia-400" />
          <h3 className="subsection-title mb-0">Interview Mode</h3>
        </div>
        <button
          onClick={resetRound}
          className="btn-small inline-flex items-center gap-1"
        >
          <RefreshCw size={13} /> Reset Round
        </button>
      </div>

      <div className="bg-slate-900/60 border border-slate-700 rounded-xl p-4 mb-4 flex flex-wrap items-center gap-4 text-sm">
        <p className="text-slate-300">Language: <span className="text-white font-medium">{toTitle(language)}</span></p>
        <p className="text-slate-300">Questions: <span className="text-white font-medium">{questions.length}</span></p>
        <p className="text-slate-300">Completed: <span className="text-emerald-400 font-medium">{completedIds.length}</span></p>
      </div>

      <div className="space-y-3">
        {questions.map((q, index) => {
          const isOpen = revealedIds.includes(q.id);
          const isDone = completedIds.includes(q.id);

          return (
            <div key={q.id} className="bg-slate-900/60 border border-slate-700 rounded-xl p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500 mb-1">Q{index + 1}</p>
                  <p className="text-sm text-white leading-relaxed">{q.question}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <p className={`text-xs ${severityTone(q.severity)}`}>
                      Topic: {toTitle(q.type)} • Severity: {toTitle(q.severity)}
                    </p>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border ${q.difficulty.tone}`}>
                      Difficulty: {q.difficulty.label}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => toggleComplete(q.id)}
                    className={`btn-small inline-flex items-center gap-1 ${isDone ? 'border-emerald-500 text-emerald-300' : ''}`}
                  >
                    {isDone ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                    {isDone ? 'Done' : 'Mark Done'}
                  </button>
                  <button
                    onClick={() => toggleReveal(q.id)}
                    className="btn-small inline-flex items-center gap-1"
                  >
                    <HelpCircle size={13} /> {isOpen ? 'Hide Answer' : 'Show Answer'}
                  </button>
                </div>
              </div>

              <div className="mt-3 grid md:grid-cols-3 gap-3">
                <div className="bg-slate-950/60 border border-slate-700 rounded-lg p-3">
                  <p className="text-xs text-cyan-400 uppercase tracking-wide mb-1">What Is The Error</p>
                  <p className="text-sm text-slate-200 leading-6">{q.errorWhat}</p>
                </div>
                <div className="bg-slate-950/60 border border-slate-700 rounded-lg p-3">
                  <p className="text-xs text-amber-400 uppercase tracking-wide mb-1">Where Is The Error</p>
                  <pre className="text-xs text-slate-200 whitespace-pre-wrap m-0">{q.errorWhere}</pre>
                </div>
                <div className="bg-slate-950/60 border border-slate-700 rounded-lg p-3">
                  <p className="text-xs text-emerald-400 uppercase tracking-wide mb-1">Interviewer Expects</p>
                  <pre className="text-xs text-slate-200 whitespace-pre-wrap m-0">{q.interviewerExpectation}</pre>
                </div>
              </div>

              <div className="mt-3 border-t border-slate-700/60 pt-3">
                <p className="text-xs text-slate-500 uppercase tracking-wide mb-2">What interviewer expects</p>
                <ul className="space-y-1">
                  {q.expectedPoints.map((point, i) => (
                    <li key={i} className="text-sm text-slate-300">{i + 1}. {point}</li>
                  ))}
                </ul>
              </div>

              {isOpen && (
                <div className="mt-3 border-t border-slate-700/60 pt-3">
                  <p className="text-xs text-fuchsia-400 uppercase tracking-wide mb-2">Model Answer</p>
                  <pre className="bg-slate-950/70 rounded p-3 text-xs text-slate-200 whitespace-pre-wrap overflow-auto max-h-56">
                    {q.answer}
                  </pre>
                </div>
              )}

              <div className="mt-3 border-t border-slate-700/60 pt-3">
                <p className="text-xs text-slate-500 uppercase tracking-wide mb-2">Recommended Materials For This Error</p>
                <div className="grid md:grid-cols-2 gap-3">
                  <div className="bg-slate-950/60 border border-slate-700 rounded-lg p-3">
                    <p className="text-xs text-cyan-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                      <BookOpen size={12} /> Articles
                    </p>
                    <ul className="space-y-1.5">
                      {q.resources.articles.map((item) => (
                        <li key={item.url}>
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm text-slate-200 hover:text-cyan-300 inline-flex items-center gap-1.5"
                          >
                            <ExternalLink size={12} />
                            {item.title}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>

                </div>
              </div>
            </div>
          );
        })}
      </div>
    </motion.section>
  );
}
