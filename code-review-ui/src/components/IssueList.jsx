import { ChevronDown, ChevronUp, Copy, ExternalLink, Wrench } from 'lucide-react';
import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// ─── Per-issue documentation links ────────────────────────────────────────────
const DOCS = {
  python: {
    runtime_error:     { title: 'Errors & Exceptions', url: 'https://docs.python.org/3/tutorial/errors.html' },
    logic_error:       { title: 'Control Flow',        url: 'https://docs.python.org/3/tutorial/controlflow.html' },
    security:          { title: 'OWASP Top 10',        url: 'https://owasp.org/www-project-top-ten/' },
    performance:       { title: 'Performance Tips',    url: 'https://wiki.python.org/moin/PythonSpeed/PerformanceTips' },
    style:             { title: 'PEP 8 Style Guide',   url: 'https://peps.python.org/pep-0008/' },
    naming:            { title: 'PEP 8 Naming',        url: 'https://peps.python.org/pep-0008/#naming-conventions' },
    type_error:        { title: 'Built-in Types',      url: 'https://docs.python.org/3/library/stdtypes.html' },
    undefined_variable:{ title: 'Execution Model',     url: 'https://docs.python.org/3/reference/executionmodel.html' },
    index_error:       { title: 'Data Structures',     url: 'https://docs.python.org/3/tutorial/datastructures.html' },
    division_by_zero:  { title: 'Numeric Types',       url: 'https://docs.python.org/3/library/stdtypes.html#numeric-types-int-float-complex' },
  },
  javascript: {
    runtime_error:     { title: 'Error Handling',      url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Control_flow_and_error_handling' },
    logic_error:       { title: 'Control Flow',        url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements' },
    security:          { title: 'OWASP Top 10',        url: 'https://owasp.org/www-project-top-ten/' },
    performance:       { title: 'Performance',         url: 'https://developer.mozilla.org/en-US/docs/Web/Performance' },
    style:             { title: 'Airbnb Style Guide',  url: 'https://github.com/airbnb/javascript' },
    type_error:        { title: 'JavaScript Types',    url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Data_structures' },
    undefined_variable:{ title: 'Scoping & Closures',  url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Functions#function_scope' },
  },
  typescript: {
    runtime_error:     { title: 'Narrowing',           url: 'https://www.typescriptlang.org/docs/handbook/2/narrowing.html' },
    type_error:        { title: 'Everyday Types',      url: 'https://www.typescriptlang.org/docs/handbook/2/everyday-types.html' },
    security:          { title: 'OWASP Top 10',        url: 'https://owasp.org/www-project-top-ten/' },
    style:             { title: 'TS Style Guide',      url: 'https://google.github.io/styleguide/tsguide.html' },
  },
  java: {
    runtime_error:     { title: 'Exceptions',          url: 'https://docs.oracle.com/javase/tutorial/essential/exceptions/' },
    security:          { title: 'OWASP Top 10',        url: 'https://owasp.org/www-project-top-ten/' },
    performance:       { title: 'JVM Performance',     url: 'https://docs.oracle.com/javase/8/docs/technotes/guides/vm/performance-enhancements-7.html' },
    style:             { title: 'Google Java Style',   url: 'https://google.github.io/styleguide/javaguide.html' },
    type_error:        { title: 'Java Types',          url: 'https://docs.oracle.com/javase/tutorial/java/nutsandbolts/datatypes.html' },
  },
  cpp: {
    runtime_error:     { title: 'C++ Exceptions',      url: 'https://en.cppreference.com/w/cpp/error/exception' },
    memory:            { title: 'Memory Management',   url: 'https://en.cppreference.com/w/cpp/memory' },
    security:          { title: 'OWASP Top 10',        url: 'https://owasp.org/www-project-top-ten/' },
    performance:       { title: 'C++ Perf Tips',       url: 'https://en.cppreference.com/w/cpp/language' },
    type_error:        { title: 'Type System',         url: 'https://en.cppreference.com/w/cpp/language/type' },
  },
  go: {
    runtime_error:     { title: 'Error Handling',      url: 'https://go.dev/blog/error-handling-and-go' },
    security:          { title: 'OWASP Top 10',        url: 'https://owasp.org/www-project-top-ten/' },
    performance:       { title: 'Profiling Go',        url: 'https://go.dev/blog/pprof' },
    style:             { title: 'Effective Go',        url: 'https://go.dev/doc/effective_go' },
  },
  rust: {
    runtime_error:     { title: 'Error Handling',      url: 'https://doc.rust-lang.org/book/ch09-00-error-handling.html' },
    memory:            { title: 'Ownership',           url: 'https://doc.rust-lang.org/book/ch04-00-understanding-ownership.html' },
    security:          { title: 'OWASP Top 10',        url: 'https://owasp.org/www-project-top-ten/' },
    performance:       { title: 'Rust Perf Book',      url: 'https://nnethercote.github.io/perf-book/' },
    style:             { title: 'Rust Style Guide',    url: 'https://doc.rust-lang.org/1.0.0/style/' },
  },
  csharp: {
    runtime_error:     { title: 'Exception Handling',  url: 'https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/exceptions/' },
    security:          { title: 'OWASP Top 10',        url: 'https://owasp.org/www-project-top-ten/' },
    performance:       { title: '.NET Performance',    url: 'https://learn.microsoft.com/en-us/dotnet/core/diagnostics/dotnet-counters' },
    style:             { title: 'C# Coding Conventions',url: 'https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/coding-style/coding-conventions' },
    type_error:        { title: 'C# Types',            url: 'https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/built-in-types' },
  },
};

const FALLBACK_LINKS = {
  security:   { title: 'OWASP Top 10',    url: 'https://owasp.org/www-project-top-ten/' },
  performance:{ title: 'Big-O Reference', url: 'https://www.bigocheatsheet.com/' },
};

function getLearnMoreLinks(issueType, language) {
  const raw = String(issueType || '').toLowerCase();
  const langMap = DOCS[language] || {};

  // Try exact match first, then partial key match
  let link = langMap[raw];
  if (!link) {
    const matchedKey = Object.keys(langMap).find((k) => raw.includes(k) || k.includes(raw));
    link = matchedKey ? langMap[matchedKey] : null;
  }

  // Fallback: detect category from type string
  if (!link) {
    if (/security|inject|xss|csrf|auth/.test(raw)) link = FALLBACK_LINKS.security;
    else if (/perf|complex|slow|memory/.test(raw))  link = FALLBACK_LINKS.performance;
  }

  return link ? [link] : [];
}

const SEVERITY_COLORS = {
  critical: 'badge-critical',
  high: 'badge-high',
  medium: 'badge-medium',
  low: 'badge-low',
};

function normalizeSeverity(value) {
  return String(value || '').toLowerCase();
}

export default function IssueList({ issues, severityFilter, typeFilter, language, onApplyFix }) {
  const [expandedIdx, setExpandedIdx] = useState(null);
  const [copiedIdx, setCopiedIdx] = useState(null);

  const filteredIssues = useMemo(() => {
    return issues.filter(issue => {
      const severityMatch = severityFilter === 'all' || normalizeSeverity(issue.severity) === severityFilter;
      const typeMatch = typeFilter === 'all' || String(issue.type || '').toLowerCase() === String(typeFilter).toLowerCase();
      return severityMatch && typeMatch;
    });
  }, [issues, severityFilter, typeFilter]);

  const handleCopy = (text, idx) => {
    navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 2000);
  };

  if (filteredIssues.length === 0) {
    return (
      <div className="card p-12 text-center">
        <p className="text-slate-400">No issues found with current filters</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {filteredIssues.map((issue, idx) => (
        <motion.div
          key={idx}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: idx * 0.05 }}
          className="card overflow-hidden"
        >
          {/* Issue Header */}
          <button
            onClick={() => setExpandedIdx(expandedIdx === idx ? null : idx)}
            className="w-full p-4 flex items-start justify-between hover:bg-slate-700 transition-colors group"
          >
            <div className="flex items-start gap-4 flex-1 text-left">
              <span className={`${SEVERITY_COLORS[issue.severity]} flex-shrink-0 mt-0.5`}>
                {String(issue.severity || '?').charAt(0).toUpperCase()}
              </span>
              <div className="flex-1 min-w-0">
                <h4 className="font-semibold text-white group-hover:text-blue-400 transition-colors truncate">
                  {issue.title}
                </h4>
                <p className="text-sm text-slate-400 mt-1">
                  Line {issue.line} • {issue.type.replace(/_/g, ' ')}
                </p>
              </div>
            </div>
            <div className="flex-shrink-0 ml-4">
              {expandedIdx === idx ? (
                <ChevronUp size={20} className="text-slate-400" />
              ) : (
                <ChevronDown size={20} className="text-slate-400" />
              )}
            </div>
          </button>

          {/* Issue Details */}
          <AnimatePresence>
            {expandedIdx === idx && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <div className="border-t border-slate-700 px-4 py-4 bg-slate-900/50 space-y-4">
                  {/* Description */}
                  {issue.description && (
                    <div>
                      <h5 className="text-sm font-semibold text-slate-300 mb-2">Description</h5>
                      <p className="text-sm text-slate-400">{issue.description}</p>
                    </div>
                  )}

                  {/* Explanation */}
                  {(issue.explanation || issue.description || issue.fix) && (
                    <div>
                      <h5 className="text-sm font-semibold text-slate-300 mb-2">Why This Matters</h5>
                      <p className="text-sm text-slate-400">{issue.explanation || issue.description || issue.fix}</p>
                    </div>
                  )}

                  {/* Suggested Fix */}
                  {(issue.suggested_fix || issue.fix) && (
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <h5 className="text-sm font-semibold text-slate-300">Suggested Fix</h5>
                        <div className="flex items-center gap-2">
                          {onApplyFix && issue.line && (
                            <button
                              onClick={() => onApplyFix(issue.line, issue.suggested_fix || issue.fix)}
                              className="btn-small flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300"
                              title={`Apply fix to line ${issue.line} in editor`}
                            >
                              <Wrench size={13} />
                              Apply Fix
                            </button>
                          )}
                          <button
                            onClick={() => handleCopy(issue.suggested_fix || issue.fix, `fix-${idx}`)}
                            className="btn-small flex items-center gap-2"
                          >
                            <Copy size={14} />
                            {copiedIdx === `fix-${idx}` ? 'Copied!' : 'Copy'}
                          </button>
                        </div>
                      </div>
                      <pre className="bg-slate-800 p-3 rounded text-sm text-slate-300 overflow-auto max-h-32">
                        {issue.suggested_fix || issue.fix}
                      </pre>
                    </div>
                  )}

                  {/* Improved Code */}
                  {issue.improved_code && (
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <h5 className="text-sm font-semibold text-slate-300">Improved Code</h5>
                        <button
                          onClick={() => handleCopy(issue.improved_code, `improved-${idx}`)}
                          className="btn-small flex items-center gap-2"
                        >
                          <Copy size={14} />
                          {copiedIdx === `improved-${idx}` ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                      <pre className="bg-slate-800 p-3 rounded text-sm text-green-300 overflow-auto max-h-32">
                        {issue.improved_code}
                      </pre>
                    </div>
                  )}

                  {/* Severity and Type Tags */}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <span className={SEVERITY_COLORS[normalizeSeverity(issue.severity)] || 'badge bg-slate-700 text-slate-300'}>
                      {normalizeSeverity(issue.severity).charAt(0).toUpperCase() + normalizeSeverity(issue.severity).slice(1)} Severity
                    </span>
                    <span className="badge bg-slate-700 text-slate-300">
                      {issue.type.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {/* Learn More links */}
                  {(() => {
                    const links = getLearnMoreLinks(issue.type, language);
                    if (!links.length) return null;
                    return (
                      <div className="pt-2 border-t border-slate-700/50">
                        <p className="text-xs text-slate-500 mb-1.5 uppercase tracking-wide">Learn More</p>
                        <div className="flex flex-wrap gap-2">
                          {links.map((link) => (
                            <a
                              key={link.url}
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
                            >
                              <ExternalLink size={11} />
                              {link.title}
                            </a>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      ))}
    </div>
  );
}
