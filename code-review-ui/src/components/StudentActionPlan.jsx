import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { BrainCircuit, Target, Sparkles, ArrowRight } from 'lucide-react';

function toneClasses(score) {
  if (score >= 75) return 'bg-emerald-500';
  if (score >= 55) return 'bg-amber-500';
  return 'bg-rose-500';
}

export default function StudentActionPlan({ language, plan }) {
  if (!plan) return null;

  const practiceUrl = `/practice?language=${encodeURIComponent(language || 'python')}&topic=${encodeURIComponent(plan.practiceTopic || 'basics')}&focus=${encodeURIComponent(plan.focusLabel || 'basics')}`;

  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card p-6 space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <BrainCircuit size={18} className="text-cyan-400" />
          <h3 className="subsection-title mb-0">Adaptive Study Plan</h3>
        </div>
        <span className="text-xs rounded-full border border-cyan-700/40 bg-cyan-950/30 px-3 py-1 text-cyan-200">
          Focus: {plan.focusLabel}
        </span>
      </div>

      <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-4">
        <p className="text-sm font-semibold text-white mb-1">What this means for you</p>
        <p className="text-sm text-slate-300 mb-2">{plan.urgency}</p>
        <p className="text-xs text-slate-400">Most repeated pattern: {plan.topPattern}</p>
      </div>

      <div className="grid lg:grid-cols-[1.15fr_0.85fr] gap-5">
        <div className="space-y-4">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Target size={16} className="text-amber-400" />
              <p className="text-xs font-semibold text-amber-300 uppercase tracking-wide">Next Actions</p>
            </div>
            <div className="space-y-2">
              {(plan.actionItems || []).map((item, idx) => (
                <div key={`action-${idx}`} className="rounded-lg border border-slate-700 bg-slate-900/50 px-3 py-2 text-sm text-slate-300">
                  {idx + 1}. {item}
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2 mb-3">
              <Sparkles size={16} className="text-violet-400" />
              <p className="text-xs font-semibold text-violet-300 uppercase tracking-wide">Reflection Prompts</p>
            </div>
            <div className="space-y-2">
              {(plan.reflectionPrompts || []).map((prompt, idx) => (
                <div key={`prompt-${idx}`} className="rounded-lg border border-violet-800/30 bg-violet-950/20 px-3 py-2 text-sm text-slate-300">
                  {prompt}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold text-cyan-300 uppercase tracking-wide mb-3">Skill Map</p>
            <div className="space-y-3">
              {(plan.skillMap || []).map((skill) => (
                <div key={skill.key}>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="text-slate-200">{skill.label}</span>
                    <span className="text-slate-400">{skill.score}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div className={`h-full rounded-full ${toneClasses(skill.score)}`} style={{ width: `${skill.score}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Link to={practiceUrl} className="w-full btn-primary flex items-center justify-center gap-2">
            Practice {plan.focusLabel}
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </motion.section>
  );
}