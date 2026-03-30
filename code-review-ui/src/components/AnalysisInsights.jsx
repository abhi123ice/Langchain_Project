import { useMemo, useState } from 'react';
import { AlertTriangle, Lightbulb, GitCompareArrows, Copy } from 'lucide-react';
import { motion } from 'framer-motion';

function firstNonEmpty(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value;
    }
  }
  return '';
}

function normalizeSuggestions(report, issues) {
  const base = [];

  if (Array.isArray(report?.suggestions)) {
    base.push(...report.suggestions.filter((item) => typeof item === 'string' && item.trim()));
  }

  if (Array.isArray(report?.highlights)) {
    base.push(...report.highlights.filter((item) => typeof item === 'string' && item.trim()));
  }

  const issueBased = issues
    .filter((issue) => String(issue?.type || '').toLowerCase() === 'performance' || /performance|optimiz/i.test(issue.title || ''))
    .map((issue) => firstNonEmpty(issue.fix, issue.suggested_fix, issue.explanation))
    .filter(Boolean);

  return Array.from(new Set([...base, ...issueBased])).slice(0, 8);
}

function buildCorrectedCode(report, issues) {
  const topIssuePatch = issues
    .map((issue) => firstNonEmpty(issue.correction?.after, issue.improved_code, issue.suggested_fix))
    .find(Boolean);

  return firstNonEmpty(report?.refactored_code, topIssuePatch);
}

export default function AnalysisInsights({ report, originalCode, issues, guidedHints = [] }) {
  const [copied, setCopied] = useState('');
  const [hintStep, setHintStep] = useState(0);
  const [showCorrectedCode, setShowCorrectedCode] = useState(false);

  const explanations = useMemo(() => {
    return issues.slice(0, 10).map((issue) => ({
      id: issue.id,
      line: issue.line,
      severity: issue.severity,
      title: issue.title,
      explanation: firstNonEmpty(issue.explanation, issue.description, issue.fix, 'No explanation available.'),
    }));
  }, [issues]);

  const suggestions = useMemo(() => normalizeSuggestions(report, issues), [report, issues]);
  const correctedCode = useMemo(() => buildCorrectedCode(report, issues), [report, issues]);

  async function copyToClipboard(text, key) {
    if (!text) {
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(''), 1500);
    } catch {
      setCopied('');
    }
  }

  return (
    <div className="space-y-6">
      <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card p-6">
        <div className="flex items-center gap-2 mb-4">
          <AlertTriangle size={18} className="text-amber-400" />
          <h3 className="subsection-title mb-0">Error Explanations</h3>
        </div>

        {explanations.length === 0 ? (
          <p className="text-slate-400 text-sm">No issues detected. Your code looks clean.</p>
        ) : (
          <div className="space-y-3">
            {explanations.map((item) => (
              <article key={item.id} className="bg-slate-900/70 border border-slate-700 rounded-lg p-3">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-sm font-semibold text-slate-100">{item.title}</p>
                  <span className="text-xs px-2 py-1 rounded bg-slate-700 text-slate-200 uppercase">{item.severity}</span>
                </div>
                <p className="text-xs text-slate-400 mb-2">Line {item.line}</p>
                <p className="text-sm text-slate-300 leading-6">{item.explanation}</p>
              </article>
            ))}
          </div>
        )}
      </motion.section>

      <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.05 }} className="card p-6">
        <div className="flex items-center gap-2 mb-4">
          <Lightbulb size={18} className="text-blue-400" />
          <h3 className="subsection-title mb-0">Optimization Suggestions</h3>
        </div>

        {suggestions.length === 0 ? (
          <p className="text-slate-400 text-sm">No optimization suggestions available for this result.</p>
        ) : (
          <ul className="space-y-2">
            {suggestions.map((tip, index) => (
              <li key={`${tip}-${index}`} className="text-sm text-slate-300 bg-slate-900/70 border border-slate-700 rounded-lg px-3 py-2">
                {tip}
              </li>
            ))}
          </ul>
        )}
      </motion.section>

      <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }} className="card p-6">
        <div className="flex items-center gap-2 mb-4">
          <GitCompareArrows size={18} className="text-purple-400" />
          <h3 className="subsection-title mb-0">Guided Debugging</h3>
        </div>

        <div className="mb-4 rounded-xl border border-violet-700/30 bg-violet-950/20 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <p className="text-sm font-semibold text-violet-200">Work through hints before revealing the full fix</p>
              <p className="text-xs text-slate-400">This is designed to build debugging skill rather than shortcut directly to the answer.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {guidedHints.slice(0, 3).map((_, idx) => (
                <button
                  key={`hint-${idx}`}
                  type="button"
                  className="btn-small"
                  onClick={() => setHintStep((prev) => Math.max(prev, idx + 1))}
                >
                  Hint {idx + 1}
                </button>
              ))}
              <button
                type="button"
                className="btn-small border-emerald-700/40 text-emerald-300"
                onClick={() => setShowCorrectedCode(true)}
              >
                Reveal Fix
              </button>
            </div>
          </div>

          {hintStep > 0 ? (
            <div className="space-y-2">
              {guidedHints.slice(0, hintStep).map((hint, idx) => (
                <div key={`guided-${idx}`} className="rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2">
                  <p className="text-xs uppercase tracking-wide text-violet-300 mb-1">Hint {idx + 1}</p>
                  <p className="text-sm text-slate-300">{hint}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400">Start with Hint 1 to inspect the problem area before revealing the corrected version.</p>
          )}
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <div className="bg-slate-900 border border-slate-700 rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-slate-700">
              <p className="text-xs uppercase tracking-wide text-slate-400">Original Code (with errors)</p>
              <button
                type="button"
                className="btn-small"
                onClick={() => copyToClipboard(originalCode, 'original')}
              >
                <Copy size={14} /> {copied === 'original' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="m-0 p-3 text-xs text-red-200 max-h-80 overflow-auto whitespace-pre-wrap">{originalCode || 'No original code available.'}</pre>
          </div>

          <div className="bg-slate-900 border border-slate-700 rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-slate-700">
              <p className="text-xs uppercase tracking-wide text-slate-400">Corrected Code</p>
              {showCorrectedCode ? (
                <button
                  type="button"
                  className="btn-small"
                  onClick={() => copyToClipboard(correctedCode, 'corrected')}
                >
                  <Copy size={14} /> {copied === 'corrected' ? 'Copied' : 'Copy'}
                </button>
              ) : null}
            </div>
            {showCorrectedCode ? (
              <pre className="m-0 p-3 text-xs text-green-200 max-h-80 overflow-auto whitespace-pre-wrap">
                {correctedCode || 'No corrected code was produced for this analysis.'}
              </pre>
            ) : (
              <div className="p-4 min-h-[220px] flex items-center justify-center text-center">
                <div>
                  <p className="text-sm font-semibold text-slate-200 mb-2">Corrected code is hidden for now</p>
                  <p className="text-xs text-slate-400 max-w-xs">
                    Use the guided hints first, then reveal the fix when you want to verify your reasoning.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.section>
    </div>
  );
}
