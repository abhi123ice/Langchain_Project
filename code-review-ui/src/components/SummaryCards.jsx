import { AlertCircle, CheckCircle, Zap, TrendingUp } from 'lucide-react';
import { motion } from 'framer-motion';

export default function SummaryCards({ report }) {
  if (!report) {
    return null;
  }

  const issues = Array.isArray(report.issues) ? report.issues : [];
  const criticalCount = issues.filter((i) => String(i?.severity || '').toLowerCase() === 'critical').length;
  const scoreValue = typeof report?.score?.overall === 'number'
    ? report.score.overall
    : typeof report?.score === 'number'
      ? report.score
      : 0;
  const timeComplexity = report?.metrics?.time_complexity?.value || 'N/A';

  const cards = [
    {
      icon: AlertCircle,
      color: 'text-red-400',
      bgColor: 'bg-red-900/20',
      label: 'Total Issues',
      value: issues.length,
    },
    {
      icon: AlertCircle,
      color: 'text-orange-400',
      bgColor: 'bg-orange-900/20',
      label: 'Critical Issues',
      value: criticalCount,
    },
    {
      icon: TrendingUp,
      color: 'text-green-400',
      bgColor: 'bg-green-900/20',
      label: 'Code Score',
      value: Math.round(scoreValue),
      unit: '/100',
    },
    {
      icon: Zap,
      color: 'text-blue-400',
      bgColor: 'bg-blue-900/20',
      label: 'Time Complexity',
      value: timeComplexity,
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
      {cards.map((card, idx) => (
        <motion.div
          key={idx}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: idx * 0.1 }}
          className="card p-6"
        >
          <div className="flex items-center justify-between mb-4">
            <div className={`p-3 rounded-lg ${card.bgColor}`}>
              <card.icon className={`${card.color}`} size={24} />
            </div>
          </div>
          <p className="text-slate-400 text-sm mb-2">{card.label}</p>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold text-white">{card.value}</span>
            {card.unit && <span className="text-slate-400 text-sm">{card.unit}</span>}
          </div>
        </motion.div>
      ))}
    </div>
  );
}
