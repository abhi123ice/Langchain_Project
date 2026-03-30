import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { GraduationCap, ArrowRight } from 'lucide-react';
import MentorshipMode from './MentorshipMode';

const LAST_ANALYSIS_KEY = 'code_review_latest_analysis_v1';

function loadLatestAnalysis() {
  try {
    const raw = localStorage.getItem(LAST_ANALYSIS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export default function MentorshipPage() {
  const latest = useMemo(loadLatestAnalysis, []);
  const report = latest?.report || null;
  const issues = Array.isArray(report?.issues) ? report.issues : [];
  const language = latest?.language || 'python';

  return (
    <div className="container-custom py-8 pb-20">
      <motion.div
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8"
      >
        <div className="flex items-center gap-2 mb-2">
          <GraduationCap size={20} className="text-indigo-400" />
          <h1 className="text-4xl font-bold text-white">Mentorship</h1>
        </div>
        <p className="text-slate-400">Beginner-friendly coaching and progressive learning path from your latest analysis.</p>
      </motion.div>

      {issues.length === 0 ? (
        <div className="card p-12 text-center">
          <p className="text-slate-300 mb-3">No analysis data found yet.</p>
          <p className="text-slate-500 mb-6">Run an analysis first, then return here to get guided mentorship content.</p>
          <Link to="/analyze" className="btn-primary inline-flex items-center gap-2">
            Go To Analyze <ArrowRight size={15} />
          </Link>
        </div>
      ) : (
        <MentorshipMode
          issues={issues}
          report={report}
          language={language}
        />
      )}
    </div>
  );
}
