import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Trophy, Bot, ChevronDown, ChevronUp, Layers } from 'lucide-react';

// ─── Helpers ──────────────────────────────────────────────────────────────────
const PROVIDER_LABELS = {
  groq:    'Groq',
  openai:  'OpenAI',
  chatgpt: 'ChatGPT',
  gemini:  'Gemini',
  custom:  'Custom',
};

const PROVIDER_COLORS = {
  groq:    { border: 'border-blue-500',   text: 'text-blue-400',   bg: 'bg-blue-900/20'   },
  openai:  { border: 'border-emerald-500',text: 'text-emerald-400',bg: 'bg-emerald-900/20' },
  chatgpt: { border: 'border-teal-500',   text: 'text-teal-400',   bg: 'bg-teal-900/20'   },
  gemini:  { border: 'border-violet-500', text: 'text-violet-400', bg: 'bg-violet-900/20'  },
  custom:  { border: 'border-slate-500',  text: 'text-slate-400',  bg: 'bg-slate-800/40'  },
};

const DEFAULT_COLOR = { border: 'border-slate-600', text: 'text-slate-400', bg: 'bg-slate-800/40' };

function scoreColor(v) {
  if (v >= 80) return 'text-emerald-400';
  if (v >= 60) return 'text-yellow-400';
  if (v >= 40) return 'text-orange-400';
  return 'text-red-400';
}

// Derive a numeric "quality score" per provider result for picking a winner
function calcProviderScore(result) {
  if (!result) return 0;
  const s = result.score?.overall ?? result.score ?? 0;
  const issueCount = Array.isArray(result.issues) ? result.issues.length : 0;
  const confidence = result.confidence_breakdown?.overall_average ?? 0;
  // Weighted: score matters most, penalties for many issues, bonus for high confidence
  return Number(s) * 0.7 - issueCount * 0.5 + confidence * 20;
}

// ─── Single provider result card ──────────────────────────────────────────────
function ProviderCard({ providerKey, result, isWinner, isActive, onClick }) {
  const colors = PROVIDER_COLORS[providerKey] || DEFAULT_COLOR;
  const label  = PROVIDER_LABELS[providerKey] || providerKey;

  const score      = result?.score?.overall ?? result?.score ?? null;
  const issueCount = Array.isArray(result?.issues) ? result.issues.length : (result?.ai_issue_count ?? '?');
  const summary    = result?.summary || result?.ai_review?.summary || 'No summary available.';
  const confidence = result?.confidence_breakdown?.overall_average;
  const status     = result?.status || '?';

  const recommendations = useMemo(() => {
    const items = [
      ...(Array.isArray(result?.recommendations) ? result.recommendations : []),
    ].filter((s) => typeof s === 'string' && s.trim());
    return items.slice(0, 4);
  }, [result]);

  return (
    <motion.div
      layout
      onClick={onClick}
      className={`card overflow-hidden cursor-pointer transition-all ${
        isActive ? `border-2 ${colors.border}` : 'border border-slate-700 hover:border-slate-500'
      }`}
    >
      {/* Card header */}
      <div className={`px-4 py-3 flex items-center justify-between ${isActive ? colors.bg : ''}`}>
        <div className="flex items-center gap-2">
          <Bot size={16} className={colors.text} />
          <span className={`font-semibold text-sm ${isActive ? colors.text : 'text-slate-300'}`}>
            {label}
          </span>
          {isWinner && (
            <span className="inline-flex items-center gap-1 text-xs bg-yellow-900/40 text-yellow-400 border border-yellow-600/40 rounded-full px-2 py-0.5">
              <Trophy size={10} />
              Best
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {score !== null && (
            <span className={`text-lg font-bold ${scoreColor(Number(score))}`}>
              {Math.round(Number(score))}
            </span>
          )}
          {isActive ? <ChevronUp size={14} className="text-slate-400" /> : <ChevronDown size={14} className="text-slate-400" />}
        </div>
      </div>

      {/* Quick stats row */}
      <div className="px-4 py-2 flex gap-4 text-xs text-slate-500 border-t border-slate-700/50">
        <span>Issues: <span className="text-slate-300">{issueCount}</span></span>
        {confidence != null && (
          <span>Confidence: <span className="text-slate-300">{Math.round(confidence * 100)}%</span></span>
        )}
        <span>Status: <span className={status === 'ok' ? 'text-emerald-400' : 'text-amber-400'}>{status}</span></span>
      </div>

      {/* Expanded detail */}
      <AnimatePresence initial={false}>
        {isActive && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="px-4 pb-4 pt-2 space-y-3 border-t border-slate-700/50">
              {/* Summary */}
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-500 mb-1">Summary</p>
                <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">{summary}</p>
              </div>

              {/* Recommendations */}
              {recommendations.length > 0 && (
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500 mb-1">Recommendations</p>
                  <ul className="space-y-1">
                    {recommendations.map((r, i) => (
                      <li key={i} className="text-sm text-slate-400 flex gap-2">
                        <span className={`mt-0.5 flex-shrink-0 ${colors.text}`}>›</span>
                        {r}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Corrected code snippet */}
              {result?.corrected_code && (
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500 mb-1">Corrected Code (preview)</p>
                  <pre className="bg-slate-900 rounded p-3 text-xs text-green-300 overflow-auto max-h-40">
                    {result.corrected_code}
                  </pre>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────
export default function ProviderComparison({ report }) {
  const [activeProvider, setActiveProvider] = useState(null);

  // Extract ensemble map: { groq: {...}, chatgpt: {...}, ... }
  const ensemble = useMemo(() => {
    const raw = report?.ai_review?.ensemble;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
    // Single provider run — wrap the ai_review itself
    const single = report?.ai_review;
    if (single?.provider && single?.status === 'ok') {
      return { [single.provider]: single };
    }
    return null;
  }, [report]);

  const providerKeys = useMemo(() => (ensemble ? Object.keys(ensemble) : []), [ensemble]);

  const winnerKey = useMemo(() => {
    if (!ensemble || providerKeys.length < 2) return null;
    return providerKeys.reduce((best, key) =>
      calcProviderScore(ensemble[key]) > calcProviderScore(ensemble[best]) ? key : best
    , providerKeys[0]);
  }, [ensemble, providerKeys]);

  if (!ensemble || providerKeys.length === 0) return null;

  const handleCardClick = (key) =>
    setActiveProvider((prev) => (prev === key ? null : key));

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="card p-6"
    >
      <div className="flex items-center gap-2 mb-4">
        <Layers size={17} className="text-indigo-400" />
        <h3 className="font-semibold text-white">
          Provider Comparison
          <span className="ml-2 text-xs font-normal text-slate-400">({providerKeys.length} providers)</span>
        </h3>
      </div>

      {/* Score comparison bar */}
      {providerKeys.length > 1 && (
        <div className="grid gap-2 mb-4" style={{ gridTemplateColumns: `repeat(${providerKeys.length}, 1fr)` }}>
          {providerKeys.map((key) => {
            const score = Math.round(ensemble[key]?.score?.overall ?? ensemble[key]?.score ?? 0);
            const colors = PROVIDER_COLORS[key] || DEFAULT_COLOR;
            return (
              <div key={key} className="text-center">
                <p className="text-xs text-slate-500 mb-1">{PROVIDER_LABELS[key] || key}</p>
                <p className={`text-2xl font-bold ${scoreColor(score)}`}>{score}</p>
                <div className="h-1 rounded-full bg-slate-700 mt-1 mx-2 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${score}%` }}
                    transition={{ duration: 0.6, ease: 'easeOut' }}
                    className={`h-full rounded-full ${colors.bg.replace('bg-', 'bg-').replace('/20', '')}`}
                    style={{ background: key === 'groq' ? '#3b82f6' : key === 'openai' ? '#10b981' : key === 'chatgpt' ? '#14b8a6' : key === 'gemini' ? '#a855f7' : '#64748b' }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Per-provider expandable cards */}
      <div className="space-y-2">
        {providerKeys.map((key) => (
          <ProviderCard
            key={key}
            providerKey={key}
            result={ensemble[key]}
            isWinner={key === winnerKey}
            isActive={activeProvider === key}
            onClick={() => handleCardClick(key)}
          />
        ))}
      </div>
    </motion.div>
  );
}
