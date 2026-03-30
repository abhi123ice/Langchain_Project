import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { BookCheck, CheckCircle2, XCircle, Trophy, RotateCcw } from 'lucide-react';
import { evaluateQuizAnswer, getQuizAnalytics } from '../api';
import { loadSettings } from './Settings';
import { useSearchParams } from 'react-router-dom';

const QUIZ_HISTORY_KEY = 'practice_quiz_history_v1';

function toTitle(text) {
  return String(text || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function loadQuizHistory() {
  try {
    const raw = localStorage.getItem(QUIZ_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveQuizAttempt(attempt) {
  try {
    const current = loadQuizHistory();
    const next = [...current, attempt].slice(-300);
    localStorage.setItem(QUIZ_HISTORY_KEY, JSON.stringify(next));
    return next;
  } catch {
    return loadQuizHistory();
  }
}

function q(id, level, question, options, answerIndex, explanation) {
  const rawOptions = Array.isArray(options) ? options.map((item) => String(item ?? '').trim()) : [];
  const fallbackAnswer = rawOptions[answerIndex] || rawOptions[0] || 'Correct option';
  const normalized = [];
  const seen = new Set();
  let normalizedAnswerIndex = 0;

  rawOptions.forEach((text, idx) => {
    const value = text || `Option ${idx + 1}`;
    const key = value.toLowerCase();
    if (!seen.has(key)) {
      if (idx === answerIndex) {
        normalizedAnswerIndex = normalized.length;
      }
      seen.add(key);
      normalized.push(value);
      return;
    }

    if (idx === answerIndex) {
      normalizedAnswerIndex = normalized.findIndex((item) => item.toLowerCase() === key);
      if (normalizedAnswerIndex < 0) normalizedAnswerIndex = 0;
    }
  });

  const fillers = [
    `Not ${fallbackAnswer}`,
    'Only in rare edge cases',
    'Cannot be determined from context',
    'None of the above',
    'All of the above',
  ];

  for (const filler of fillers) {
    if (normalized.length >= 4) break;
    const key = filler.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(filler);
    }
  }

  while (normalized.length < 4) {
    const placeholder = `Option ${normalized.length + 1}`;
    const key = placeholder.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(placeholder);
    }
  }

  if (normalized.length > 4) {
    const answerText = normalized[normalizedAnswerIndex] || fallbackAnswer;
    const head = normalized.slice(0, 4);
    const existingAnswerIndex = head.findIndex((item) => item === answerText);
    if (existingAnswerIndex >= 0) {
      normalizedAnswerIndex = existingAnswerIndex;
      return { id, level, question, options: head, answerIndex: normalizedAnswerIndex, explanation };
    }
    head[3] = answerText;
    normalizedAnswerIndex = 3;
    return { id, level, question, options: head, answerIndex: normalizedAnswerIndex, explanation };
  }

  return { id, level, question, options: normalized, answerIndex: normalizedAnswerIndex, explanation };
}

function buildCoreBank(languageKey, cfg) {
  const basics = [
    q(`${languageKey}-b1`, 'basic', `Which symbol is used for assignment in ${cfg.label}?`, ['==', ':=', cfg.assignment, '=>'], 2, `${cfg.label} uses ${cfg.assignment} for assignment.`),
    q(`${languageKey}-b2`, 'basic', `Which keyword defines a function in ${cfg.label}?`, [cfg.fnWrong1, cfg.fnKeyword, cfg.fnWrong2, cfg.fnWrong3], 1, `Functions are declared with ${cfg.fnKeyword}.`),
    q(`${languageKey}-b3`, 'basic', `How do you write a single-line comment in ${cfg.label}?`, ['//', '#', cfg.commentToken, '/* */'], 2, `Use ${cfg.commentToken} for single-line comments.`),
    q(`${languageKey}-b4`, 'basic', `Which value usually represents "no value" in ${cfg.label}?`, cfg.nullOptions, cfg.nullAnswer, cfg.nullExplanation),
    q(`${languageKey}-b5`, 'basic', `Which statement best describes ${cfg.label}?`, cfg.langNatureOptions, cfg.langNatureAnswer, cfg.langNatureExplanation),

    q(`${languageKey}-b6`, 'intermediate', `Which is the idiomatic loop form in ${cfg.label} for collections?`, cfg.loopFormOptions, cfg.loopFormAnswer, cfg.loopFormExplanation),
    q(`${languageKey}-b7`, 'intermediate', `Which operator checks equality in ${cfg.label}?`, cfg.equalsOptions, cfg.equalsAnswer, cfg.equalsExplanation),
    q(`${languageKey}-b8`, 'intermediate', `Which option is most commonly used for string interpolation in ${cfg.label}?`, cfg.interpolationOptions, cfg.interpolationAnswer, cfg.interpolationExplanation),
    q(`${languageKey}-b9`, 'intermediate', `Which is true about boolean false in ${cfg.label}?`, cfg.falseOptions, cfg.falseAnswer, cfg.falseExplanation),
    q(`${languageKey}-b10`, 'intermediate', `Which statement about function returns in ${cfg.label} is correct?`, cfg.returnOptions, cfg.returnAnswer, cfg.returnExplanation),

    q(`${languageKey}-b11`, 'advanced', `Which is a best practice for readable ${cfg.label} code?`, ['Use clear names and small functions', 'Use one-letter names everywhere', 'Avoid functions', 'Avoid comments entirely'], 0, 'Readability improves with meaningful names and focused functions.'),
    q(`${languageKey}-b12`, 'advanced', `What is most important when refactoring ${cfg.label} code?`, ['Change behavior aggressively', 'Preserve behavior and improve structure', 'Remove all error handling', 'Inline everything'], 1, 'Refactoring should preserve behavior while improving design.'),
    q(`${languageKey}-b13`, 'advanced', `What should be checked after fixing a bug in ${cfg.label}?`, ['Only formatting', 'No further checks', 'Regression and edge-case tests', 'Only variable names'], 2, 'Always validate fixes with regression and edge-case tests.'),
    q(`${languageKey}-b14`, 'advanced', `Which strategy reduces future defects most?`, ['Ignore warnings', 'Add focused tests + reviews', 'Avoid version control', 'Skip code reviews'], 1, 'Testing and review reduce defect rates significantly.'),
    q(`${languageKey}-b15`, 'advanced', `Which design choice improves maintainability?`, ['High coupling', 'Low cohesion', 'Modular components', 'Hidden side effects'], 2, 'Modular, cohesive design improves maintainability.'),
  ];

  const dataTypes = [
    q(`${languageKey}-d1`, 'basic', `Which type stores whole numbers in ${cfg.label}?`, cfg.intTypeOptions, cfg.intTypeAnswer, cfg.intTypeExplanation),
    q(`${languageKey}-d2`, 'basic', `Which type stores decimal values in ${cfg.label}?`, cfg.floatTypeOptions, cfg.floatTypeAnswer, cfg.floatTypeExplanation),
    q(`${languageKey}-d3`, 'basic', `Which type stores true/false values in ${cfg.label}?`, cfg.boolTypeOptions, cfg.boolTypeAnswer, cfg.boolTypeExplanation),
    q(`${languageKey}-d4`, 'basic', `Which structure is key-value mapping in ${cfg.label}?`, cfg.mapTypeOptions, cfg.mapTypeAnswer, cfg.mapTypeExplanation),
    q(`${languageKey}-d5`, 'basic', `Which structure is best for ordered items in ${cfg.label}?`, cfg.listTypeOptions, cfg.listTypeAnswer, cfg.listTypeExplanation),

    q(`${languageKey}-d6`, 'intermediate', `What is safest when converting user input types in ${cfg.label}?`, ['Assume valid input always', 'Use guarded parsing/validation', 'Disable type checks', 'Cast blindly'], 1, 'Use validation and guarded conversion for reliability.'),
    q(`${languageKey}-d7`, 'intermediate', `Which approach avoids missing-key crashes in map lookups?`, ['Direct index only', 'Safe lookup with default/check', 'Disable maps', 'Cast keys blindly'], 1, 'Safe lookup methods prevent missing-key failures.'),
    q(`${languageKey}-d8`, 'intermediate', `Which statement about mutability is correct?`, ['All types are mutable', 'No type is mutable', 'Some types are mutable and some immutable', 'Mutability never matters'], 2, 'Languages usually have both mutable and immutable types.'),
    q(`${languageKey}-d9`, 'intermediate', `Which helps avoid type-related runtime errors?`, ['Type validation near boundaries', 'Ignore null checks', 'Disable linting', 'Use random casts'], 0, 'Validate and normalize types at input boundaries.'),
    q(`${languageKey}-d10`, 'intermediate', `Which is best for uniqueness checks?`, ['List/array scan only', 'Set/hash set', 'String conversion', 'Nested loops always'], 1, 'Set-like structures are optimized for membership checks.'),

    q(`${languageKey}-d11`, 'advanced', `What should you prioritize in large data processing?`, ['No constraints', 'Type safety + memory-awareness', 'Only syntax style', 'Only naming'], 1, 'Balancing type correctness and memory usage is critical.'),
    q(`${languageKey}-d12`, 'advanced', `How should schema evolution be handled safely?`, ['Break old contracts', 'Use versioning and compatibility checks', 'Avoid validation', 'Never change schemas'], 1, 'Versioning and compatibility protect downstream consumers.'),
    q(`${languageKey}-d13`, 'advanced', `Best way to prevent null-related failures?`, ['Assume non-null', 'Use defensive checks / optional patterns', 'Disable exceptions', 'Ignore warnings'], 1, 'Defensive null handling reduces production failures.'),
    q(`${languageKey}-d14`, 'advanced', `What improves serialization reliability?`, ['Implicit assumptions', 'Explicit schema + validation', 'No tests', 'Runtime guessing'], 1, 'Explicit schemas and validation reduce interoperability issues.'),
    q(`${languageKey}-d15`, 'advanced', `Which data handling strategy scales best?`, ['Duplicate whole datasets', 'Normalize + indexed access patterns', 'Always nested loops', 'Store everything as strings'], 1, 'Normalized and indexed access patterns scale better.'),
  ];

  const loops = [
    q(`${languageKey}-l1`, 'basic', `Which statement exits a loop immediately in ${cfg.label}?`, cfg.breakOptions, cfg.breakAnswer, cfg.breakExplanation),
    q(`${languageKey}-l2`, 'basic', `Which statement skips to the next loop iteration in ${cfg.label}?`, cfg.continueOptions, cfg.continueAnswer, cfg.continueExplanation),
    q(`${languageKey}-l3`, 'basic', `What is a common cause of infinite loops?`, ['Updating loop condition properly', 'Never updating loop condition', 'Using collections', 'Using functions'], 1, 'Infinite loops often happen when termination state never changes.'),
    q(`${languageKey}-l4`, 'basic', `What should loops usually optimize for first?`, ['Random behavior', 'Readability and correctness', 'Maximum nesting', 'No termination condition'], 1, 'Correct, readable loops are easier to validate and optimize.'),
    q(`${languageKey}-l5`, 'basic', `Which loop strategy is safest for unknown-length input streams?`, ['No checks', 'Condition-based loop with clear exit', 'Infinite loop without break', 'Hardcoded fixed loop only'], 1, 'Condition-driven loops with clear exits are safer.'),

    q(`${languageKey}-l6`, 'intermediate', `How do you reduce nested-loop cost in many cases?`, ['Add more nesting', 'Use hash/set lookups', 'Disable loops', 'Use recursion always'], 1, 'Hash/set lookups often replace expensive nested scans.'),
    q(`${languageKey}-l7`, 'intermediate', `What is loop invariant used for?`, ['UI styling', 'Reasoning about correctness', 'Memory allocation only', 'Syntax formatting'], 1, 'Invariants help prove loop correctness.'),
    q(`${languageKey}-l8`, 'intermediate', `Which approach improves loop reliability?`, ['Implicit side effects', 'Explicit loop state updates', 'Hidden global writes', 'Ignoring termination'], 1, 'Explicit state updates prevent subtle bugs.'),
    q(`${languageKey}-l9`, 'intermediate', `When optimizing loops, what must be preserved?`, ['Only speed', 'Behavioral correctness', 'Only memory', 'Only naming style'], 1, 'Optimizations must preserve behavior.'),
    q(`${languageKey}-l10`, 'intermediate', `Which loop pattern improves readability for transforms?`, ['Manual index mutation everywhere', 'Declarative transform style/comprehension', 'Deeply nested conditionals', 'Single giant loop'], 1, 'Declarative transform style is often clearer.'),

    q(`${languageKey}-l11`, 'advanced', `What should be measured before/after loop optimization?`, ['Only LOC', 'Runtime and memory under representative input', 'Only compile time', 'Nothing'], 1, 'Benchmark with realistic inputs to validate improvements.'),
    q(`${languageKey}-l12`, 'advanced', `Which is best for early exit in multi-stage processing?`, ['No exit strategy', 'Guard clauses and short-circuiting', 'Deep nesting always', 'Global flags only'], 1, 'Guard clauses simplify control flow and reduce unnecessary work.'),
    q(`${languageKey}-l13`, 'advanced', `How do you avoid hidden performance regressions?`, ['Skip profiling', 'Add regression benchmarks in CI', 'Disable tests', 'Random sampling only'], 1, 'Automated benchmarks catch regressions early.'),
    q(`${languageKey}-l14`, 'advanced', `Which is a robust approach for loop-heavy code reviews?`, ['Focus only on style', 'Check complexity, boundaries, and invariants', 'Ignore edge cases', 'Ignore data size'], 1, 'Review both correctness and complexity risks.'),
    q(`${languageKey}-l15`, 'advanced', `What is the best outcome of loop refactoring?`, ['Faster but incorrect code', 'Correct code with improved clarity/performance', 'Longer code always', 'More side effects'], 1, 'Refactoring should improve quality without changing intended behavior.'),
  ];

  return { basics, data_types: dataTypes, loops };
}

function buildPythonExtendedTopics() {
  const topics = {
    conditionals: [],
    functions: [],
    oop: [],
    exceptions: [],
    file_handling: [],
    comprehensions: [],
    modules_packages: [],
    iterators_generators: [],
    decorators: [],
    testing: [],
  };

  const defs = {
    conditionals: {
      label: 'Conditionals',
      prompts: [
        'Which branch runs when no prior condition matches?',
        'Which operator combines two required conditions?',
        'What is a guard clause primarily used for?',
        'Why avoid deeply nested conditionals?',
        'What must remain unchanged after conditional refactor?',
      ],
      answers: ['else', 'and', 'early exits for invalid states', 'readability and maintainability', 'behavioral correctness'],
    },
    functions: {
      label: 'Functions',
      prompts: [
        'What is the benefit of small focused functions?',
        'When are default arguments useful?',
        'Why separate pure logic from side effects?',
        'What helps function contracts stay clear?',
        'What should tests cover for functions?',
      ],
      answers: ['better reuse and testability', 'optional parameter behavior', 'predictability and easier testing', 'explicit parameters/returns', 'normal + edge cases'],
    },
    oop: {
      label: 'OOP',
      prompts: [
        'What is encapsulation mainly for?',
        'When should inheritance be used carefully?',
        'What does polymorphism enable?',
        'Why keep class responsibilities focused?',
        'What improves class design over time?',
      ],
      answers: ['protecting internal state', 'to avoid tight coupling hierarchies', 'interchangeable behavior via common contracts', 'maintainability and clarity', 'iterative refactoring and tests'],
    },
    exceptions: {
      label: 'Exceptions',
      prompts: [
        'Why catch specific exceptions instead of broad except?',
        'What should happen after handling an unrecoverable error?',
        'When are custom exceptions useful?',
        'What belongs in an error message?',
        'How do you validate exception handling quality?',
      ],
      answers: ['to avoid hiding unrelated bugs', 'propagate or fail predictably', 'domain-specific failure contracts', 'actionable context', 'negative-path tests'],
    },
    file_handling: {
      label: 'File Handling',
      prompts: [
        'Why use context managers for file I/O?',
        'What is key for large file processing?',
        'How should missing-file errors be handled?',
        'What prevents data corruption on writes?',
        'What improves file pipeline reliability?',
      ],
      answers: ['automatic resource cleanup', 'streaming instead of full load', 'graceful fallback and clear message', 'atomic/validated write flow', 'input validation and retry strategy'],
    },
    comprehensions: {
      label: 'Comprehensions',
      prompts: [
        'When are comprehensions most appropriate?',
        'What is a readability warning sign for comprehensions?',
        'How to include filtering in a comprehension?',
        'Why avoid overly clever one-liners?',
        'How to validate comprehension refactors?',
      ],
      answers: ['simple transformations/filters', 'multiple nested conditions', 'inline predicate condition', 'maintainability concerns', 'compare output parity tests'],
    },
    modules_packages: {
      label: 'Modules & Packages',
      prompts: [
        'Why split code into modules?',
        'What causes circular import issues?',
        'How should package boundaries be organized?',
        'What import style helps readability?',
        'How to keep module APIs stable?',
      ],
      answers: ['separation of concerns', 'mutual top-level dependencies', 'by cohesive responsibilities', 'explicit and predictable imports', 'clear public interfaces and tests'],
    },
    iterators_generators: {
      label: 'Iterators & Generators',
      prompts: [
        'Why use generators for large datasets?',
        'What does yield provide?',
        'What ends iterator consumption?',
        'How do lazy pipelines help performance?',
        'What should be tested in generator logic?',
      ],
      answers: ['memory-efficient lazy evaluation', 'incremental value production', 'StopIteration / natural exhaustion', 'avoid unnecessary materialization', 'ordering + edge-case termination'],
    },
    decorators: {
      label: 'Decorators',
      prompts: [
        'What is a decorator fundamentally?',
        'Why use functools.wraps?',
        'When are parameterized decorators useful?',
        'What is a common decorator pitfall?',
        'How to test decorator behavior safely?',
      ],
      answers: ['function transformation wrapper', 'preserve metadata and debuggability', 'configurable cross-cutting behavior', 'hidden control-flow complexity', 'test wrapped and unwrapped paths'],
    },
    testing: {
      label: 'Testing',
      prompts: [
        'What is the main goal of unit tests?',
        'Why include edge cases in tests?',
        'When should mocks be used?',
        'What indicates a brittle test suite?',
        'How do you balance test pyramid layers?',
      ],
      answers: ['validate small units deterministically', 'catch boundary-condition defects', 'to isolate external dependencies', 'tests failing for non-behavioral changes', 'more unit tests, focused integration/e2e'],
    },
  };

  Object.entries(defs).forEach(([topicKey, data]) => {
    const rows = [];
    const wrong = [
      'It is never recommended in production.',
      'It only matters for code style.',
      'It is unrelated to correctness.',
    ];

    data.prompts.forEach((prompt, idx) => {
      const answer = data.answers[idx];
      rows.push(
        q(`py-${topicKey}-${idx + 1}b`, 'basic', `${data.label}: ${prompt}`, [answer, wrong[0], wrong[1], wrong[2]], 0, `${data.label}: ${answer}.`),
        q(`py-${topicKey}-${idx + 1}i`, 'intermediate', `${data.label} (intermediate): ${prompt}`, [wrong[1], answer, wrong[0], wrong[2]], 1, `${data.label}: ${answer}.`),
        q(`py-${topicKey}-${idx + 1}a`, 'advanced', `${data.label} (advanced): ${prompt}`, [wrong[2], wrong[1], answer, wrong[0]], 2, `${data.label}: ${answer}.`),
      );
    });

    topics[topicKey] = rows;
  });

  return topics;
}

function buildNonPythonExtendedTopics() {
  const defsByLanguage = {
    javascript: {
      async_patterns: {
        label: 'Async Patterns',
        prompts: [
          'What is the main benefit of async/await over nested callbacks?',
          'When should Promise.all be used?',
          'Why is error handling important in async flows?',
          'What should be avoided in long async chains?',
          'What validates async reliability before release?',
        ],
        answers: [
          'clearer control flow and readability',
          'independent async tasks that can run in parallel',
          'preventing silent failures and debugging blind spots',
          'unbounded hidden side effects',
          'tests for success, timeout, and rejection paths',
        ],
      },
      dom_browser: {
        label: 'DOM & Browser APIs',
        prompts: [
          'Why prefer event delegation in dynamic UIs?',
          'What is a key reason to debounce rapid input handlers?',
          'How should browser storage usage be designed?',
          'Why minimize direct DOM mutations in loops?',
          'What helps prevent cross-browser regressions?',
        ],
        answers: [
          'better performance with fewer listeners',
          'to reduce unnecessary expensive handler executions',
          'with explicit schema, limits, and fallback behavior',
          'to avoid layout thrashing and jank',
          'automated cross-browser test coverage',
        ],
      },
      node_runtime: {
        label: 'Node Runtime',
        prompts: [
          'What is a core principle for event-loop friendly code?',
          'When should streaming be preferred over full buffering?',
          'Why should process-level error hooks be monitored?',
          'What should API handlers return on operational errors?',
          'How is Node service stability improved over time?',
        ],
        answers: [
          'avoid blocking operations on the main thread',
          'large payload or continuous data processing scenarios',
          'to capture unhandled failure signals early',
          'consistent status codes with actionable messages',
          'profiling, observability, and regression tests',
        ],
      },
    },
    typescript: {
      type_system: {
        label: 'Type System',
        prompts: [
          'Why are precise types better than broad any usage?',
          'What does strict null checking primarily protect against?',
          'When are union types most useful?',
          'Why model domain objects with explicit interfaces?',
          'What confirms a type refactor is safe?',
        ],
        answers: [
          'earlier defect detection and safer refactors',
          'runtime null/undefined access failures',
          'representing multiple valid value shapes',
          'clear contracts and maintainable boundaries',
          'passing compile checks and behavior tests',
        ],
      },
      generics: {
        label: 'Generics',
        prompts: [
          'What is the main value of generics in APIs?',
          'Why constrain generic parameters with extends?',
          'When should generic utility types be introduced?',
          'What is a common generic over-design risk?',
          'How do you keep generic code understandable?',
        ],
        answers: [
          'reusable logic while preserving type safety',
          'to guarantee required capabilities on type arguments',
          'when multiple modules share repeatable type patterns',
          'complex signatures that hide intent',
          'small focused abstractions with examples/tests',
        ],
      },
      ts_tooling: {
        label: 'TS Tooling',
        prompts: [
          'Why keep tsconfig settings explicit and reviewed?',
          'What does path aliasing improve when applied carefully?',
          'When should noUncheckedIndexedAccess be considered?',
          'Why align linting rules with TypeScript strictness?',
          'How should breaking compiler upgrades be introduced?',
        ],
        answers: [
          'predictable compile behavior across environments',
          'import clarity and maintainable module boundaries',
          'when index lookups can be absent at runtime',
          'to keep static analysis and style expectations consistent',
          'incrementally with CI validation and migration notes',
        ],
      },
    },
    java: {
      jvm_memory: {
        label: 'JVM Memory',
        prompts: [
          'Why should object allocation patterns be reviewed in hot paths?',
          'What helps reduce GC pressure in throughput services?',
          'Why profile memory before tuning JVM flags?',
          'How should memory leaks be investigated first?',
          'What should accompany major memory optimizations?',
        ],
        answers: [
          'to control allocation churn and latency spikes',
          'reuse, pooling where justified, and fewer short-lived objects',
          'because evidence-based tuning is safer than guessing',
          'heap dump analysis and allocation tracing',
          'benchmarks and regression performance tests',
        ],
      },
      concurrency: {
        label: 'Concurrency',
        prompts: [
          'What is a key benefit of immutable shared state?',
          'Why should lock granularity be chosen carefully?',
          'When are concurrent collections preferred?',
          'How do you avoid deadlock-prone designs?',
          'What validates thread-safety assumptions?',
        ],
        answers: [
          'fewer race conditions and easier reasoning',
          'balance contention, safety, and throughput',
          'when multi-threaded access is expected',
          'ordered locking strategy and reduced nested locks',
          'stress and race-condition oriented tests',
        ],
      },
      spring_design: {
        label: 'Spring Design',
        prompts: [
          'Why separate controller, service, and repository responsibilities?',
          'What does dependency injection primarily improve?',
          'When should transactional boundaries be explicit?',
          'Why centralize exception-to-response mapping?',
          'How do you keep Spring services production-ready?',
        ],
        answers: [
          'clear layering and maintainable code ownership',
          'testability and decoupled composition',
          'for multi-step data operations needing consistency',
          'consistent API behavior and simpler handlers',
          'observability, tests, and clear contract validation',
        ],
      },
    },
    cpp: {
      memory_management: {
        label: 'Memory Management',
        prompts: [
          'Why prefer smart pointers over raw owning pointers?',
          'When is move semantics most beneficial?',
          'What is RAII primarily used for?',
          'Why avoid manual memory ownership ambiguity?',
          'How should memory safety changes be verified?',
        ],
        answers: [
          'automatic ownership semantics and safer cleanup',
          'transferring expensive resources without deep copies',
          'deterministic resource acquisition and release',
          'it leads to leaks, double frees, and unclear contracts',
          'sanitizers, tests, and static analysis checks',
        ],
      },
      templates: {
        label: 'Templates',
        prompts: [
          'What is a key advantage of templates?',
          'Why constrain template usage with clear requirements?',
          'When should specialization be used?',
          'What is a common template readability risk?',
          'How can template-heavy code stay maintainable?',
        ],
        answers: [
          'zero-cost reusable abstractions',
          'to produce understandable compile-time errors',
          'for true type-specific behavior differences',
          'overly complex metaprogramming obscuring intent',
          'documented contracts and focused test coverage',
        ],
      },
      stl_algorithms: {
        label: 'STL & Algorithms',
        prompts: [
          'Why use STL algorithms over handwritten loops where possible?',
          'What should guide container selection first?',
          'When is unordered_map preferable to map?',
          'Why is iterator invalidation awareness important?',
          'How do algorithmic improvements get validated?',
        ],
        answers: [
          'clarity and well-tested standard behavior',
          'access patterns, complexity, and memory profile',
          'average O(1) lookup is valuable and ordering is unnecessary',
          'mutations can silently break correctness assumptions',
          'benchmarks plus correctness regression suites',
        ],
      },
    },
    csharp: {
      linq: {
        label: 'LINQ',
        prompts: [
          'What is a primary benefit of LINQ pipelines?',
          'Why should deferred execution be understood clearly?',
          'When is materialization with ToList justified?',
          'What is a common LINQ performance pitfall?',
          'How do you validate LINQ refactors safely?',
        ],
        answers: [
          'concise expressive data transformation',
          'query evaluation timing affects behavior and cost',
          'when repeated traversal or side-effect boundaries require it',
          'multiple hidden enumerations over expensive sources',
          'parity tests with representative datasets',
        ],
      },
      async_await: {
        label: 'Async/Await',
        prompts: [
          'Why is async/await preferred over blocking waits?',
          'What should be avoided with fire-and-forget tasks?',
          'When should cancellation tokens be propagated?',
          'Why capture and log async exceptions consistently?',
          'What confirms async scalability improvements?',
        ],
        answers: [
          'better responsiveness and thread utilization',
          'unobserved failures without lifecycle control',
          'through service boundaries for cooperative cancellation',
          'to keep production failures diagnosable',
          'load tests and latency/error telemetry',
        ],
      },
      dotnet_architecture: {
        label: '.NET Architecture',
        prompts: [
          'Why keep DI registrations explicit and reviewed?',
          'What is a benefit of options pattern for configuration?',
          'When should middleware ordering be treated carefully?',
          'Why separate domain logic from transport concerns?',
          'How do you harden ASP.NET APIs for production?',
        ],
        answers: [
          'predictable composition and fewer runtime surprises',
          'validated, strongly typed configuration contracts',
          'pipeline order changes behavior and security posture',
          'improved testability and cleaner boundaries',
          'authz checks, validation, and observability',
        ],
      },
    },
    go: {
      goroutines_channels: {
        label: 'Goroutines & Channels',
        prompts: [
          'Why are goroutines powerful for I/O-heavy services?',
          'What is a key role of channels in Go?',
          'When should buffered channels be considered?',
          'How do you avoid goroutine leaks?',
          'What validates concurrency correctness in Go?',
        ],
        answers: [
          'lightweight concurrency with simple scheduling',
          'safe communication and synchronization between workers',
          'when producer/consumer rates differ temporarily',
          'cancellation signaling and guaranteed consumer drain',
          'race detector runs and stress tests',
        ],
      },
      interfaces_errors: {
        label: 'Interfaces & Errors',
        prompts: [
          'Why keep interfaces small in Go?',
          'What is idiomatic error handling in Go?',
          'When should errors wrap underlying causes?',
          'Why avoid panic for normal error flow?',
          'How do you make operational errors actionable?',
        ],
        answers: [
          'smaller contracts are easier to implement and test',
          'explicit returned errors checked at boundaries',
          'to preserve context while retaining root-cause traceability',
          'panic is for truly exceptional unrecoverable states',
          'structured messages and categorized error types',
        ],
      },
      go_tooling: {
        label: 'Go Tooling',
        prompts: [
          'Why run go test with race checks in CI?',
          'What does gofmt primarily enforce?',
          'When should benchmarks be added?',
          'Why use context values sparingly?',
          'How do teams keep Go services stable?',
        ],
        answers: [
          'to detect data races before deployment',
          'consistent formatting and lower review friction',
          'for performance-sensitive code paths',
          'context should carry request-scoped metadata only',
          'linting, tests, and measurable SLO monitoring',
        ],
      },
    },
    rust: {
      ownership_borrowing: {
        label: 'Ownership & Borrowing',
        prompts: [
          'What does Rust ownership primarily guarantee?',
          'Why use borrowing instead of moving when possible?',
          'When is cloning acceptable in Rust?',
          'What does the borrow checker help prevent?',
          'How do you keep ownership-heavy code readable?',
        ],
        answers: [
          'memory safety without a garbage collector',
          'reuse data without unnecessary allocations',
          'when explicit duplication cost is justified',
          'data races and invalid memory access patterns',
          'small functions and explicit lifetimes where needed',
        ],
      },
      traits_lifetimes: {
        label: 'Traits & Lifetimes',
        prompts: [
          'What are traits mainly used for in Rust?',
          'Why define trait bounds on generics?',
          'When are explicit lifetime annotations required?',
          'What is a common lifetime misunderstanding?',
          'How should trait-heavy APIs be validated?',
        ],
        answers: [
          'shared behavior contracts across types',
          'to enforce required capabilities at compile time',
          'when elision rules cannot infer relationships',
          'thinking lifetimes extend object runtime duration',
          'compile-time checks plus focused behavior tests',
        ],
      },
      rust_error_patterns: {
        label: 'Error Patterns',
        prompts: [
          'Why prefer Result over panic in library code?',
          'What is a benefit of ? operator in Rust?',
          'When should custom error enums be introduced?',
          'Why preserve source errors with context?',
          'How do you improve resilience in Rust services?',
        ],
        answers: [
          'callers can recover and compose failure handling',
          'concise propagation of recoverable errors',
          'when domain failures need explicit typed contracts',
          'it improves diagnosis without losing origin details',
          'comprehensive Result handling and failure-path tests',
        ],
      },
    },
  };

  const topicsByLanguage = {};
  const wrong = [
    'It is never recommended in production.',
    'It only matters for code style.',
    'It is unrelated to correctness.',
  ];

  Object.entries(defsByLanguage).forEach(([languageKey, topics]) => {
    topicsByLanguage[languageKey] = {};

    Object.entries(topics).forEach(([topicKey, topic]) => {
      const rows = [];

      topic.prompts.forEach((prompt, idx) => {
        const answer = topic.answers[idx];
        rows.push(
          q(`${languageKey}-${topicKey}-${idx + 1}b`, 'basic', `${topic.label}: ${prompt}`, [answer, wrong[0], wrong[1], wrong[2]], 0, `${topic.label}: ${answer}.`),
          q(`${languageKey}-${topicKey}-${idx + 1}i`, 'intermediate', `${topic.label} (intermediate): ${prompt}`, [wrong[1], answer, wrong[0], wrong[2]], 1, `${topic.label}: ${answer}.`),
          q(`${languageKey}-${topicKey}-${idx + 1}a`, 'advanced', `${topic.label} (advanced): ${prompt}`, [wrong[2], wrong[1], answer, wrong[0]], 2, `${topic.label}: ${answer}.`),
        );
      });

      topicsByLanguage[languageKey][topicKey] = rows;
    });
  });

  return topicsByLanguage;
}

function buildQuizBank() {
  const configs = {
    python: {
      label: 'Python',
      assignment: '=',
      fnKeyword: 'def', fnWrong1: 'func', fnWrong2: 'function', fnWrong3: 'lambda',
      commentToken: '#',
      nullOptions: ['null', 'None', 'undefined', 'nil'], nullAnswer: 1, nullExplanation: 'Python uses None.',
      langNatureOptions: ['Compiled only', 'Interpreted high-level language', 'Assembly language', 'Markup language'], langNatureAnswer: 1, langNatureExplanation: 'Python is interpreted and high-level.',
      loopFormOptions: ['for item in items', 'goto loop', 'repeat-until only', 'do-while only'], loopFormAnswer: 0, loopFormExplanation: 'for item in items is idiomatic.',
      equalsOptions: ['=', '==', '===', ':='], equalsAnswer: 1, equalsExplanation: '== compares values.',
      interpolationOptions: ['f"..."', 's"..."', 'template(...) only', 'concat only'], interpolationAnswer: 0, interpolationExplanation: 'f-strings are common and readable.',
      falseOptions: ['0 is always True', 'Empty collections are truthy', '0 and empty collections are falsy', 'Booleans are unsupported'], falseAnswer: 2, falseExplanation: '0/empty values are falsy.',
      returnOptions: ['All functions must print only', 'Functions may return values or None', 'Functions cannot return collections', 'return is invalid'], returnAnswer: 1, returnExplanation: 'Functions may return any object, or None by default.',
      intTypeOptions: ['int', 'float', 'str', 'dict'], intTypeAnswer: 0, intTypeExplanation: 'int represents whole numbers.',
      floatTypeOptions: ['bool', 'float', 'tuple', 'set'], floatTypeAnswer: 1, floatTypeExplanation: 'float represents decimal numbers.',
      boolTypeOptions: ['bool', 'dict', 'str', 'list'], boolTypeAnswer: 0, boolTypeExplanation: 'bool represents True/False.',
      mapTypeOptions: ['dict', 'set', 'tuple', 'list'], mapTypeAnswer: 0, mapTypeExplanation: 'dict stores key-value pairs.',
      listTypeOptions: ['list', 'dict', 'set', 'bool'], listTypeAnswer: 0, listTypeExplanation: 'list is ordered and indexed.',
      breakOptions: ['continue', 'break', 'pass', 'redo'], breakAnswer: 1, breakExplanation: 'break exits the loop.',
      continueOptions: ['stop', 'continue', 'exit', 'yield'], continueAnswer: 1, continueExplanation: 'continue skips to next iteration.',
    },
    javascript: {
      label: 'JavaScript',
      assignment: '=',
      fnKeyword: 'function', fnWrong1: 'def', fnWrong2: 'func', fnWrong3: 'lambda',
      commentToken: '//',
      nullOptions: ['None', 'null', 'nil', 'void'], nullAnswer: 1, nullExplanation: 'JavaScript uses null.',
      langNatureOptions: ['Compiled only', 'Interpreted/JIT scripting language', 'Assembly language', 'Template language'], langNatureAnswer: 1, langNatureExplanation: 'JavaScript engines JIT-compile dynamic code.',
      loopFormOptions: ['for (const item of items)', 'goto loop', 'repeat-until only', 'do-while only'], loopFormAnswer: 0, loopFormExplanation: 'for...of is idiomatic for iterable values.',
      equalsOptions: ['=', '==', '===', ':='], equalsAnswer: 2, equalsExplanation: '=== is strict equality.',
      interpolationOptions: ['f"..."', '`${value}`', 'format()', 'concat only'], interpolationAnswer: 1, interpolationExplanation: 'Template literals use backticks.',
      falseOptions: ['0 is always true', 'Empty string is truthy', '0 and empty string are falsy', 'Booleans are unsupported'], falseAnswer: 2, falseExplanation: '0 and empty strings are falsy.',
      returnOptions: ['Functions cannot return', 'Functions may return values or undefined', 'Functions only print', 'return invalid'], returnAnswer: 1, returnExplanation: 'Functions can return any value; default is undefined.',
      intTypeOptions: ['number', 'float', 'str', 'map'], intTypeAnswer: 0, intTypeExplanation: 'JavaScript number represents numeric values.',
      floatTypeOptions: ['boolean', 'number', 'symbol', 'object'], floatTypeAnswer: 1, floatTypeExplanation: 'All regular numbers are Number type.',
      boolTypeOptions: ['Boolean', 'Object', 'String', 'Array'], boolTypeAnswer: 0, boolTypeExplanation: 'Boolean stores true/false.',
      mapTypeOptions: ['Object/Map', 'Set', 'Array', 'Symbol'], mapTypeAnswer: 0, mapTypeExplanation: 'Objects/Map hold key-value pairs.',
      listTypeOptions: ['Array', 'Map', 'Set', 'Boolean'], listTypeAnswer: 0, listTypeExplanation: 'Array is ordered indexed collection.',
      breakOptions: ['continue', 'break', 'pass', 'yield'], breakAnswer: 1, breakExplanation: 'break exits loop/switch.',
      continueOptions: ['stop', 'continue', 'exit', 'returnOnly'], continueAnswer: 1, continueExplanation: 'continue skips current iteration.',
    },
    typescript: {
      label: 'TypeScript',
      assignment: '=',
      fnKeyword: 'function', fnWrong1: 'def', fnWrong2: 'func', fnWrong3: 'lambda',
      commentToken: '//',
      nullOptions: ['null', 'None', 'nil', 'void'], nullAnswer: 0, nullExplanation: 'TypeScript supports null/undefined with type checks.',
      langNatureOptions: ['Database language', 'Typed superset of JavaScript', 'Assembly language', 'Template engine'], langNatureAnswer: 1, langNatureExplanation: 'TypeScript is a typed superset of JS.',
      loopFormOptions: ['for (const item of items)', 'goto loop', 'repeat-until only', 'do-while only'], loopFormAnswer: 0, loopFormExplanation: 'for...of is idiomatic for iterable items.',
      equalsOptions: ['=', '==', '===', ':='], equalsAnswer: 2, equalsExplanation: 'Prefer strict equality ===.',
      interpolationOptions: ['f"..."', '`${value}`', 'format()', 'concat only'], interpolationAnswer: 1, interpolationExplanation: 'Template literals are standard.',
      falseOptions: ['0 is always true', 'Empty string is truthy', '0 and empty string are falsy', 'Booleans unsupported'], falseAnswer: 2, falseExplanation: 'Falsy rules align with JavaScript.',
      returnOptions: ['Functions cannot return', 'Functions return typed values or void/undefined', 'Functions only print', 'return invalid'], returnAnswer: 1, returnExplanation: 'Type annotations define expected return types.',
      intTypeOptions: ['number', 'int', 'float', 'decimal'], intTypeAnswer: 0, intTypeExplanation: 'TypeScript uses number type.',
      floatTypeOptions: ['number', 'float', 'double', 'decimal'], floatTypeAnswer: 0, floatTypeExplanation: 'Both integer/float values use number.',
      boolTypeOptions: ['boolean', 'BooleanObjectOnly', 'truthy', 'flag'], boolTypeAnswer: 0, boolTypeExplanation: 'boolean type is used for true/false.',
      mapTypeOptions: ['Record/Map/Object', 'Tuple', 'Set', 'ArrayOnly'], mapTypeAnswer: 0, mapTypeExplanation: 'Record/Map/Object are key-value structures.',
      listTypeOptions: ['Array<T>', 'Map<K,V>', 'Set<T>', 'Promise<T>'], listTypeAnswer: 0, listTypeExplanation: 'Array<T> is ordered sequence.',
      breakOptions: ['continue', 'break', 'pass', 'yield'], breakAnswer: 1, breakExplanation: 'break exits the loop.',
      continueOptions: ['stop', 'continue', 'exit', 'skipAll'], continueAnswer: 1, continueExplanation: 'continue jumps to next iteration.',
    },
    java: {
      label: 'Java',
      assignment: '=',
      fnKeyword: 'method', fnWrong1: 'def', fnWrong2: 'function', fnWrong3: 'lambda',
      commentToken: '//',
      nullOptions: ['null', 'None', 'nil', 'void'], nullAnswer: 0, nullExplanation: 'Java uses null reference.',
      langNatureOptions: ['Interpreted script only', 'Compiled to bytecode/JVM', 'Template language', 'Database language'], langNatureAnswer: 1, langNatureExplanation: 'Java compiles to bytecode running on JVM.',
      loopFormOptions: ['for (Type x : list)', 'goto loop', 'repeat-until only', 'loop keyword only'], loopFormAnswer: 0, loopFormExplanation: 'Enhanced for loop is common for collections.',
      equalsOptions: ['=', '==', '===', ':='], equalsAnswer: 1, equalsExplanation: '== compares primitives/references; equals for object values.',
      interpolationOptions: ['String.format(...)', 'f"..."', '`${}`', 'template only'], interpolationAnswer: 0, interpolationExplanation: 'String.format or concatenation are common.',
      falseOptions: ['0 is true', 'false exists and 0 is not boolean', 'Booleans unsupported', 'Strings are booleans'], falseAnswer: 1, falseExplanation: 'Java booleans are strict true/false.',
      returnOptions: ['Methods cannot return', 'Methods return declared type or void', 'Methods only print', 'return invalid'], returnAnswer: 1, returnExplanation: 'Java methods use declared return types.',
      intTypeOptions: ['int', 'float', 'String', 'Map'], intTypeAnswer: 0, intTypeExplanation: 'int stores integer values.',
      floatTypeOptions: ['double/float', 'String', 'char', 'boolean'], floatTypeAnswer: 0, floatTypeExplanation: 'double/float store decimal values.',
      boolTypeOptions: ['boolean', 'bool', 'flag', 'truth'], boolTypeAnswer: 0, boolTypeExplanation: 'boolean is the primitive type.',
      mapTypeOptions: ['Map<K,V>', 'List<T>', 'Set<T>', 'ArrayOnly'], mapTypeAnswer: 0, mapTypeExplanation: 'Map holds key-value pairs.',
      listTypeOptions: ['List<T>', 'Map<K,V>', 'Set<T>', 'ObjectOnly'], listTypeAnswer: 0, listTypeExplanation: 'List is ordered collection.',
      breakOptions: ['continue', 'break', 'pass', 'yield'], breakAnswer: 1, breakExplanation: 'break exits loop/switch.',
      continueOptions: ['stop', 'continue', 'exit', 'returnOnly'], continueAnswer: 1, continueExplanation: 'continue jumps next iteration.',
    },
    cpp: {
      label: 'C++',
      assignment: '=',
      fnKeyword: 'function', fnWrong1: 'def', fnWrong2: 'func', fnWrong3: 'lambda',
      commentToken: '//',
      nullOptions: ['nullptr', 'None', 'null', 'void'], nullAnswer: 0, nullExplanation: 'Modern C++ uses nullptr.',
      langNatureOptions: ['Pure scripting', 'Compiled systems language', 'Markup language', 'Database language'], langNatureAnswer: 1, langNatureExplanation: 'C++ is compiled and performance-oriented.',
      loopFormOptions: ['for (auto &x : items)', 'goto loop', 'repeat-until only', 'loop keyword only'], loopFormAnswer: 0, loopFormExplanation: 'Range-based for is idiomatic in modern C++.',
      equalsOptions: ['=', '==', '===', ':='], equalsAnswer: 1, equalsExplanation: '== checks equality.',
      interpolationOptions: ['std::format / streams', 'f"..."', '`${}`', 'template only'], interpolationAnswer: 0, interpolationExplanation: 'Use streams or std::format in newer standards.',
      falseOptions: ['0 is always true', '0 converts to false', 'Booleans unsupported', 'Only strings are booleans'], falseAnswer: 1, falseExplanation: '0 converts to false in conditionals.',
      returnOptions: ['Functions cannot return', 'Functions return declared type or void', 'Functions only print', 'return invalid'], returnAnswer: 1, returnExplanation: 'C++ functions return declared types.',
      intTypeOptions: ['int', 'float', 'std::string', 'map only'], intTypeAnswer: 0, intTypeExplanation: 'int stores integer values.',
      floatTypeOptions: ['float/double', 'char', 'bool', 'string'], floatTypeAnswer: 0, floatTypeExplanation: 'float/double store decimals.',
      boolTypeOptions: ['bool', 'boolean', 'truth', 'flagOnly'], boolTypeAnswer: 0, boolTypeExplanation: 'bool stores true/false.',
      mapTypeOptions: ['std::map / unordered_map', 'std::vector', 'std::array', 'int'], mapTypeAnswer: 0, mapTypeExplanation: 'map/unordered_map are key-value structures.',
      listTypeOptions: ['std::vector', 'std::map', 'std::set', 'bool'], listTypeAnswer: 0, listTypeExplanation: 'vector is common ordered sequence.',
      breakOptions: ['continue', 'break', 'pass', 'yield'], breakAnswer: 1, breakExplanation: 'break exits loop/switch.',
      continueOptions: ['stop', 'continue', 'exit', 'skipAll'], continueAnswer: 1, continueExplanation: 'continue skips current iteration.',
    },
    csharp: {
      label: 'C#',
      assignment: '=',
      fnKeyword: 'method', fnWrong1: 'def', fnWrong2: 'func', fnWrong3: 'lambda',
      commentToken: '//',
      nullOptions: ['null', 'None', 'nil', 'void'], nullAnswer: 0, nullExplanation: 'C# uses null references.',
      langNatureOptions: ['Script-only language', '.NET compiled language', 'Template language', 'Database language'], langNatureAnswer: 1, langNatureExplanation: 'C# compiles and runs on .NET runtime.',
      loopFormOptions: ['foreach (var x in items)', 'goto loop', 'repeat-until only', 'loop keyword only'], loopFormAnswer: 0, loopFormExplanation: 'foreach is idiomatic for collections.',
      equalsOptions: ['=', '==', '===', ':='], equalsAnswer: 1, equalsExplanation: '== checks equality in C#.',
      interpolationOptions: ['$"..."', 'f"..."', '`${}`', 'template only'], interpolationAnswer: 0, interpolationExplanation: 'C# uses $"..." string interpolation.',
      falseOptions: ['0 is true', 'bool is strict true/false', 'No booleans', 'Strings are booleans'], falseAnswer: 1, falseExplanation: 'C# booleans are strict true/false.',
      returnOptions: ['Methods cannot return', 'Methods return declared type or void', 'Methods only print', 'return invalid'], returnAnswer: 1, returnExplanation: 'C# methods use explicit return types.',
      intTypeOptions: ['int', 'float', 'string', 'map only'], intTypeAnswer: 0, intTypeExplanation: 'int stores integer values.',
      floatTypeOptions: ['float/double/decimal', 'char', 'bool', 'string'], floatTypeAnswer: 0, floatTypeExplanation: 'C# supports float/double/decimal.',
      boolTypeOptions: ['bool', 'boolean', 'truth', 'flagOnly'], boolTypeAnswer: 0, boolTypeExplanation: 'bool stores true/false.',
      mapTypeOptions: ['Dictionary<TKey,TValue>', 'List<T>', 'HashSet<T>', 'array only'], mapTypeAnswer: 0, mapTypeExplanation: 'Dictionary is key-value structure.',
      listTypeOptions: ['List<T>', 'Dictionary<K,V>', 'HashSet<T>', 'bool'], listTypeAnswer: 0, listTypeExplanation: 'List<T> stores ordered sequence.',
      breakOptions: ['continue', 'break', 'pass', 'yield'], breakAnswer: 1, breakExplanation: 'break exits loop/switch.',
      continueOptions: ['stop', 'continue', 'exit', 'skipAll'], continueAnswer: 1, continueExplanation: 'continue moves to next iteration.',
    },
    go: {
      label: 'Go',
      assignment: '=',
      fnKeyword: 'func', fnWrong1: 'def', fnWrong2: 'function', fnWrong3: 'lambda',
      commentToken: '//',
      nullOptions: ['nil', 'None', 'null', 'void'], nullAnswer: 0, nullExplanation: 'Go uses nil for zero value of reference types.',
      langNatureOptions: ['Template language', 'Compiled systems language', 'Database language', 'Pure script only'], langNatureAnswer: 1, langNatureExplanation: 'Go is a compiled systems language.',
      loopFormOptions: ['for range', 'goto loop', 'while keyword', 'repeat-until only'], loopFormAnswer: 0, loopFormExplanation: 'Go uses for/range for iteration.',
      equalsOptions: ['=', '==', '===', ':='], equalsAnswer: 1, equalsExplanation: '== compares values where applicable.',
      interpolationOptions: ['fmt.Sprintf(...)', 'f"..."', '`${}`', 'template only'], interpolationAnswer: 0, interpolationExplanation: 'Formatting often uses fmt.Sprintf.',
      falseOptions: ['0 is true', 'bool is strict true/false', 'No booleans', 'Strings are booleans'], falseAnswer: 1, falseExplanation: 'Go booleans are strict.',
      returnOptions: ['Functions cannot return', 'Functions may return multiple values', 'Functions only print', 'return invalid'], returnAnswer: 1, returnExplanation: 'Go functions can return multiple values.',
      intTypeOptions: ['int', 'float', 'string', 'map only'], intTypeAnswer: 0, intTypeExplanation: 'int stores integer values.',
      floatTypeOptions: ['float32/float64', 'char', 'bool', 'string'], floatTypeAnswer: 0, floatTypeExplanation: 'Go uses float32/float64.',
      boolTypeOptions: ['bool', 'boolean', 'truth', 'flagOnly'], boolTypeAnswer: 0, boolTypeExplanation: 'bool stores true/false.',
      mapTypeOptions: ['map[K]V', 'slice', 'array only', 'bool'], mapTypeAnswer: 0, mapTypeExplanation: 'map[K]V stores key-value data.',
      listTypeOptions: ['slice', 'map', 'struct', 'bool'], listTypeAnswer: 0, listTypeExplanation: 'Slices are common dynamic sequences.',
      breakOptions: ['continue', 'break', 'pass', 'yield'], breakAnswer: 1, breakExplanation: 'break exits loop/switch/select.',
      continueOptions: ['stop', 'continue', 'exit', 'skipAll'], continueAnswer: 1, continueExplanation: 'continue proceeds to next iteration.',
    },
    rust: {
      label: 'Rust',
      assignment: '=',
      fnKeyword: 'fn', fnWrong1: 'def', fnWrong2: 'func', fnWrong3: 'lambda',
      commentToken: '//',
      nullOptions: ['Option<T>', 'null', 'None keyword only', 'void'], nullAnswer: 0, nullExplanation: 'Rust models absence with Option<T>.',
      langNatureOptions: ['Scripting only', 'Compiled systems language with ownership', 'Template language', 'Database language'], langNatureAnswer: 1, langNatureExplanation: 'Rust is compiled with ownership model.',
      loopFormOptions: ['for x in items', 'goto loop', 'repeat-until only', 'do-while only'], loopFormAnswer: 0, loopFormExplanation: 'for x in items is idiomatic.',
      equalsOptions: ['=', '==', '===', ':='], equalsAnswer: 1, equalsExplanation: '== compares values implementing PartialEq.',
      interpolationOptions: ['format!(...)', 'f"..."', '`${}`', 'template only'], interpolationAnswer: 0, interpolationExplanation: 'Rust uses format! macro.',
      falseOptions: ['0 is true', 'bool is strict true/false', 'No booleans', 'Strings are booleans'], falseAnswer: 1, falseExplanation: 'Rust booleans are strict true/false.',
      returnOptions: ['Functions cannot return', 'Functions return declared type and Result/Option patterns', 'Functions only print', 'return invalid'], returnAnswer: 1, returnExplanation: 'Rust functions return typed values, often Result/Option.',
      intTypeOptions: ['i32/u32 etc', 'float only', 'string', 'map only'], intTypeAnswer: 0, intTypeExplanation: 'Rust provides multiple integer types.',
      floatTypeOptions: ['f32/f64', 'char', 'bool', 'string'], floatTypeAnswer: 0, floatTypeExplanation: 'Rust float types are f32/f64.',
      boolTypeOptions: ['bool', 'boolean', 'truth', 'flagOnly'], boolTypeAnswer: 0, boolTypeExplanation: 'bool stores true/false.',
      mapTypeOptions: ['HashMap<K,V>', 'Vec<T>', 'Option<T>', 'bool'], mapTypeAnswer: 0, mapTypeExplanation: 'HashMap stores key-value entries.',
      listTypeOptions: ['Vec<T>', 'HashMap<K,V>', 'Result<T,E>', 'bool'], listTypeAnswer: 0, listTypeExplanation: 'Vec<T> is dynamic sequence.',
      breakOptions: ['continue', 'break', 'pass', 'yield'], breakAnswer: 1, breakExplanation: 'break exits loops in Rust.',
      continueOptions: ['stop', 'continue', 'exit', 'skipAll'], continueAnswer: 1, continueExplanation: 'continue goes to next iteration.',
    },
  };

  const bank = {};
  Object.entries(configs).forEach(([languageKey, cfg]) => {
    bank[languageKey] = buildCoreBank(languageKey, cfg);
  });

  const nonPythonTopics = buildNonPythonExtendedTopics();

  Object.entries(nonPythonTopics).forEach(([languageKey, topics]) => {
    bank[languageKey] = {
      ...bank[languageKey],
      ...topics,
    };
  });

  bank.python = {
    ...bank.python,
    ...buildPythonExtendedTopics(),
  };

  return bank;
}

const QUIZ_BANK = buildQuizBank();

export default function PracticeQuestionsPage() {
  const [searchParams] = useSearchParams();
  const [language, setLanguage] = useState('python');
  const [topic, setTopic] = useState('basics');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selected, setSelected] = useState({});
  const [checked, setChecked] = useState({});
  const [aiMeta, setAiMeta] = useState({});
  const [checking, setChecking] = useState({});
  const [history, setHistory] = useState(() => loadQuizHistory());
  const [analytics, setAnalytics] = useState(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState('');
  const [analyticsAi, setAnalyticsAi] = useState(null);
  const [recommendedFocus, setRecommendedFocus] = useState('');

  const topicKeys = useMemo(() => Object.keys(QUIZ_BANK[language] || {}), [language]);
  const topicQuestions = useMemo(() => (QUIZ_BANK[language] || {})[topic] || [], [language, topic]);
  const currentQuestion = topicQuestions[currentIndex] || null;

  const score = useMemo(() => topicQuestions.filter((q) => checked[q.id] === true).length, [topicQuestions, checked]);
  const attempted = useMemo(() => topicQuestions.filter((q) => q.id in checked).length, [topicQuestions, checked]);
  const percent = topicQuestions.length ? Math.round((score / topicQuestions.length) * 100) : 0;

  const topicHistory = useMemo(() => {
    return history
      .filter((h) => h.language === language && h.topic === topic)
      .slice(-5)
      .reverse();
  }, [history, language, topic]);

  useEffect(() => {
    const requestedLanguage = String(searchParams.get('language') || '').trim().toLowerCase();
    const requestedTopic = String(searchParams.get('topic') || '').trim().toLowerCase();
    const requestedFocus = String(searchParams.get('focus') || '').trim();

    if (!requestedLanguage && !requestedTopic && !requestedFocus) return;

    const nextLanguage = requestedLanguage && QUIZ_BANK[requestedLanguage] ? requestedLanguage : language;
    const availableTopics = Object.keys(QUIZ_BANK[nextLanguage] || {});
    const nextTopic = requestedTopic && availableTopics.includes(requestedTopic)
      ? requestedTopic
      : availableTopics[0] || 'basics';

    setLanguage(nextLanguage);
    setTopic(nextTopic);
    setCurrentIndex(0);
    setSelected({});
    setChecked({});
    setAiMeta({});
    setChecking({});
    setAnalytics(null);
    setAnalyticsError('');
    setRecommendedFocus(requestedFocus || nextTopic.replace(/_/g, ' '));
  }, [searchParams]);

  const selectLanguage = (nextLanguage) => {
    const keys = Object.keys(QUIZ_BANK[nextLanguage] || {});
    setLanguage(nextLanguage);
    setTopic(keys[0] || 'basics');
    setCurrentIndex(0);
    setSelected({});
    setChecked({});
    setAiMeta({});
    setChecking({});
    setAnalytics(null);
    setAnalyticsError('');
  };

  const selectTopic = (nextTopic) => {
    setTopic(nextTopic);
    setCurrentIndex(0);
    setSelected({});
    setChecked({});
    setAiMeta({});
    setChecking({});
    setAnalytics(null);
    setAnalyticsError('');
  };

  const buildAnalytics = async () => {
    const settings = loadSettings();
    setAnalyticsLoading(true);
    setAnalyticsError('');
    try {
      const result = await getQuizAnalytics({
        attempts: history,
        language,
        enableAi: true,
        aiProvider: settings.defaultAiProvider || 'groq',
      });
      if (result?.status === 'ok') {
        setAnalytics(result.analytics || null);
        setAnalyticsAi(result?.analytics?.ai_insights || null);
      } else {
        setAnalytics(null);
        setAnalyticsAi(null);
        setAnalyticsError('Unable to build analytics right now.');
      }
    } catch (err) {
      setAnalytics(null);
      setAnalyticsAi(null);
      setAnalyticsError(err?.message || 'Unable to build analytics right now.');
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const checkCurrentAnswer = async () => {
    if (!currentQuestion) return;
    const picked = selected[currentQuestion.id];
    if (typeof picked !== 'number') return;

    setChecking((prev) => ({ ...prev, [currentQuestion.id]: true }));
    try {
      const result = await evaluateQuizAnswer({
        language,
        topic,
        level: currentQuestion.level,
        question: currentQuestion.question,
        options: currentQuestion.options,
        selectedIndex: picked,
      });

      if (result?.status === 'ok') {
        const correct = Boolean(result.is_correct);
        setChecked((prev) => ({ ...prev, [currentQuestion.id]: correct }));
        setAiMeta((prev) => ({
          ...prev,
          [currentQuestion.id]: {
            provider: result.provider || null,
            confidence: Number(result.confidence || 0),
            explanation: result.explanation || currentQuestion.explanation,
            source: 'ai',
          },
        }));
      } else {
        const fallback = picked === currentQuestion.answerIndex;
        setChecked((prev) => ({ ...prev, [currentQuestion.id]: fallback }));
        setAiMeta((prev) => ({
          ...prev,
          [currentQuestion.id]: {
            provider: null,
            confidence: 0,
            explanation: currentQuestion.explanation,
            source: 'fallback',
          },
        }));
      }
    } catch {
      const fallback = picked === currentQuestion.answerIndex;
      setChecked((prev) => ({ ...prev, [currentQuestion.id]: fallback }));
      setAiMeta((prev) => ({
        ...prev,
        [currentQuestion.id]: {
          provider: null,
          confidence: 0,
          explanation: currentQuestion.explanation,
          source: 'fallback',
        },
      }));
    } finally {
      setChecking((prev) => ({ ...prev, [currentQuestion.id]: false }));
    }
  };

  const nextQuestion = () => {
    if (!topicQuestions.length) return;
    setCurrentIndex((idx) => Math.min(idx + 1, topicQuestions.length - 1));
  };

  const prevQuestion = () => {
    if (!topicQuestions.length) return;
    setCurrentIndex((idx) => Math.max(idx - 1, 0));
  };

  const resetQuiz = () => {
    setCurrentIndex(0);
    setSelected({});
    setChecked({});
    setAiMeta({});
    setChecking({});
  };

  const saveResult = () => {
    if (!topicQuestions.length) return;
    const attempt = {
      id: `${Date.now()}-${language}-${topic}`,
      timestamp: Date.now(),
      language,
      topic,
      total: topicQuestions.length,
      attempted,
      correct: score,
      percent,
    };
    setHistory(saveQuizAttempt(attempt));
  };

  const answerState = currentQuestion ? checked[currentQuestion.id] : undefined;
  const currentMeta = currentQuestion ? aiMeta[currentQuestion.id] : null;
  const isChecking = currentQuestion ? Boolean(checking[currentQuestion.id]) : false;

  return (
    <div className="container-custom py-8 pb-20">
      <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
        <div className="flex items-center gap-2 mb-2">
          <BookCheck size={20} className="text-emerald-400" />
          <h1 className="text-4xl font-bold text-white">Programming Quiz</h1>
        </div>
        <p className="text-slate-400">15 MCQs per topic, 4 options each, AI-based evaluation, and score tracking by language and topic.</p>
        {recommendedFocus ? (
          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-emerald-700/40 bg-emerald-950/30 px-3 py-1.5 text-sm text-emerald-200">
            <span className="font-semibold">Recommended from your analysis:</span>
            <span>{toTitle(recommendedFocus)}</span>
          </div>
        ) : null}
      </motion.div>

      <div className="card p-4 mb-6 grid md:grid-cols-2 gap-3">
        <div>
          <label className="text-xs text-slate-400 block mb-1">Select Language</label>
          <select value={language} onChange={(e) => selectLanguage(e.target.value)} className="input-field">
            {Object.keys(QUIZ_BANK).map((name) => (
              <option key={name} value={name}>{toTitle(name)}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs text-slate-400 block mb-1">Select Topic</label>
          <select value={topic} onChange={(e) => selectTopic(e.target.value)} className="input-field">
            {topicKeys.map((name) => (
              <option key={name} value={name}>{toTitle(name)}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid md:grid-cols-4 gap-3 mb-6">
        <div className="card p-4">
          <p className="text-slate-400 text-sm">Topic Questions</p>
          <p className="text-2xl font-bold text-white">{topicQuestions.length}</p>
        </div>
        <div className="card p-4">
          <p className="text-slate-400 text-sm">Attempted</p>
          <p className="text-2xl font-bold text-cyan-300">{attempted}</p>
        </div>
        <div className="card p-4">
          <p className="text-slate-400 text-sm">Correct</p>
          <p className="text-2xl font-bold text-emerald-300">{score}</p>
        </div>
        <div className="card p-4">
          <p className="text-slate-400 text-sm">Score</p>
          <p className="text-2xl font-bold text-yellow-300">{percent}%</p>
        </div>
      </div>

      <div className="card p-4 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <p className="text-sm font-semibold text-slate-200">Analytical Behavior Insights</p>
            <p className="text-xs text-slate-400">Generates trend, strengths, weaknesses, and next actions from your saved quiz history.</p>
          </div>
          <button onClick={buildAnalytics} className="btn-small" disabled={analyticsLoading}>
            {analyticsLoading ? 'Analyzing...' : 'Generate Insights'}
          </button>
        </div>

        {analyticsError ? <p className="text-sm text-red-300">{analyticsError}</p> : null}

        {analytics ? (
          <div className="space-y-4">
            <div className="bg-slate-900 border border-slate-700 rounded p-3">
              <p className="text-sm text-slate-200">{analytics.summary}</p>
              <p className="text-xs text-slate-500 mt-2">
                Attempts: {analytics.attempts} • Trend: {toTitle(analytics.trend)} ({analytics.trend_delta > 0 ? '+' : ''}{analytics.trend_delta}) •
                Consistency (std): {analytics.consistency_std} • Level: {toTitle(analytics.level_band)}
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-3">
              <div className="bg-slate-900 border border-slate-700 rounded p-3">
                <p className="text-sm font-semibold text-emerald-300 mb-2">Strength Topics</p>
                {Array.isArray(analytics.strengths) && analytics.strengths.length ? (
                  <ul className="space-y-2 text-sm text-slate-200">
                    {analytics.strengths.map((item, idx) => (
                      <li key={`strength-${idx}`}>
                        {toTitle(item.language)} / {toTitle(item.topic)}: {item.avg_percent}% ({item.attempts} attempts)
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">Not enough data yet.</p>
                )}
              </div>

              <div className="bg-slate-900 border border-slate-700 rounded p-3">
                <p className="text-sm font-semibold text-amber-300 mb-2">Focus Topics</p>
                {Array.isArray(analytics.focus_topics) && analytics.focus_topics.length ? (
                  <ul className="space-y-2 text-sm text-slate-200">
                    {analytics.focus_topics.map((item, idx) => (
                      <li key={`focus-${idx}`}>
                        {toTitle(item.language)} / {toTitle(item.topic)}: {item.avg_percent}% ({item.attempts} attempts)
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">Not enough data yet.</p>
                )}
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-700 rounded p-3">
              <p className="text-sm font-semibold text-cyan-300 mb-2">Next Actions</p>
              {Array.isArray(analytics.next_actions) && analytics.next_actions.length ? (
                <ul className="space-y-2 text-sm text-slate-200">
                  {analytics.next_actions.map((text, idx) => (
                    <li key={`action-${idx}`}>{idx + 1}. {text}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No action recommendations available yet.</p>
              )}
            </div>

            <div className="bg-slate-900 border border-slate-700 rounded p-3">
              <p className="text-sm font-semibold text-violet-300 mb-2">AI Strategy Layer</p>
              {analyticsAi?.status === 'ok' ? (
                <>
                  <p className="text-sm text-slate-300 mb-2">{analyticsAi.summary}</p>
                  {Array.isArray(analyticsAi.risks) && analyticsAi.risks.length > 0 ? (
                    <div className="mb-2">
                      <p className="text-xs text-red-300 mb-1">Risks</p>
                      <ul className="space-y-1 text-sm text-slate-300">
                        {analyticsAi.risks.map((item, idx) => <li key={`risk-${idx}`}>{idx + 1}. {item}</li>)}
                      </ul>
                    </div>
                  ) : null}
                  {Array.isArray(analyticsAi.opportunities) && analyticsAi.opportunities.length > 0 ? (
                    <div className="mb-2">
                      <p className="text-xs text-emerald-300 mb-1">Opportunities</p>
                      <ul className="space-y-1 text-sm text-slate-300">
                        {analyticsAi.opportunities.map((item, idx) => <li key={`opp-${idx}`}>{idx + 1}. {item}</li>)}
                      </ul>
                    </div>
                  ) : null}
                  <p className="text-xs text-slate-500">
                    Provider: {analyticsAi.provider || 'N/A'}
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-500">AI strategy is unavailable. Deterministic analytics are still active.</p>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Save at least one quiz attempt, then click Generate Insights.</p>
        )}
      </div>

      {currentQuestion && (
        <div className="card p-5 mb-6">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs text-slate-400">Question {currentIndex + 1} / {topicQuestions.length}</p>
            <span className="text-xs text-slate-300 bg-slate-900 border border-slate-700 rounded-full px-3 py-1">
              {toTitle(language)} • {toTitle(topic)} • Level: {toTitle(currentQuestion.level)}
            </span>
          </div>

          <h3 className="text-lg font-semibold text-white mb-4">{currentQuestion.question}</h3>

          <div className="space-y-2 mb-4">
            {currentQuestion.options.map((opt, idx) => {
              const picked = selected[currentQuestion.id] === idx;
              const isCorrectOption = idx === currentQuestion.answerIndex;
              const showResult = answerState !== undefined;

              let extraCls = 'border-slate-700 text-slate-200';
              if (showResult && isCorrectOption) extraCls = 'border-emerald-600 text-emerald-300 bg-emerald-950/30';
              if (showResult && picked && !isCorrectOption) extraCls = 'border-red-600 text-red-300 bg-red-950/30';

              return (
                <button
                  key={`${currentQuestion.id}-${idx}`}
                  onClick={() => setSelected((prev) => ({ ...prev, [currentQuestion.id]: idx }))}
                  className={`w-full text-left px-3 py-2 rounded border ${picked ? 'bg-slate-800' : 'bg-slate-900/40'} ${extraCls}`}
                >
                  {String.fromCharCode(65 + idx)}. {opt}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button onClick={checkCurrentAnswer} className="btn-primary">Check Answer</button>
            <button onClick={prevQuestion} className="btn-secondary">Previous</button>
            <button onClick={nextQuestion} className="btn-secondary">Next</button>
            <button onClick={resetQuiz} className="btn-secondary inline-flex items-center gap-2">
              <RotateCcw size={14} /> Reset Quiz
            </button>
            <button onClick={saveResult} className="btn-small inline-flex items-center gap-2">
              <Trophy size={14} /> Save Score
            </button>
          </div>

          {answerState !== undefined && (
            <div className="mt-4 bg-slate-900/60 border border-slate-700 rounded-lg p-3">
              <p className={`text-sm font-semibold mb-1 ${answerState ? 'text-emerald-300' : 'text-red-300'}`}>
                {answerState ? (
                  <span className="inline-flex items-center gap-1"><CheckCircle2 size={14} /> Correct</span>
                ) : (
                  <span className="inline-flex items-center gap-1"><XCircle size={14} /> Wrong</span>
                )}
              </p>
              {isChecking ? (
                <p className="text-sm text-slate-300">AI is evaluating your answer...</p>
              ) : (
                <>
                  <p className="text-sm text-slate-300">{currentMeta?.explanation || currentQuestion.explanation}</p>
                  <p className="text-xs text-slate-500 mt-2">
                    Source: {currentMeta?.source === 'ai' ? 'AI model' : 'Fallback key'}
                    {currentMeta?.source === 'ai' ? ` • Provider: ${currentMeta?.provider || 'N/A'} • Confidence: ${Math.round((currentMeta?.confidence || 0) * 100)}%` : ''}
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div className="card p-4">
        <p className="text-sm font-semibold text-slate-200 mb-3">Recent Saved Scores ({toTitle(language)} / {toTitle(topic)})</p>
        {topicHistory.length === 0 ? (
          <p className="text-sm text-slate-500">No saved quiz attempts yet for this language/topic.</p>
        ) : (
          <div className="space-y-2">
            {topicHistory.map((item) => (
              <div key={item.id} className="bg-slate-900 border border-slate-700 rounded p-3 flex items-center justify-between">
                <p className="text-sm text-slate-300">{new Date(item.timestamp).toLocaleString()}</p>
                <p className="text-sm text-emerald-300 font-semibold">{item.correct}/{item.total} ({item.percent}%)</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
