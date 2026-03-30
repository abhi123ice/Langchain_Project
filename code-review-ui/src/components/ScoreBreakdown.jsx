import { useMemo } from 'react';
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ResponsiveContainer, Tooltip,
} from 'recharts';
import { ShieldCheck, Wrench, Eye, Zap, CheckCircle2, TrendingUp } from 'lucide-react';
import { motion } from 'framer-motion';

// ─── Dimension derivation ──────────────────────────────────────────────────────
function deriveScores(report) {
  const issues = Array.isArray(report?.issues) ? report.issues : [];
  const total = issues.length;

  const bySev = (sev) => issues.filter((i) => String(i?.severity || '').toLowerCase() === sev).length;
  const byType = (pattern) =>
    issues.filter((i) => new RegExp(pattern, 'i').test(String(i?.type || ''))).length;

  const crit = bySev('critical');
  const high = bySev('high');
  const med  = bySev('medium');
  const low  = bySev('low');

  const secIssues   = byType('security|injection|xss|csrf|auth|priv');
  const perfIssues  = byType('performance|complexity|loop|memory|cache');
  const styleIssues = byType('style|naming|format|readab|docstring|comment');
  const maintIssues = byType('design|struct|coupling|duplicate|refactor|complex');

  // Weighted penalty per issue
  const penaltyBase = crit * 18 + high * 10 + med * 5 + low * 2;

  const correctness   = Math.max(0, Math.round(100 - crit * 22 - high * 12 - med * 4 - low * 1));
  const security      = Math.max(0, Math.round(100 - secIssues * 25 - crit * 10));
  const performance   = Math.max(0, Math.round(100 - perfIssues * 20 - (penaltyBase * 0.15)));
  const readability   = Math.max(0, Math.round(100 - styleIssues * 18 - low * 3 - med * 2));
  const maintainability = Math.max(0, Math.round(100 - maintIssues * 18 - high * 5 - med * 3));

  // Use overall score from report if available to anchor the scores
  const overall = typeof report?.score?.overall === 'number'
    ? Math.round(report.score.overall)
    : typeof report?.score === 'number'
      ? Math.round(report.score)
      : Math.round((correctness + security + performance + readability + maintainability) / 5);

  return { overall, correctness, security, performance, readability, maintainability };
}

// ─── Color helpers ─────────────────────────────────────────────────────────────
const scoreColor = (v) => {
  if (v >= 80) return { text: 'text-emerald-400', bar: 'bg-emerald-500', stroke: '#10b981' };
  if (v >= 60) return { text: 'text-yellow-400', bar: 'bg-yellow-500', stroke: '#eab308' };
  if (v >= 40) return { text: 'text-orange-400', bar: 'bg-orange-500', stroke: '#f97316' };
  return { text: 'text-red-400', bar: 'bg-red-500', stroke: '#ef4444' };
};

const DIMENSIONS = [
  { key: 'correctness',     label: 'Correctness',     icon: CheckCircle2, color: '#6366f1' },
  { key: 'security',        label: 'Security',        icon: ShieldCheck,  color: '#10b981' },
  { key: 'performance',     label: 'Performance',     icon: Zap,          color: '#f59e0b' },
  { key: 'readability',     label: 'Readability',     icon: Eye,          color: '#3b82f6' },
  { key: 'maintainability', label: 'Maintainability', icon: Wrench,       color: '#a855f7' },
];

// ─── Custom radar tooltip ──────────────────────────────────────────────────────
function RadarTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const { subject, value } = payload[0].payload;
  return (
    <div className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-sm shadow-lg">
      <p className="text-slate-300 font-medium">{subject}</p>
      <p className={`font-bold ${scoreColor(value).text}`}>{value}/100</p>
    </div>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function ScoreBreakdown({ report }) {
  const scores = useMemo(() => deriveScores(report), [report]);

  const radarData = DIMENSIONS.map((d) => ({
    subject: d.label,
    value:   scores[d.key],
    fullMark: 100,
  }));

  const overallColor = scoreColor(scores.overall);

  if (!report) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="card p-6"
    >
      <div className="flex items-center gap-2 mb-5">
        <TrendingUp size={18} className="text-indigo-400" />
        <h3 className="subsection-title mb-0">Score Breakdown</h3>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {/* Radar Chart */}
        <div>
          <ResponsiveContainer width="100%" height={240}>
            <RadarChart data={radarData} margin={{ top: 10, right: 20, bottom: 10, left: 20 }}>
              <PolarGrid stroke="#334155" />
              <PolarAngleAxis
                dataKey="subject"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
              />
              <PolarRadiusAxis
                angle={90}
                domain={[0, 100]}
                tick={{ fill: '#64748b', fontSize: 9 }}
                tickCount={5}
              />
              <Radar
                name="Score"
                dataKey="value"
                stroke="#6366f1"
                fill="#6366f1"
                fillOpacity={0.25}
                strokeWidth={2}
                dot={{ fill: '#6366f1', r: 3 }}
              />
              <Tooltip content={<RadarTooltip />} />
            </RadarChart>
          </ResponsiveContainer>
        </div>

        {/* Dimensional bars + overall */}
        <div className="flex flex-col justify-center gap-3">
          {/* Overall score bubble */}
          <div className="flex items-center gap-3 mb-2">
            <div className={`text-4xl font-bold ${overallColor.text}`}>{scores.overall}</div>
            <div>
              <p className="text-white text-sm font-semibold">Overall Score</p>
              <p className="text-slate-400 text-xs">out of 100</p>
            </div>
          </div>

          {DIMENSIONS.map((dim) => {
            const val = scores[dim.key];
            const { text, bar } = scoreColor(val);
            const IconComp = dim.icon;
            return (
              <div key={dim.key}>
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-1.5">
                    <IconComp size={13} style={{ color: dim.color }} />
                    <span className="text-xs text-slate-300">{dim.label}</span>
                  </div>
                  <span className={`text-xs font-bold ${text}`}>{val}</span>
                </div>
                <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${val}%` }}
                    transition={{ duration: 0.6, ease: 'easeOut' }}
                    className={`h-full rounded-full ${bar}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </motion.div>
  );
}
