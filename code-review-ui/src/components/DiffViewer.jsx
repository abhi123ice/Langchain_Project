import { useState, useMemo } from 'react';
import { GitCompare, ChevronDown, ChevronUp, Copy, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// ─── Myers-style line-level diff ──────────────────────────────────────────────
function diffLines(original, corrected) {
  const a = original.split('\n');
  const b = corrected.split('\n');
  const m = a.length;
  const n = b.length;

  // Build LCS table (dynamic programming)
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  // Backtrack to build diff operations
  const ops = [];
  let i = 0, j = 0;
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) {
      ops.push({ type: 'equal', text: a[i] });
      i++; j++;
    } else if (j < n && (i >= m || dp[i + 1][j] <= dp[i][j + 1])) {
      ops.push({ type: 'add', text: b[j] });
      j++;
    } else {
      ops.push({ type: 'remove', text: a[i] });
      i++;
    }
  }
  return ops;
}

// Build side-by-side paired rows from diff ops
function buildSideBySide(ops) {
  const rows = [];
  let leftNo = 1;
  let rightNo = 1;

  for (const op of ops) {
    if (op.type === 'equal') {
      rows.push({ leftNo: leftNo++, rightNo: rightNo++, leftText: op.text, rightText: op.text, type: 'equal' });
    } else if (op.type === 'remove') {
      rows.push({ leftNo: leftNo++, rightNo: null, leftText: op.text, rightText: null, type: 'remove' });
    } else {
      rows.push({ leftNo: null, rightNo: rightNo++, leftText: null, rightText: op.text, type: 'add' });
    }
  }
  return rows;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const CONTEXT_LINES = 3; // lines of equal context to show around changes

function buildCompactRows(rows) {
  // Mark which rows have changes nearby
  const changed = rows.map((r) => r.type !== 'equal');
  const visible = rows.map((_, i) => {
    for (let d = -CONTEXT_LINES; d <= CONTEXT_LINES; d++) {
      const idx = i + d;
      if (idx >= 0 && idx < rows.length && changed[idx]) return true;
    }
    return false;
  });

  const result = [];
  let inGap = false;
  for (let i = 0; i < rows.length; i++) {
    if (visible[i]) {
      inGap = false;
      result.push({ ...rows[i], _gap: false });
    } else if (!inGap) {
      inGap = true;
      result.push({ _gap: true, _gapSize: 0 });
    } else {
      result[result.length - 1]._gapSize++;
    }
  }
  return result;
}

// Row styling
const ROW_STYLES = {
  equal:  { row: 'bg-transparent', left: 'text-slate-300', right: 'text-slate-300', ln: 'text-slate-600' },
  remove: { row: 'bg-red-900/30',  left: 'text-red-300',   right: 'text-slate-500 bg-slate-800/60', ln: 'text-red-500' },
  add:    { row: 'bg-green-900/30',left: 'text-slate-500 bg-slate-800/60', right: 'text-green-300',  ln: 'text-green-500' },
};

// ─── Component ────────────────────────────────────────────────────────────────
export default function DiffViewer({ originalCode, correctedCode }) {
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(true);
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState('split'); // 'split' | 'unified'

  const hasContent = typeof originalCode === 'string' && typeof correctedCode === 'string'
    && originalCode.trim() !== correctedCode.trim();

  const { rows, stats } = useMemo(() => {
    if (!hasContent) return { rows: [], stats: { added: 0, removed: 0 } };
    const ops = diffLines(originalCode, correctedCode);
    const allRows = buildSideBySide(ops);
    const added = allRows.filter((r) => r.type === 'add').length;
    const removed = allRows.filter((r) => r.type === 'remove').length;
    return { rows: allRows, stats: { added, removed } };
  }, [originalCode, correctedCode, hasContent]);

  const displayRows = useMemo(() => {
    if (!compact) return rows.map((r) => ({ ...r, _gap: false }));
    return buildCompactRows(rows);
  }, [rows, compact]);

  const handleCopy = () => {
    navigator.clipboard.writeText(correctedCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!hasContent) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="card overflow-hidden"
    >
      {/* Header */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-700/40 transition-colors"
      >
        <div className="flex items-center gap-3">
          <GitCompare size={18} className="text-indigo-400" />
          <span className="font-semibold text-white">Code Diff</span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-green-900/50 text-green-400 font-mono">
            +{stats.added}
          </span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-red-900/50 text-red-400 font-mono">
            -{stats.removed}
          </span>
        </div>
        {open ? <ChevronUp size={18} className="text-slate-400" /> : <ChevronDown size={18} className="text-slate-400" />}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            {/* Toolbar */}
            <div className="flex items-center justify-between px-4 py-2 border-t border-b border-slate-700 bg-slate-800/60">
              <div className="flex gap-1">
                <button
                  onClick={() => setView('split')}
                  className={`px-3 py-1 text-xs rounded transition-colors ${view === 'split' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  Split
                </button>
                <button
                  onClick={() => setView('unified')}
                  className={`px-3 py-1 text-xs rounded transition-colors ${view === 'unified' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  Unified
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setCompact((v) => !v)}
                  className="text-xs text-slate-400 hover:text-white transition-colors"
                >
                  {compact ? 'Show Full File' : 'Compact View'}
                </button>
                <button
                  onClick={handleCopy}
                  className="btn-small flex items-center gap-1"
                >
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? 'Copied!' : 'Copy Fixed'}
                </button>
              </div>
            </div>

            {/* Diff table */}
            <div className="overflow-auto max-h-[520px] text-xs font-mono">
              {view === 'split' ? (
                <SplitView rows={displayRows} />
              ) : (
                <UnifiedView rows={displayRows} />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ─── Split View ───────────────────────────────────────────────────────────────
function SplitView({ rows }) {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="bg-slate-800 text-slate-400 text-xs">
          <th className="w-10 px-2 py-1 text-right font-normal border-r border-slate-700">#</th>
          <th className="px-3 py-1 text-left font-normal border-r border-slate-600 w-1/2">Original</th>
          <th className="w-10 px-2 py-1 text-right font-normal border-r border-slate-700">#</th>
          <th className="px-3 py-1 text-left font-normal w-1/2">Corrected</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => {
          if (row._gap) {
            return (
              <tr key={`gap-${i}`} className="bg-slate-800/40">
                <td colSpan={4} className="text-center text-slate-500 py-1 text-xs">
                  ⋯ {row._gapSize + 1} unchanged lines hidden ⋯
                </td>
              </tr>
            );
          }
          const style = ROW_STYLES[row.type] || ROW_STYLES.equal;
          return (
            <tr key={i} className={`${style.row} hover:brightness-110`}>
              {/* Left line number */}
              <td className={`px-2 py-0.5 text-right select-none border-r border-slate-700/50 ${style.ln}`}>
                {row.leftNo ?? ''}
              </td>
              {/* Left code */}
              <td className={`px-3 py-0.5 whitespace-pre border-r border-slate-600/40 ${style.left}`}>
                {row.leftText !== null ? (
                  <span>
                    {row.type === 'remove' && <span className="text-red-500 mr-1">-</span>}
                    {row.leftText}
                  </span>
                ) : (
                  <span className="opacity-0">·</span>
                )}
              </td>
              {/* Right line number */}
              <td className={`px-2 py-0.5 text-right select-none border-r border-slate-700/50 ${style.ln}`}>
                {row.rightNo ?? ''}
              </td>
              {/* Right code */}
              <td className={`px-3 py-0.5 whitespace-pre ${style.right}`}>
                {row.rightText !== null ? (
                  <span>
                    {row.type === 'add' && <span className="text-green-500 mr-1">+</span>}
                    {row.rightText}
                  </span>
                ) : (
                  <span className="opacity-0">·</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ─── Unified View ─────────────────────────────────────────────────────────────
function UnifiedView({ rows }) {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="bg-slate-800 text-slate-400 text-xs">
          <th className="w-10 px-2 py-1 text-right font-normal border-r border-slate-700">orig</th>
          <th className="w-10 px-2 py-1 text-right font-normal border-r border-slate-700">new</th>
          <th className="px-3 py-1 text-left font-normal">Code</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => {
          if (row._gap) {
            return (
              <tr key={`gap-${i}`} className="bg-slate-800/40">
                <td colSpan={3} className="text-center text-slate-500 py-1 text-xs">
                  ⋯ {row._gapSize + 1} unchanged lines hidden ⋯
                </td>
              </tr>
            );
          }
          const style = ROW_STYLES[row.type] || ROW_STYLES.equal;
          const prefix = row.type === 'add' ? '+' : row.type === 'remove' ? '-' : ' ';
          const prefixColor = row.type === 'add' ? 'text-green-400' : row.type === 'remove' ? 'text-red-400' : 'text-slate-600';
          const lineText = row.type === 'remove' ? row.leftText : row.rightText;

          return (
            <tr key={i} className={`${style.row} hover:brightness-110`}>
              <td className={`px-2 py-0.5 text-right select-none border-r border-slate-700/50 ${style.ln}`}>
                {row.leftNo ?? ''}
              </td>
              <td className={`px-2 py-0.5 text-right select-none border-r border-slate-700/50 ${style.ln}`}>
                {row.rightNo ?? ''}
              </td>
              <td className={`px-3 py-0.5 whitespace-pre ${row.type === 'add' ? 'text-green-300' : row.type === 'remove' ? 'text-red-300' : 'text-slate-300'}`}>
                <span className={`mr-2 ${prefixColor}`}>{prefix}</span>
                {lineText}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
