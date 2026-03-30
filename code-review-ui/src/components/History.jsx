import { useEffect, useMemo, useState } from 'react';
import { Trash2, Eye, Code2, Pin, PinOff, Download, CheckSquare, Square, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { getAnalyzeMlPatterns } from '../api';
import { createPdfLayout, scoreTone } from '../utils/pdfReport';

const HISTORY_KEY = 'code_review_history_v1';
const PREFILL_KEY = 'code_review_prefill_v1';
const PAGE_SIZE = 10;

export default function History() {
  const navigate = useNavigate();
  const [history, setHistory] = useState([]);
  const [expandedId, setExpandedId] = useState(null);
  const [mlPatterns, setMlPatterns] = useState(null);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pinOnly, setPinOnly] = useState(false);
  const [customFromDate, setCustomFromDate] = useState('');
  const [customToDate, setCustomToDate] = useState('');

  useEffect(() => {
    const stored = localStorage.getItem(HISTORY_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        const list = Array.isArray(parsed) ? parsed : [];
        const normalized = list.map((item, idx) => {
          if (item?.id) return item;
          return {
            ...item,
            id: `${Number(item?.timestamp || Date.now())}-${idx}-${Math.random().toString(16).slice(2)}`,
          };
        });
        setHistory(normalized);
        localStorage.setItem(HISTORY_KEY, JSON.stringify(normalized));
        // Load ML patterns from the history
        if (normalized.length > 0) {
          getAnalyzeMlPatterns({ history: normalized })
            .then((res) => { if (res?.status === 'ok') setMlPatterns(res.ml_patterns); })
            .catch(() => {});
        }
      } catch {
        setHistory([]);
      }
    }
  }, []);

  const handleDelete = (idx) => {
    const target = history[idx];
    const targetKey = target?.id || '';
    const updated = history.filter((_, i) => i !== idx);
    setHistory(updated);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    setSelectedKeys((prev) => prev.filter((key) => key !== targetKey));
  };

  const handleDeleteSelected = () => {
    if (selectedKeys.length === 0) return;
    if (!window.confirm(`Delete ${selectedKeys.length} selected entries?`)) return;

    const selected = new Set(selectedKeys);
    const updated = history.filter((item) => !selected.has(item?.id || ''));
    setHistory(updated);
    setSelectedKeys([]);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  };

  const handleTogglePin = (idx) => {
    const updated = history.map((item, i) => {
      if (i !== idx) return item;
      return { ...item, pinned: !item?.pinned };
    });
    setHistory(updated);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  };

  const toggleSelectEntry = (key) => {
    setSelectedKeys((prev) => (
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    ));
  };

  const handleReuseCode = (item) => {
    try {
      sessionStorage.setItem(
        PREFILL_KEY,
        JSON.stringify({
          inputCode: item?.inputCode || '',
          language: item?.language || 'python',
        })
      );
    } catch {
      // Ignore session storage errors.
    }
    navigate('/analyze');
  };

  const handleClearAll = () => {
    if (window.confirm('Are you sure? This cannot be undone.')) {
      setHistory([]);
      setSelectedKeys([]);
      localStorage.removeItem(HISTORY_KEY);
    }
  };

  const handleExportJson = () => {
    const selected = sortedHistory.filter((item) => selectedKeys.includes(item._key));
    if (selected.length === 0) return;

    const payload = selected.map((item) => ({
      id: item.id,
      timestamp: item.timestamp,
      language: item.language,
      score: item.score,
      issueCount: item.issueCount,
      aiStatus: item.aiStatus,
      aiProvider: item.aiProvider,
      summary: item.summary,
      inputCode: item.inputCode,
      correctedCode: item.correctedCode,
      pinned: Boolean(item.pinned),
    }));

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `history-export-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCurrentPageJson = () => {
    if (pagedHistory.length === 0) return;

    const payload = pagedHistory.map((item) => ({
      id: item.id,
      timestamp: item.timestamp,
      language: item.language,
      score: item.score,
      issueCount: item.issueCount,
      aiStatus: item.aiStatus,
      aiProvider: item.aiProvider,
      summary: item.summary,
      inputCode: item.inputCode,
      correctedCode: item.correctedCode,
      pinned: Boolean(item.pinned),
    }));

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `history-page-${currentPage}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const buildPdfFromEntries = async (entries, filenamePrefix) => {
    if (!entries || entries.length === 0) return;

    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const layout = createPdfLayout(doc, {
      title: 'Code Review History Export',
      subtitle: `Generated ${new Date().toLocaleString()} · ${entries.length} selected entr${entries.length === 1 ? 'y' : 'ies'} from your analysis history`,
      brand: 'LangChain Review',
      accent: [8, 145, 178],
      themeName: 'cyan',
    });

    layout.pillRow([
      `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`,
      'History Snapshot',
      'Formatted Export',
    ]);

    const avgScore = Math.round(entries.reduce((sum, item) => sum + Number(item.score || 0), 0) / Math.max(1, entries.length));
    const avgIssues = (entries.reduce((sum, item) => sum + Number(item.issueCount || 0), 0) / Math.max(1, entries.length)).toFixed(1);
    const aiEnabledCount = entries.filter((item) => String(item.aiStatus || '').toLowerCase() === 'ok').length;

    layout.metricGrid([
      { label: 'Average Score', value: `${avgScore}`, color: scoreTone(avgScore) },
      { label: 'Average Issues', value: `${avgIssues}` },
      { label: 'AI-Assisted Runs', value: `${aiEnabledCount}` },
    ]);

    const trendPoints = [...entries]
      .sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0))
      .slice(-12)
      .map((item, index) => ({
        label: `${index + 1}`,
        value: Number(item.score || 0),
      }));
    if (trendPoints.length >= 2) {
      layout.miniLineChart('Score Trend', trendPoints, { min: 0, max: 100 });
    }

    entries.forEach((item, idx) => {
      layout.sectionTitle(`${idx + 1}. ${String(item.language || 'code').toUpperCase()} Analysis`);
      layout.pillRow([
        formatDate(item.timestamp),
        `Score ${item.score || 0}`,
        `${item.issueCount || 0} issue${Number(item.issueCount || 0) === 1 ? '' : 's'}`,
        `AI ${item.aiStatus || 'disabled'}`,
        item.pinned ? 'Pinned' : null,
      ]);

      layout.metricGrid([
        { label: 'Score', value: `${item.score || 0}`, color: scoreTone(Number(item.score || 0)) },
        { label: 'Issues', value: `${item.issueCount || 0}` },
      ]);

      layout.infoCard('Analysis Summary', [
        item.summary || 'No summary available for this entry.',
        `AI Provider: ${item.aiProvider || 'N/A'}`,
      ]);

      if (Array.isArray(item.issueTypes) && item.issueTypes.length > 0) {
        layout.sectionTitle('Issue Types', true);
        layout.pillRow(item.issueTypes.map((type) => String(type).replace(/_/g, ' ')));
      }

      layout.codeBlock('Input Code', String(item.inputCode || 'N/A').slice(0, 5000), { codeColor: [191, 219, 254], syntaxHighlight: true });
      layout.codeBlock('Corrected Code', String(item.correctedCode || 'N/A').slice(0, 5000), { codeColor: [167, 243, 208], syntaxHighlight: true });
      layout.divider(0, 18);
    });

    layout.finalize(`${filenamePrefix}-${Date.now()}.pdf`);
  };

  const handleExportPdf = async () => {
    const selected = sortedHistory.filter((item) => selectedKeys.includes(item._key));
    await buildPdfFromEntries(selected, 'history-export');
  };

  const handleExportCurrentPagePdf = async () => {
    await buildPdfFromEntries(pagedHistory, `history-page-${currentPage}`);
  };

  const formatDate = (timestamp) => {
    return new Date(timestamp).toLocaleString();
  };

  const languageOptions = useMemo(() => {
    const unique = new Set(
      history
        .map((item) => String(item?.language || '').toLowerCase())
        .filter(Boolean)
    );
    return Array.from(unique).sort();
  }, [history]);

  const filteredHistory = useMemo(() => {
    const now = Date.now();
    const indexed = history.map((item, idx) => ({
      ...item,
      _index: idx,
      _key: item?.id || `${item?.timestamp || 0}-${idx}`,
    }));

    return indexed.filter((item) => {
      const itemLanguage = String(item?.language || '').toLowerCase();
      const ts = Number(item?.timestamp || 0);
      const query = searchQuery.trim().toLowerCase();
      const haystack = [
        item?.inputCode || '',
        item?.summary || '',
        item?.correctedCode || '',
      ]
        .join('\n')
        .toLowerCase();

      if (languageFilter !== 'all' && itemLanguage !== languageFilter) {
        return false;
      }

      if (pinOnly && !item?.pinned) {
        return false;
      }

      if (query && !haystack.includes(query)) {
        return false;
      }

      if (dateFilter === 'today') {
        const dayAgo = now - 24 * 60 * 60 * 1000;
        if (!ts || ts < dayAgo) return false;
      }

      if (dateFilter === '7d') {
        const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
        if (!ts || ts < sevenDaysAgo) return false;
      }

      if (dateFilter === '30d') {
        const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
        if (!ts || ts < thirtyDaysAgo) return false;
      }

      if (dateFilter === 'custom') {
        const fromTs = customFromDate ? new Date(`${customFromDate}T00:00:00`).getTime() : null;
        const toTs = customToDate ? new Date(`${customToDate}T23:59:59`).getTime() : null;
        if (fromTs && (!ts || ts < fromTs)) return false;
        if (toTs && (!ts || ts > toTs)) return false;
      }

      return true;
    });
  }, [history, searchQuery, languageFilter, dateFilter, pinOnly, customFromDate, customToDate]);

  const sortedHistory = useMemo(() => {
    const data = [...filteredHistory];

    data.sort((a, b) => {
      const pinnedDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinnedDiff !== 0) return pinnedDiff;

      if (sortBy === 'oldest') {
        return Number(a.timestamp || 0) - Number(b.timestamp || 0);
      }

      if (sortBy === 'score_desc') {
        return Number(b.score || 0) - Number(a.score || 0);
      }

      if (sortBy === 'issues_desc') {
        return Number(b.issueCount || 0) - Number(a.issueCount || 0);
      }

      return Number(b.timestamp || 0) - Number(a.timestamp || 0);
    });

    return data;
  }, [filteredHistory, sortBy]);

  const totalPages = Math.max(1, Math.ceil(sortedHistory.length / PAGE_SIZE));

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, languageFilter, dateFilter, sortBy, pinOnly, customFromDate, customToDate]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const pagedHistory = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return sortedHistory.slice(start, start + PAGE_SIZE);
  }, [sortedHistory, currentPage]);

  const allVisibleSelected = useMemo(() => {
    if (pagedHistory.length === 0) return false;
    return pagedHistory.every((item) => selectedKeys.includes(item._key));
  }, [pagedHistory, selectedKeys]);

  const handleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedKeys((prev) => prev.filter((key) => !pagedHistory.some((item) => item._key === key)));
      return;
    }

    setSelectedKeys((prev) => {
      const set = new Set(prev);
      pagedHistory.forEach((item) => set.add(item._key));
      return Array.from(set);
    });
  };

  return (
    <div className="container-custom py-8 pb-20">
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8"
      >
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-4xl font-bold text-white mb-2">Analysis History</h1>
            <p className="text-slate-400">View your previous code analyses</p>
          </div>
          {mlPatterns && (
            <button
              onClick={() => setShowAnalytics((v) => !v)}
              className="btn-small flex items-center gap-2 text-violet-300 border-violet-700/50 hover:bg-violet-900/20"
            >
              <Sparkles size={14} />
              {showAnalytics ? 'Hide Analytics' : 'View Analytics'}
              {showAnalytics ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
          )}
        </div>
      </motion.div>

      {/* ── ML Analytics Panel ───────────────────────────────────────────── */}
      <AnimatePresence>
        {showAnalytics && mlPatterns && (
          <motion.div
            key="analytics-panel"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden mb-6"
          >
            <div className="card p-5 space-y-5 border-violet-700/30">
              {/* Header */}
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-violet-400" />
                <h2 className="text-sm font-semibold text-white uppercase tracking-wide">Code Review Analytics</h2>
                <span className="text-xs bg-violet-900/60 text-violet-300 px-2 py-0.5 rounded-full ml-auto">
                  {mlPatterns.sessions} session{mlPatterns.sessions !== 1 ? 's' : ''} · {mlPatterns.model}
                </span>
              </div>

              {/* KPI strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  {
                    label: 'Avg Score',
                    value: `${mlPatterns.avg_score}%`,
                    color: mlPatterns.avg_score >= 70 ? 'text-emerald-400' : mlPatterns.avg_score >= 50 ? 'text-yellow-400' : 'text-red-400',
                  },
                  {
                    label: 'Score Trend',
                    value: mlPatterns.score_trend === 'improving' ? '↑ Improving' : mlPatterns.score_trend === 'declining' ? '↓ Declining' : '→ Stable',
                    color: mlPatterns.score_trend === 'improving' ? 'text-emerald-400' : mlPatterns.score_trend === 'declining' ? 'text-red-400' : 'text-yellow-400',
                  },
                  {
                    label: 'Avg Issues / Session',
                    value: mlPatterns.avg_issues_per_session,
                    color: mlPatterns.avg_issues_per_session <= 3 ? 'text-emerald-400' : mlPatterns.avg_issues_per_session <= 6 ? 'text-yellow-400' : 'text-red-400',
                  },
                  {
                    label: 'Risk Level',
                    value: mlPatterns.risk_label.charAt(0).toUpperCase() + mlPatterns.risk_label.slice(1),
                    color: mlPatterns.risk_label === 'high' ? 'text-red-400' : mlPatterns.risk_label === 'medium' ? 'text-yellow-400' : 'text-emerald-400',
                  },
                ].map(({ label, value, color }) => (
                  <div key={label} className="bg-slate-700/50 rounded-lg p-3 text-center">
                    <p className={`text-xl font-bold ${color}`}>{value}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{label}</p>
                  </div>
                ))}
              </div>

              {/* Score trend sparkline */}
              {history.length >= 2 && (() => {
                const chartData = [...history]
                  .sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0))
                  .slice(-20)
                  .map((h, i) => ({ i: i + 1, score: Number(h.score || 0) }));
                return (
                  <div>
                    <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Score Over Time (last {chartData.length} sessions)</p>
                    <ResponsiveContainer width="100%" height={120}>
                      <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                        <XAxis dataKey="i" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                        <Tooltip
                          contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }}
                          formatter={(v) => [`${v}`, 'Score']}
                        />
                        <Line type="monotone" dataKey="score" stroke="#8b5cf6" strokeWidth={2} dot={{ r: 3, fill: '#8b5cf6' }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                );
              })()}

              {/* Recurring issue types */}
              {(mlPatterns.recurring_patterns || []).length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-amber-400 uppercase tracking-wide mb-2">Recurring Issue Types</p>
                  <div className="space-y-2">
                    {mlPatterns.recurring_patterns.map((p, idx) => (
                      <div key={`rp-${idx}`} className="flex items-center gap-3">
                        <span className="text-sm text-slate-200 w-28 capitalize">{p.label}</span>
                        <div className="flex-1 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                          <div className="h-full bg-amber-500 rounded-full" style={{ width: `${Math.round(p.frequency * 100)}%` }} />
                        </div>
                        <span className="text-xs text-slate-400 w-28 text-right">
                          {p.sessions} session{p.sessions !== 1 ? 's' : ''} · {Math.round(p.frequency * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Focus areas */}
              {(mlPatterns.focus_areas || []).length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-violet-400 uppercase tracking-wide mb-2">Recommended Focus Areas</p>
                  <div className="flex flex-wrap gap-2">
                    {mlPatterns.focus_areas.map((area, idx) => (
                      <span key={`fa-${idx}`} className="text-xs bg-violet-900/50 text-violet-200 border border-violet-700/40 px-2.5 py-1 rounded-full">
                        {area}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-xs text-slate-600">
                ML confidence: {Math.round((mlPatterns.ml_confidence || 0) * 100)}% · {mlPatterns.issue_trend}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {history.length === 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="card p-12 text-center"
        >
          <p className="text-slate-400 text-lg">No analysis history yet</p>
          <p className="text-slate-500 text-sm mt-2">Your analyses will appear here</p>
        </motion.div>
      ) : (
        <>
          <div className="card p-4 mb-6 space-y-4">
            <div className="grid md:grid-cols-3 gap-3">
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by code, summary, or corrected code"
                className="input-field"
              />

              <select
                value={languageFilter}
                onChange={(e) => setLanguageFilter(e.target.value)}
                className="input-field"
              >
                <option value="all">All Languages</option>
                {languageOptions.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang.toUpperCase()}
                  </option>
                ))}
              </select>

              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="input-field"
              >
                <option value="all">All Time</option>
                <option value="today">Last 24 Hours</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
                <option value="custom">Custom Range</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="input-field"
              >
                <option value="newest">Sort: Newest First</option>
                <option value="oldest">Sort: Oldest First</option>
                <option value="score_desc">Sort: Highest Score</option>
                <option value="issues_desc">Sort: Most Issues</option>
              </select>

              <label className="btn-small inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinOnly}
                  onChange={(e) => setPinOnly(e.target.checked)}
                  className="w-4 h-4"
                />
                Pinned Only
              </label>
            </div>

            {dateFilter === 'custom' && (
              <div className="grid md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs uppercase tracking-wide text-slate-400 mb-1 block">From Date</label>
                  <input
                    type="date"
                    value={customFromDate}
                    onChange={(e) => setCustomFromDate(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="text-xs uppercase tracking-wide text-slate-400 mb-1 block">To Date</label>
                  <input
                    type="date"
                    value={customToDate}
                    onChange={(e) => setCustomToDate(e.target.value)}
                    className="input-field"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-400">
                Showing {sortedHistory.length} of {history.length} entries | Selected {selectedKeys.length}
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSelectAllVisible}
                  className="btn-small flex items-center gap-2"
                >
                  {allVisibleSelected ? <CheckSquare size={16} /> : <Square size={16} />}
                  {allVisibleSelected ? 'Unselect Visible' : 'Select Visible'}
                </button>
                <button
                  onClick={handleExportJson}
                  disabled={selectedKeys.length === 0}
                  className="btn-small flex items-center gap-2 disabled:opacity-50"
                >
                  <Download size={16} />
                  Export JSON
                </button>
                <button
                  onClick={handleExportPdf}
                  disabled={selectedKeys.length === 0}
                  className="btn-small flex items-center gap-2 disabled:opacity-50"
                >
                  <Download size={16} />
                  Export PDF
                </button>
                <button
                  onClick={handleExportCurrentPageJson}
                  disabled={pagedHistory.length === 0}
                  className="btn-small flex items-center gap-2 disabled:opacity-50"
                >
                  <Download size={16} />
                  Export Page JSON
                </button>
                <button
                  onClick={handleExportCurrentPagePdf}
                  disabled={pagedHistory.length === 0}
                  className="btn-small flex items-center gap-2 disabled:opacity-50"
                >
                  <Download size={16} />
                  Export Page PDF
                </button>
                <button
                  onClick={handleDeleteSelected}
                  disabled={selectedKeys.length === 0}
                  className="btn-small text-red-400 hover:bg-red-900/20 disabled:opacity-50"
                >
                  Delete Selected
                </button>
                <button
                  onClick={handleClearAll}
                  className="btn-secondary text-red-400 hover:bg-red-900/20"
                >
                  Clear All History
                </button>
              </div>
            </div>
          </div>

          {sortedHistory.length === 0 ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="card p-10 text-center"
            >
              <p className="text-slate-300 text-lg">No entries match your filters</p>
              <p className="text-slate-500 text-sm mt-2">Try a different keyword, language, or date range.</p>
            </motion.div>
          ) : (
            <>
              <div className="grid gap-4">
              {pagedHistory.map((item) => (
              <motion.div
                key={item._key}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(item._index, 10) * 0.05 }}
                className="card p-6 hover:border-blue-500 transition-colors"
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-semibold text-white">
                        {item.language?.toUpperCase() || 'Code'} Analysis
                      </h3>
                      {item.pinned ? <Pin size={14} className="text-amber-400" /> : null}
                    </div>
                    <p className="text-sm text-slate-400 mt-1">
                      {formatDate(item.timestamp)}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <button
                      onClick={() => toggleSelectEntry(item._key)}
                      className="btn-small flex items-center gap-2"
                    >
                      {selectedKeys.includes(item._key) ? <CheckSquare size={14} /> : <Square size={14} />}
                      {selectedKeys.includes(item._key) ? 'Selected' : 'Select'}
                    </button>
                    <div className="text-right">
                        <div className={`text-2xl font-bold ${Number(item.score || 0) >= 75 ? 'text-emerald-400' : Number(item.score || 0) >= 50 ? 'text-yellow-400' : 'text-red-400'}`}>
                        {item.score || 0}
                      </div>
                      <p className="text-xs text-slate-400">Score</p>
                    </div>

                    <div className="text-right">
                      <div className="text-2xl font-bold text-red-400">
                        {item.issueCount || 0}
                      </div>
                      <p className="text-xs text-slate-400">Issues</p>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg bg-slate-900/60 border border-slate-700 p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-400 mb-2">Input Code Preview</p>
                  <pre className="text-xs text-slate-200 overflow-x-auto whitespace-pre-wrap">
                    {String(item.inputCode || 'No code captured in this history entry.').slice(0, 280)}
                    {String(item.inputCode || '').length > 280 ? '\n...' : ''}
                  </pre>
                </div>

                {/* Issue type tags */}
                {Array.isArray(item.issueTypes) && item.issueTypes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {item.issueTypes.map((t, i) => (
                      <span key={i} className="text-xs bg-slate-700/60 text-slate-300 border border-slate-600/40 px-2 py-0.5 rounded-full capitalize">
                        {t}
                      </span>
                    ))}
                  </div>
                )}

                {expandedId === item._key && (
                  <div className="mt-3 rounded-lg bg-slate-950 border border-slate-700 p-3">
                    <p className="text-xs uppercase tracking-wide text-slate-400 mb-2">Full Input Code</p>
                    <pre className="text-xs text-slate-200 overflow-x-auto whitespace-pre-wrap">
                      {item.inputCode || 'No code captured in this history entry.'}
                    </pre>
                  </div>
                )}

                <div className="flex gap-3 mt-4 pt-4 border-t border-slate-700">
                  <button
                    onClick={() => setExpandedId(expandedId === item._key ? null : item._key)}
                    className="btn-small flex items-center gap-2"
                  >
                    <Eye size={16} />
                    {expandedId === item._key ? 'Hide Code' : 'View Code'}
                  </button>
                  <button
                    onClick={() => handleReuseCode(item)}
                    className="btn-small flex items-center gap-2"
                  >
                    <Code2 size={16} />
                    Open In Analyzer
                  </button>
                  <button
                    onClick={() => handleTogglePin(item._index)}
                    className="btn-small flex items-center gap-2"
                  >
                    {item.pinned ? <PinOff size={16} /> : <Pin size={16} />}
                    {item.pinned ? 'Unpin' : 'Pin'}
                  </button>
                  <button
                    onClick={() => handleDelete(item._index)}
                    className="btn-small text-red-400 hover:bg-red-900/20 flex items-center gap-2"
                  >
                    <Trash2 size={16} />
                    Delete
                  </button>
                </div>
              </motion.div>
              ))}
              </div>

              <div className="mt-5 flex items-center justify-between">
                <p className="text-sm text-slate-400">
                  Page {currentPage} of {totalPages}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage <= 1}
                    className="btn-small disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage >= totalPages}
                    className="btn-small disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
