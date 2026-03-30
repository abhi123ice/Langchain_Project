import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  AreaChart, Area,
} from 'recharts';
import {
  BarChart2, TrendingUp, AlertCircle, Code2, Award,
  ArrowRight, Flame, Target, Clock, ShieldAlert, BrainCircuit,
} from 'lucide-react';
import { getQuizAnalytics, getQuizMlInsights } from '../api';
import { loadSettings } from './Settings';

const HISTORY_KEY = 'code_review_history_v1';
const QUIZ_HISTORY_KEY = 'practice_quiz_history_v1';

// ─── Palette ──────────────────────────────────────────────────────────────────
const LANG_COLORS = {
  python:     '#3b82f6',
  javascript: '#f59e0b',
  typescript: '#6366f1',
  java:       '#ef4444',
  cpp:        '#10b981',
  csharp:     '#a855f7',
  go:         '#06b6d4',
  rust:       '#f97316',
};

const SEV_COLORS = {
  critical: '#ef4444',
  high:     '#f97316',
  medium:   '#eab308',
  low:      '#3b82f6',
};

const SCORE_ZONE_COLOR = (v) => {
  if (v >= 80) return '#10b981';
  if (v >= 60) return '#eab308';
  if (v >= 40) return '#f97316';
  return '#ef4444';
};

function stdDev(values) {
  if (!Array.isArray(values) || values.length <= 1) return 0;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + ((v - mean) ** 2), 0) / values.length;
  return Math.sqrt(variance);
}

function linearRegressionForecast(values) {
  if (!Array.isArray(values) || values.length < 2) {
    return values?.length ? values[values.length - 1] : 0;
  }

  const n = values.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;

  values.forEach((y, idx) => {
    const x = idx + 1;
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumXX += x * x;
  });

  const slopeDen = (n * sumXX) - (sumX * sumX);
  const slope = slopeDen === 0 ? 0 : ((n * sumXY) - (sumX * sumY)) / slopeDen;
  const intercept = (sumY - (slope * sumX)) / n;
  const nextX = n + 1;
  const prediction = intercept + (slope * nextX);
  return Math.max(0, Math.min(100, Math.round(prediction)));
}

// ─── Data derivation ──────────────────────────────────────────────────────────
function useStats(history) {
  return useMemo(() => {
    if (!history.length) return null;

    const totalAnalyses = history.length;
    const avgScore = Math.round(history.reduce((s, h) => s + (h.score || 0), 0) / totalAnalyses);
    const totalIssues = history.reduce((s, h) => s + (h.issueCount || 0), 0);
    const aiRuns = history.filter((h) => h.aiStatus === 'ok').length;

    // Best & worst entries
    const sorted = [...history].sort((a, b) => (b.score || 0) - (a.score || 0));
    const bestEntry  = sorted[0];
    const worstEntry = sorted[sorted.length - 1];

    // Score trend over time (last 20 entries, oldest first)
    const trendData = [...history]
      .slice(0, 20)
      .reverse()
      .map((h, i) => ({
        index: i + 1,
        score: h.score || 0,
        issues: h.issueCount || 0,
        label: new Date(h.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      }));

    // Language distribution
    const langCount = {};
    for (const h of history) {
      langCount[h.language] = (langCount[h.language] || 0) + 1;
    }
    const langData = Object.entries(langCount)
      .map(([name, value]) => ({ name, value, color: LANG_COLORS[name] || '#64748b' }))
      .sort((a, b) => b.value - a.value);

    // Issue type distribution (top 8)
    // We pull from the issue list if available in history, otherwise use summary
    const typeCount = {};
    for (const h of history) {
      // issueTypes may be stored in history entries (future); for now estimate from issueCount
      if (h.issueTypes && Array.isArray(h.issueTypes)) {
        for (const t of h.issueTypes) {
          typeCount[t] = (typeCount[t] || 0) + 1;
        }
      }
    }
    const typeData = Object.entries(typeCount)
      .map(([name, count]) => ({ name: name.replace(/_/g, ' '), count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    // Score distribution buckets
    const buckets = { '0-39': 0, '40-59': 0, '60-79': 0, '80-100': 0 };
    for (const h of history) {
      const s = h.score || 0;
      if (s < 40) buckets['0-39']++;
      else if (s < 60) buckets['40-59']++;
      else if (s < 80) buckets['60-79']++;
      else buckets['80-100']++;
    }
    const scoreDistData = Object.entries(buckets).map(([range, count]) => ({ range, count }));

    // Activity heatmap — analyses per day (last 30 days)
    const today = Date.now();
    const dayMs = 86_400_000;
    const activityMap = {};
    for (const h of history) {
      const daysAgo = Math.floor((today - h.timestamp) / dayMs);
      if (daysAgo < 30) {
        activityMap[daysAgo] = (activityMap[daysAgo] || 0) + 1;
      }
    }
    const activityData = Array.from({ length: 30 }, (_, i) => ({
      day: 29 - i,
      count: activityMap[29 - i] || 0,
    }));

    // Streak — consecutive days with at least 1 analysis
    let streak = 0;
    for (let d = 0; d < 30; d++) {
      if (activityMap[d]) streak++;
      else break;
    }

    // Average score improvement — compare first half vs second half of history
    const half = Math.floor(totalAnalyses / 2);
    const recentAvg  = half ? Math.round(history.slice(0, half).reduce((s, h) => s + (h.score || 0), 0) / half) : avgScore;
    const olderAvg   = half ? Math.round(history.slice(half).reduce((s, h) => s + (h.score || 0), 0) / (totalAnalyses - half)) : avgScore;
    const improvement = recentAvg - olderAvg;

    return {
      totalAnalyses, avgScore, totalIssues, aiRuns,
      bestEntry, worstEntry,
      trendData, langData, typeData, scoreDistData, activityData,
      streak, improvement, recentAvg, olderAvg,
    };
  }, [history]);
}

function useQuizStats(quizHistory) {
  return useMemo(() => {
    if (!quizHistory.length) return null;

    const normalized = quizHistory
      .map((item, idx) => ({
        id: item?.id || `${item?.timestamp || 0}-${idx}`,
        timestamp: Number(item?.timestamp || 0),
        language: String(item?.language || 'python').toLowerCase(),
        topic: String(item?.topic || 'general').toLowerCase(),
        percent: Number(item?.percent || 0),
        correct: Number(item?.correct || 0),
        total: Number(item?.total || 0),
      }))
      .filter((item) => Number.isFinite(item.percent));

    if (!normalized.length) return null;

    normalized.sort((a, b) => a.timestamp - b.timestamp);

    const percents = normalized.map((item) => item.percent);
    const attempts = normalized.length;
    const avgPercent = Math.round(percents.reduce((sum, v) => sum + v, 0) / attempts);

    const recentWindow = percents.slice(-5);
    const prevWindow = percents.slice(-10, -5);
    const recentAvg = Math.round(recentWindow.reduce((sum, v) => sum + v, 0) / Math.max(recentWindow.length, 1));
    const prevAvg = prevWindow.length
      ? Math.round(prevWindow.reduce((sum, v) => sum + v, 0) / prevWindow.length)
      : recentAvg;
    const delta = recentAvg - prevAvg;
    const volatility = Number(stdDev(percents).toFixed(2));
    const forecast = linearRegressionForecast(percents.slice(-12));

    const trendData = normalized.slice(-20).map((item, i) => ({
      index: i + 1,
      score: item.percent,
      label: new Date(item.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      language: item.language,
      topic: item.topic,
    }));

    const byLanguageMap = {};
    const byTopicMap = {};
    const dayMap = {};
    const now = Date.now();
    const dayMs = 86_400_000;

    normalized.forEach((item) => {
      if (!byLanguageMap[item.language]) {
        byLanguageMap[item.language] = { total: 0, attempts: 0 };
      }
      byLanguageMap[item.language].total += item.percent;
      byLanguageMap[item.language].attempts += 1;

      const topicKey = `${item.language} / ${item.topic}`;
      if (!byTopicMap[topicKey]) {
        byTopicMap[topicKey] = { total: 0, attempts: 0 };
      }
      byTopicMap[topicKey].total += item.percent;
      byTopicMap[topicKey].attempts += 1;

      const daysAgo = Math.floor((now - item.timestamp) / dayMs);
      if (daysAgo >= 0 && daysAgo < 60) {
        dayMap[daysAgo] = (dayMap[daysAgo] || 0) + 1;
      }
    });

    const byLanguage = Object.entries(byLanguageMap)
      .map(([name, row]) => ({
        name,
        attempts: row.attempts,
        avg: Math.round(row.total / row.attempts),
        color: LANG_COLORS[name] || '#64748b',
      }))
      .sort((a, b) => b.avg - a.avg);

    const byTopic = Object.entries(byTopicMap)
      .map(([name, row]) => ({
        name,
        attempts: row.attempts,
        avg: Math.round(row.total / row.attempts),
      }))
      .sort((a, b) => b.avg - a.avg);

    const strongestTopics = byTopic.slice(0, Math.min(5, byTopic.length));
    const strongestNames = new Set(strongestTopics.map((item) => item.name));

    // Keep weak-topic list distinct from strongest to avoid confusing overlap.
    let weakestTopics = [...byTopic]
      .sort((a, b) => a.avg - b.avg)
      .filter((item) => !strongestNames.has(item.name))
      .slice(0, 5);

    // If dataset is very small, show fewer weak items rather than duplicating strong items.
    if (weakestTopics.length === 0 && byTopic.length > 1) {
      weakestTopics = [...byTopic].sort((a, b) => a.avg - b.avg).slice(0, Math.max(1, Math.floor(byTopic.length / 2)));
    }

    let streak = 0;
    for (let d = 0; d < 60; d++) {
      if (dayMap[d]) streak += 1;
      else break;
    }

    return {
      attempts,
      avgPercent,
      recentAvg,
      prevAvg,
      delta,
      volatility,
      forecast,
      trendData,
      byLanguage,
      strongestTopics,
      weakestTopics,
      streak,
    };
  }, [quizHistory]);
}

// ─── Stat card ─────────────────────────────────────────────────────────────────
function StatCard({ icon: Icon, label, value, sub, color = 'text-blue-400', bg = 'bg-blue-900/20', delay = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="card p-5"
    >
      <div className="flex items-center justify-between mb-3">
        <div className={`p-2.5 rounded-lg ${bg}`}>
          <Icon size={20} className={color} />
        </div>
      </div>
      <p className="text-slate-400 text-sm mb-1">{label}</p>
      <p className="text-2xl font-bold text-white">{value}</p>
      {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
    </motion.div>
  );
}

// ─── Section wrapper ───────────────────────────────────────────────────────────
function Section({ title, icon: Icon, children, delay = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="card p-6"
    >
      <div className="flex items-center gap-2 mb-5">
        <Icon size={17} className="text-indigo-400" />
        <h3 className="font-semibold text-white">{title}</h3>
      </div>
      {children}
    </motion.div>
  );
}

// ─── Custom tooltips ──────────────────────────────────────────────────────────
function ScoreTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm shadow-lg">
      <p className="text-slate-400 text-xs mb-1">{payload[0]?.payload?.label || label}</p>
      <p className="text-white font-semibold">Score: <span style={{ color: SCORE_ZONE_COLOR(payload[0]?.value) }}>{payload[0]?.value}</span></p>
      {payload[1] && <p className="text-slate-300">Issues: {payload[1]?.value}</p>}
    </div>
  );
}

function LangTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0];
  return (
    <div className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm shadow-lg">
      <p className="font-semibold" style={{ color: d.payload.color }}>{d.payload.name}</p>
      <p className="text-slate-300">{d.value} analyses</p>
    </div>
  );
}

// ─── Activity heatmap strip ────────────────────────────────────────────────────
function ActivityStrip({ data }) {
  const max = Math.max(...data.map((d) => d.count), 1);
  return (
    <div>
      <p className="text-xs text-slate-500 mb-2">Last 30 days</p>
      <div className="flex gap-1">
        {data.map((d) => {
          const intensity = d.count / max;
          const bg = d.count === 0
            ? 'bg-slate-800'
            : intensity < 0.34 ? 'bg-indigo-900'
            : intensity < 0.67 ? 'bg-indigo-600'
            : 'bg-indigo-400';
          return (
            <div
              key={d.day}
              title={`${d.count} analys${d.count === 1 ? 'is' : 'es'} · ${d.day === 0 ? 'today' : `${d.day}d ago`}`}
              className={`flex-1 h-5 rounded-sm ${bg} cursor-default`}
            />
          );
        })}
      </div>
      <div className="flex justify-between text-xs text-slate-600 mt-1">
        <span>30d ago</span>
        <span>Today</span>
      </div>
    </div>
  );
}

// ─── Empty state ──────────────────────────────────────────────────────────────
function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-28 text-center">
      <BarChart2 size={56} className="text-slate-700 mb-5" />
      <h2 className="text-2xl font-bold text-white mb-2">No data yet</h2>
      <p className="text-slate-400 mb-7 max-w-md">
        Run your first analysis to start seeing statistics, score trends, and language breakdowns here.
      </p>
      <Link
        to="/analyze"
        className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-blue-600 to-purple-600 text-white font-semibold rounded-lg hover:from-blue-700 hover:to-purple-700 transition-all"
      >
        Start Analyzing <ArrowRight size={18} />
      </Link>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const [history] = useState(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [quizHistory] = useState(() => {
    try {
      const raw = localStorage.getItem(QUIZ_HISTORY_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [quizAiAnalytics, setQuizAiAnalytics] = useState(null);
  const [quizAiError, setQuizAiError] = useState('');
  const [quizMlInsights, setQuizMlInsights] = useState(null);
  const [quizMlError, setQuizMlError] = useState('');

  const stats = useStats(history);
  const quizStats = useQuizStats(quizHistory);

  useEffect(() => {
    let active = true;

    async function loadQuizAiAnalytics() {
      if (!quizHistory.length || quizHistory.length < 1) return;
      try {
        const settings = loadSettings();
        const result = await getQuizAnalytics({
          attempts: quizHistory,
          enableAi: true,
          aiProvider: settings.defaultAiProvider || 'groq',
        });
        if (!active) return;
        if (result?.status === 'ok' && result.analytics) {
          setQuizAiAnalytics(result.analytics?.ai_insights || null);
          setQuizAiError('');
        }
      } catch (err) {
        if (!active) return;
        setQuizAiError(err?.message || 'Could not load AI analytics.');
      }
    }

    loadQuizAiAnalytics();
    return () => {
      active = false;
    };
  }, [quizHistory]);

  useEffect(() => {
    let active = true;

    async function loadQuizMlInsights() {
      if (!quizHistory.length || quizHistory.length < 1) return;
      try {
        const result = await getQuizMlInsights({ attempts: quizHistory });
        if (!active) return;
        if (result?.status === 'ok' && result.ml_insights) {
          setQuizMlInsights(result.ml_insights);
          setQuizMlError('');
        }
      } catch (err) {
        if (!active) return;
        setQuizMlError(err?.message || 'Could not load ML insights.');
      }
    }

    loadQuizMlInsights();
    return () => {
      active = false;
    };
  }, [quizHistory]);

  return (
    <div className="container-custom py-8 pb-20">
      {/* Page header */}
      <motion.div
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8"
      >
        <h1 className="text-4xl font-bold text-white mb-2">Dashboard</h1>
        <p className="text-slate-400">Statistics and insights from all your past analyses</p>
      </motion.div>

      {!stats ? (
        <EmptyState />
      ) : (
        <>
          {/* ── KPI cards ─────────────────────────────────────────── */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <StatCard
              icon={Code2}
              label="Total Analyses"
              value={stats.totalAnalyses}
              sub="all time"
              color="text-blue-400" bg="bg-blue-900/20"
              delay={0}
            />
            <StatCard
              icon={Target}
              label="Average Score"
              value={`${stats.avgScore}/100`}
              sub={stats.improvement > 0 ? `↑ ${stats.improvement} pts improvement` : stats.improvement < 0 ? `↓ ${Math.abs(stats.improvement)} pts decline` : 'steady'}
              color={stats.avgScore >= 70 ? 'text-emerald-400' : stats.avgScore >= 50 ? 'text-yellow-400' : 'text-red-400'}
              bg={stats.avgScore >= 70 ? 'bg-emerald-900/20' : stats.avgScore >= 50 ? 'bg-yellow-900/20' : 'bg-red-900/20'}
              delay={0.05}
            />
            <StatCard
              icon={AlertCircle}
              label="Issues Found"
              value={stats.totalIssues.toLocaleString()}
              sub="across all runs"
              color="text-orange-400" bg="bg-orange-900/20"
              delay={0.1}
            />
            <StatCard
              icon={Flame}
              label="Current Streak"
              value={`${stats.streak}d`}
              sub={stats.streak === 0 ? 'No activity today' : 'consecutive days'}
              color="text-rose-400" bg="bg-rose-900/20"
              delay={0.15}
            />
          </div>

          <div className="grid lg:grid-cols-3 gap-6 mb-6">
            {/* ── Score trend ──────────────────────────────────────── */}
            <div className="lg:col-span-2">
              <Section title="Score Trend (last 20 runs)" icon={TrendingUp} delay={0.2}>
                {stats.trendData.length < 2 ? (
                  <p className="text-slate-500 text-sm">Need at least 2 analyses to show a trend.</p>
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <AreaChart data={stats.trendData} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
                      <defs>
                        <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%"  stopColor="#6366f1" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} />
                      <YAxis domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 10 }} />
                      <Tooltip content={<ScoreTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="score"
                        stroke="#6366f1"
                        fill="url(#scoreGrad)"
                        strokeWidth={2}
                        dot={{ fill: '#6366f1', r: 3 }}
                        activeDot={{ r: 5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="issues"
                        stroke="#f97316"
                        strokeWidth={1.5}
                        dot={false}
                        strokeDasharray="4 3"
                      />
                      <Legend
                        formatter={(v) => <span className="text-xs text-slate-400">{v === 'score' ? 'Code Score' : 'Issue Count'}</span>}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </Section>
            </div>

            {/* ── Language distribution ────────────────────────────── */}
            <Section title="Languages" icon={Code2} delay={0.25}>
              <ResponsiveContainer width="100%" height={180}>
                <PieChart>
                  <Pie
                    data={stats.langData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    dataKey="value"
                    paddingAngle={2}
                  >
                    {stats.langData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<LangTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="mt-3 flex flex-wrap gap-2">
                {stats.langData.map((d) => (
                  <span key={d.name} className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: d.color }} />
                    {d.name} ({d.value})
                  </span>
                ))}
              </div>
            </Section>
          </div>

          <div className="grid lg:grid-cols-2 gap-6 mb-6">
            {/* ── Score distribution ────────────────────────────────── */}
            <Section title="Score Distribution" icon={BarChart2} delay={0.3}>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={stats.scoreDistData} margin={{ top: 5, right: 10, bottom: 5, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="range" tick={{ fill: '#64748b', fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fill: '#64748b', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8 }}
                    labelStyle={{ color: '#94a3b8' }}
                    itemStyle={{ color: '#e2e8f0' }}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} name="Analyses">
                    {stats.scoreDistData.map((entry) => {
                      const mid = parseInt(entry.range.split('-')[0]) + 20;
                      return <Cell key={entry.range} fill={SCORE_ZONE_COLOR(mid)} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Section>

            {/* ── Best / Worst + activity ──────────────────────────── */}
            <div className="space-y-4">
              {/* Best run */}
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.35 }}
                className="card p-4"
              >
                <div className="flex items-center gap-2 mb-2">
                  <Award size={16} className="text-yellow-400" />
                  <span className="text-sm font-semibold text-white">Best Run</span>
                  <span className="ml-auto text-emerald-400 font-bold text-sm">{stats.bestEntry?.score ?? 0}/100</span>
                </div>
                <p className="text-xs text-slate-400 mb-1">{stats.bestEntry?.language} · {stats.bestEntry?.issueCount} issues</p>
                <pre className="text-xs text-slate-500 bg-slate-900/60 rounded p-2 truncate overflow-hidden max-h-16">
                  {(stats.bestEntry?.inputCode || '').slice(0, 160)}
                </pre>
              </motion.div>

              {/* Worst run */}
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.4 }}
                className="card p-4"
              >
                <div className="flex items-center gap-2 mb-2">
                  <ShieldAlert size={16} className="text-red-400" />
                  <span className="text-sm font-semibold text-white">Needs Most Work</span>
                  <span className="ml-auto text-red-400 font-bold text-sm">{stats.worstEntry?.score ?? 0}/100</span>
                </div>
                <p className="text-xs text-slate-400 mb-1">{stats.worstEntry?.language} · {stats.worstEntry?.issueCount} issues</p>
                <pre className="text-xs text-slate-500 bg-slate-900/60 rounded p-2 truncate overflow-hidden max-h-16">
                  {(stats.worstEntry?.inputCode || '').slice(0, 160)}
                </pre>
              </motion.div>

              {/* Activity strip */}
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.45 }}
                className="card p-4"
              >
                <div className="flex items-center gap-2 mb-3">
                  <Clock size={16} className="text-indigo-400" />
                  <span className="text-sm font-semibold text-white">Activity</span>
                </div>
                <ActivityStrip data={stats.activityData} />
              </motion.div>
            </div>
          </div>

          {/* ── Issue type breakdown (if data exists) ──────────────── */}
          {stats.typeData.length > 0 && (
            <Section title="Most Common Issue Types" icon={AlertCircle} delay={0.5}>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={stats.typeData} layout="vertical" margin={{ top: 0, right: 10, bottom: 0, left: 80 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: '#64748b', fontSize: 10 }} />
                  <YAxis type="category" dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} width={80} />
                  <Tooltip
                    contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8 }}
                    labelStyle={{ color: '#94a3b8' }}
                    itemStyle={{ color: '#e2e8f0' }}
                  />
                  <Bar dataKey="count" fill="#6366f1" radius={[0, 4, 4, 0]} name="Count" />
                </BarChart>
              </ResponsiveContainer>
            </Section>
          )}

          {/* ── AI usage stats ─────────────────────────────────────── */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.55 }}
            className="card p-5 mt-6"
          >
            <div className="flex flex-wrap items-center gap-6">
              <div className="flex items-center gap-2">
                <Flame size={16} className="text-violet-400" />
                <span className="text-sm text-slate-300">AI-assisted runs:</span>
                <span className="font-bold text-white">{stats.aiRuns}</span>
                <span className="text-slate-500 text-xs">/ {stats.totalAnalyses} total ({Math.round((stats.aiRuns / stats.totalAnalyses) * 100)}%)</span>
              </div>
              <div className="flex items-center gap-2">
                <TrendingUp size={16} className="text-emerald-400" />
                <span className="text-sm text-slate-300">Recent avg score:</span>
                <span className="font-bold text-white">{stats.recentAvg}</span>
                {stats.improvement !== 0 && (
                  <span className={`text-xs font-semibold ${stats.improvement > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {stats.improvement > 0 ? `+${stats.improvement}` : stats.improvement} vs older runs
                  </span>
                )}
              </div>
              <Link to="/analyze" className="ml-auto inline-flex items-center gap-1.5 text-sm text-indigo-400 hover:text-indigo-300 transition-colors">
                Run new analysis <ArrowRight size={14} />
              </Link>
            </div>
          </motion.div>

          {/* ── Practice analytics ─────────────────────────────────── */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6 }}
            className="mt-8"
          >
            <div className="flex items-center gap-2 mb-4">
              <BrainCircuit size={18} className="text-cyan-400" />
              <h2 className="text-xl font-semibold text-white">Learning Analytics Intelligence</h2>
            </div>

            {!quizStats ? (
              <div className="card p-6">
                <p className="text-slate-400">No practice quiz data yet. Save quiz attempts to unlock learning analytics.</p>
                <Link to="/practice" className="inline-flex items-center gap-1.5 text-sm text-indigo-400 hover:text-indigo-300 transition-colors mt-2">
                  Go to practice <ArrowRight size={14} />
                </Link>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                  <StatCard
                    icon={BarChart2}
                    label="Quiz Attempts"
                    value={quizStats.attempts}
                    sub="saved practice runs"
                    color="text-cyan-400"
                    bg="bg-cyan-900/20"
                  />
                  <StatCard
                    icon={Target}
                    label="Learning Avg"
                    value={`${quizStats.avgPercent}%`}
                    sub={`recent ${quizStats.recentAvg}%`}
                    color={quizStats.avgPercent >= 70 ? 'text-emerald-400' : quizStats.avgPercent >= 50 ? 'text-yellow-400' : 'text-red-400'}
                    bg={quizStats.avgPercent >= 70 ? 'bg-emerald-900/20' : quizStats.avgPercent >= 50 ? 'bg-yellow-900/20' : 'bg-red-900/20'}
                  />
                  <StatCard
                    icon={TrendingUp}
                    label="Trend Delta"
                    value={`${quizStats.delta > 0 ? '+' : ''}${quizStats.delta}`}
                    sub={`prev ${quizStats.prevAvg}% -> recent ${quizStats.recentAvg}%`}
                    color={quizStats.delta > 0 ? 'text-emerald-400' : quizStats.delta < 0 ? 'text-red-400' : 'text-slate-300'}
                    bg={quizStats.delta > 0 ? 'bg-emerald-900/20' : quizStats.delta < 0 ? 'bg-red-900/20' : 'bg-slate-800/40'}
                  />
                  <StatCard
                    icon={Flame}
                    label="Practice Streak"
                    value={`${quizStats.streak}d`}
                    sub={`forecast next score: ${quizStats.forecast}%`}
                    color="text-violet-400"
                    bg="bg-violet-900/20"
                  />
                </div>

                <div className="grid lg:grid-cols-2 gap-6 mb-6">
                  <Section title="Quiz Score Trend (last 20)" icon={TrendingUp}>
                    <ResponsiveContainer width="100%" height={240}>
                      <LineChart data={quizStats.trendData} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} />
                        <YAxis domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 10 }} />
                        <Tooltip
                          contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8 }}
                          labelStyle={{ color: '#94a3b8' }}
                          itemStyle={{ color: '#e2e8f0' }}
                        />
                        <Line type="monotone" dataKey="score" stroke="#22d3ee" strokeWidth={2} dot={{ r: 3 }} />
                      </LineChart>
                    </ResponsiveContainer>
                    <p className="text-xs text-slate-500 mt-2">Volatility: {quizStats.volatility} (lower means more consistent performance).</p>
                  </Section>

                  <Section title="Language Mastery" icon={Code2}>
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={quizStats.byLanguage} margin={{ top: 5, right: 10, bottom: 0, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 10 }} />
                        <YAxis domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 10 }} />
                        <Tooltip
                          contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8 }}
                          labelStyle={{ color: '#94a3b8' }}
                          itemStyle={{ color: '#e2e8f0' }}
                        />
                        <Bar dataKey="avg" name="Average %" radius={[4, 4, 0, 0]}>
                          {quizStats.byLanguage.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </Section>
                </div>

                <div className="grid lg:grid-cols-2 gap-6 mb-6">
                  <Section title="Strongest Topics" icon={Award}>
                    <div className="space-y-2">
                      {quizStats.strongestTopics.map((item) => (
                        <div key={item.name} className="bg-slate-900 border border-slate-700 rounded p-3 flex items-center justify-between">
                          <span className="text-sm text-slate-200">{item.name}</span>
                          <span className="text-sm font-semibold text-emerald-300">{item.avg}%</span>
                        </div>
                      ))}
                    </div>
                  </Section>

                  <Section title="Focus Topics" icon={ShieldAlert}>
                    <div className="space-y-2">
                      {quizStats.weakestTopics.map((item) => (
                        <div key={item.name} className="bg-slate-900 border border-slate-700 rounded p-3 flex items-center justify-between">
                          <span className="text-sm text-slate-200">{item.name}</span>
                          <span className="text-sm font-semibold text-amber-300">{item.avg}%</span>
                        </div>
                      ))}
                    </div>
                  </Section>
                </div>

                <Section title="AI Strategy Summary" icon={BrainCircuit}>
                  {quizAiAnalytics?.status === 'ok' ? (
                    <>
                      <p className="text-sm text-slate-200 mb-3">{quizAiAnalytics.summary}</p>
                      {quizAiAnalytics.forecast_commentary ? <p className="text-xs text-cyan-300 mb-3">{quizAiAnalytics.forecast_commentary}</p> : null}
                      {Array.isArray(quizAiAnalytics.risks) && quizAiAnalytics.risks.length > 0 ? (
                        <div className="mb-3">
                          <p className="text-xs text-red-300 mb-1">Risks</p>
                          {quizAiAnalytics.risks.map((item, idx) => (
                            <p key={`risk-${idx}`} className="text-sm text-slate-300">{idx + 1}. {item}</p>
                          ))}
                        </div>
                      ) : null}
                      {Array.isArray(quizAiAnalytics.opportunities) && quizAiAnalytics.opportunities.length > 0 ? (
                        <div className="mb-3">
                          <p className="text-xs text-emerald-300 mb-1">Opportunities</p>
                          {quizAiAnalytics.opportunities.map((item, idx) => (
                            <p key={`opp-${idx}`} className="text-sm text-slate-300">{idx + 1}. {item}</p>
                          ))}
                        </div>
                      ) : null}
                      <div className="space-y-2">
                        {(quizAiAnalytics.next_actions || []).map((action, idx) => (
                          <p key={`action-${idx}`} className="text-sm text-slate-300">{idx + 1}. {action}</p>
                        ))}
                      </div>
                      {Array.isArray(quizAiAnalytics.study_plan) && quizAiAnalytics.study_plan.length > 0 ? (
                        <div className="mt-3">
                          <p className="text-xs text-violet-300 mb-1">AI Study Plan</p>
                          {quizAiAnalytics.study_plan.map((item, idx) => (
                            <p key={`plan-${idx}`} className="text-sm text-slate-300">{idx + 1}. {item}</p>
                          ))}
                        </div>
                      ) : null}
                      <p className="text-xs text-slate-500 mt-3">Provider: {quizAiAnalytics.provider || 'N/A'} • Model: {quizAiAnalytics.model || 'N/A'}</p>
                    </>
                  ) : (
                    <p className="text-sm text-slate-500">
                      {quizAiError || 'Need at least 1 quiz attempt for AI strategy recommendations.'}
                    </p>
                  )}
                </Section>

                <Section title="ML Learning Engine" icon={TrendingUp}>
                  {quizMlInsights ? (
                    <>
                      {/* Header row: model meta + confidence */}
                      <div className="flex flex-wrap gap-2 items-center mb-4">
                        <span className="text-xs bg-slate-700 text-slate-300 px-2 py-1 rounded-full">
                          {quizMlInsights.model}
                        </span>
                        <span className={`text-xs px-2 py-1 rounded-full font-semibold ${
                          quizMlInsights.trend_label === 'improving' ? 'bg-emerald-900 text-emerald-300' :
                          quizMlInsights.trend_label === 'declining' ? 'bg-red-900 text-red-300' :
                          'bg-yellow-900 text-yellow-300'
                        }`}>
                          {quizMlInsights.trend_label === 'improving' ? '↑ Improving' :
                           quizMlInsights.trend_label === 'declining' ? '↓ Declining' : '→ Stable'}
                        </span>
                        <span className="text-xs text-slate-400">{quizMlInsights.attempts} attempt{quizMlInsights.attempts !== 1 ? 's' : ''}</span>
                      </div>

                      {/* KPI strip */}
                      <div className="grid grid-cols-3 gap-2 mb-4">
                        {[
                          { label: 'Avg Score', value: `${quizMlInsights.avg_score}%` },
                          { label: 'Volatility', value: quizMlInsights.volatility === 0 ? 'Low' : quizMlInsights.volatility < 10 ? 'Moderate' : 'High' },
                          { label: 'ML Confidence', value: `${Math.round((quizMlInsights.ml_confidence || 0) * 100)}%` },
                        ].map(({ label, value }) => (
                          <div key={label} className="bg-slate-700/50 rounded-lg p-2 text-center">
                            <p className="text-lg font-bold text-white">{value}</p>
                            <p className="text-xs text-slate-400">{label}</p>
                          </div>
                        ))}
                      </div>

                      {/* ML Confidence bar */}
                      <div className="mb-4">
                        <div className="flex justify-between text-xs text-slate-400 mb-1">
                          <span>Model confidence</span>
                          <span>{Math.round((quizMlInsights.ml_confidence || 0) * 100)}%</span>
                        </div>
                        <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-blue-500 to-violet-500 rounded-full transition-all"
                            style={{ width: `${Math.round((quizMlInsights.ml_confidence || 0) * 100)}%` }}
                          />
                        </div>
                      </div>

                      {/* Top Mastery */}
                      {(quizMlInsights.top_mastery_topics || []).length > 0 && (
                        <div className="mb-4">
                          <p className="text-xs font-semibold text-emerald-400 uppercase tracking-wide mb-2">Top Mastery</p>
                          <div className="space-y-2">
                            {(quizMlInsights.top_mastery_topics || []).map((item, idx) => (
                              <div key={`ml-top-${idx}`} className="bg-slate-700/40 rounded-lg p-2">
                                <div className="flex justify-between items-center mb-1">
                                  <span className="text-sm text-white capitalize">{item.topic}</span>
                                  <span className="text-sm font-semibold text-emerald-400">{item.mastery}%</span>
                                </div>
                                <div className="h-1.5 bg-slate-600 rounded-full overflow-hidden">
                                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${item.mastery}%` }} />
                                </div>
                                <p className="text-xs text-slate-500 mt-1">{item.language} · {item.attempts} attempt{item.attempts !== 1 ? 's' : ''}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Weak Topics */}
                      {(quizMlInsights.weak_mastery_topics || []).length > 0 && (
                        <div className="mb-4">
                          <p className="text-xs font-semibold text-red-400 uppercase tracking-wide mb-2">Needs Work</p>
                          <div className="space-y-2">
                            {(quizMlInsights.weak_mastery_topics || []).map((item, idx) => (
                              <div key={`ml-weak-${idx}`} className="bg-slate-700/40 rounded-lg p-2">
                                <div className="flex justify-between items-center mb-1">
                                  <span className="text-sm text-white capitalize">{item.topic}</span>
                                  <span className="text-sm font-semibold text-red-400">{item.mastery}%</span>
                                </div>
                                <div className="h-1.5 bg-slate-600 rounded-full overflow-hidden">
                                  <div className="h-full bg-red-500 rounded-full" style={{ width: `${item.mastery}%` }} />
                                </div>
                                <p className="text-xs text-slate-500 mt-1">{item.language} · {item.attempts} attempt{item.attempts !== 1 ? 's' : ''}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Recommended Next Topics */}
                      {(quizMlInsights.next_best_topics || []).length > 0 && (
                        <div className="mb-4">
                          <p className="text-xs font-semibold text-amber-400 uppercase tracking-wide mb-2">Recommended Next</p>
                          <div className="space-y-2">
                            {(quizMlInsights.next_best_topics || []).map((item, idx) => (
                              <div key={`ml-next-${idx}`} className="bg-slate-700/40 rounded-lg p-2 flex items-center justify-between">
                                <div>
                                  <p className="text-sm text-white capitalize">{item.topic}</p>
                                  <p className="text-xs text-slate-400">{item.language} · +{item.expected_gain}% expected gain</p>
                                </div>
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                  item.recommendation_confidence >= 0.6 ? 'bg-emerald-900 text-emerald-300' :
                                  item.recommendation_confidence >= 0.3 ? 'bg-yellow-900 text-yellow-300' :
                                  'bg-slate-600 text-slate-400'
                                }`}>
                                  {Math.round((item.recommendation_confidence || 0) * 100)}% conf
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Anomalies */}
                      {Array.isArray(quizMlInsights.anomalies) && quizMlInsights.anomalies.length > 0 ? (
                        <div className="bg-red-950/30 border border-red-800/40 rounded-lg p-3">
                          <p className="text-xs font-semibold text-red-400 uppercase tracking-wide mb-2">⚠ Anomalies Detected</p>
                          {quizMlInsights.anomalies.map((item, idx) => (
                            <p key={`ml-anom-${idx}`} className="text-sm text-red-300">{item}</p>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500 italic">No anomalies detected in your learning pattern.</p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-slate-500">{quizMlError || 'Need at least 1 quiz attempt for ML insights.'}</p>
                  )}
                </Section>
              </>
            )}
          </motion.div>
        </>
      )}
    </div>
  );
}
