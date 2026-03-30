import { useMemo } from 'react';
import { Brain, Bot, Sparkles, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';

export default function AiSummarySection({ report }) {
  const aiReview = report?.ai_review || {};
  const analysisSections = aiReview?.analysis_sections || {};
  const executionFlow = Array.isArray(report?.execution_flow) ? report.execution_flow : [];
  const learningInsights = Array.isArray(report?.key_learning_insights) ? report.key_learning_insights : [];
  const runtimeAnalysis = report?.runtime_analysis || {};
  const staticAnalysis = report?.static_analysis?.summary || {};
  const diffPreview = Array.isArray(report?.diff_view)
    ? report.diff_view
    : Array.isArray(aiReview?.comparison?.diff_preview)
      ? aiReview.comparison.diff_preview
      : [];

  const recommendations = useMemo(() => {
    const items = [
      ...(Array.isArray(aiReview?.recommendations) ? aiReview.recommendations : []),
      ...(Array.isArray(report?.suggestions) ? report.suggestions : []),
      ...(Array.isArray(report?.highlights) ? report.highlights : []),
    ];

    return Array.from(
      new Set(items.filter((item) => typeof item === 'string' && item.trim()))
    ).slice(0, 8);
  }, [aiReview?.recommendations, report]);

  const confidence = Math.round((aiReview?.confidence_breakdown?.overall_average || 0) * 100);
  const aiIssueCount = aiReview?.ai_issue_count ?? 0;
  const merge = aiReview?.merge || {};
  const structured = aiReview?.summary_structured || {};
  const summary = aiReview?.summary || report?.overview?.summary || 'No AI analysis summary is available for this run.';
  const status = aiReview?.status || 'disabled';
  const isReady = status === 'ok';

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="card p-6"
    >
      <div className="flex items-center gap-2 mb-5">
        <Brain size={20} className="text-violet-400" />
        <h3 className="subsection-title mb-0">AI Summary</h3>
      </div>

      <div className="grid md:grid-cols-4 gap-3 mb-5">
        <MetricCard
          icon={Bot}
          label="AI Status"
          value={String(status).replace(/_/g, ' ')}
          tone={isReady ? 'text-emerald-300' : 'text-amber-300'}
        />
        <MetricCard
          icon={Sparkles}
          label="Provider"
          value={aiReview?.provider || 'N/A'}
          tone="text-blue-300"
        />
        <MetricCard
          icon={ShieldCheck}
          label="AI Issues"
          value={String(aiIssueCount)}
          tone="text-rose-300"
        />
        <MetricCard
          icon={Brain}
          label="Confidence"
          value={`${confidence}%`}
          tone="text-cyan-300"
        />
      </div>

      <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-4 mb-5">
        <p className="text-xs uppercase tracking-wide text-slate-400 mb-2">AI Analysis Narrative</p>
        <div className="text-sm text-slate-200 leading-7 whitespace-pre-wrap">{summary}</div>
      </div>

      {Object.keys(structured).length > 0 && (
        <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-4 mb-5">
          <p className="text-xs uppercase tracking-wide text-slate-400 mb-3">Structured Final Summary</p>
          <div className="space-y-2 text-sm text-slate-300">
            <p><span className="text-slate-400">Overall Rating:</span> {structured.overall_rating || 'N/A'}</p>
            <p><span className="text-slate-400">Complexity Summary:</span> {structured.complexity_summary || 'N/A'}</p>
            <p><span className="text-slate-400">Final Verdict:</span> {structured.final_verdict || 'N/A'}</p>
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-4 mb-5">
        <SectionCard
          title="Root Cause Analysis"
          content={analysisSections.root_cause_analysis}
        />
        <SectionCard
          title="Optimization Analysis"
          content={analysisSections.optimization_analysis}
        />
        <SectionCard
          title="Security Analysis"
          content={analysisSections.security_analysis}
        />
        <SectionCard
          title="Refactoring Rationale"
          content={analysisSections.refactoring_rationale}
        />
      </div>

      <div className="grid md:grid-cols-2 gap-4 mb-5">
        <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-4">
          <p className="text-xs uppercase tracking-wide text-slate-400 mb-3">Execution Flow</p>
          {executionFlow.length > 0 ? (
            <ol className="space-y-2 text-sm text-slate-300">
              {executionFlow.slice(0, 8).map((step, index) => (
                <li key={`${step}-${index}`}>{index + 1}. {step}</li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate-400">No execution flow details were returned.</p>
          )}
        </div>

        <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-4">
          <p className="text-xs uppercase tracking-wide text-slate-400 mb-3">Learning Insights</p>
          {learningInsights.length > 0 ? (
            <ul className="space-y-2 text-sm text-slate-300">
              {learningInsights.slice(0, 8).map((item, index) => (
                <li key={`${item}-${index}`}>{index + 1}. {item}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-400">No learning insights were returned.</p>
          )}
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4 mb-5">
        <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-4">
          <p className="text-xs uppercase tracking-wide text-slate-400 mb-3">Static Analysis Summary</p>
          <div className="space-y-2 text-sm text-slate-300">
            <p>Syntax findings: {staticAnalysis.syntax_count ?? 0}</p>
            <p>Lint findings: {staticAnalysis.lint_count ?? 0}</p>
            <p>Type findings: {staticAnalysis.type_count ?? 0}</p>
            <p>Total static findings: {staticAnalysis.total_findings ?? 0}</p>
          </div>
        </div>

        <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-4">
          <p className="text-xs uppercase tracking-wide text-slate-400 mb-3">Runtime Coverage</p>
          <div className="space-y-2 text-sm text-slate-300">
            <p>Covered exception types: {runtimeAnalysis.covered_exception_types ?? 0}</p>
            <p>Coverage ratio: {runtimeAnalysis.coverage_ratio ?? 0}</p>
            <p>
              Detected runtime risks: {Array.isArray(runtimeAnalysis.detected_runtime_risks) && runtimeAnalysis.detected_runtime_risks.length > 0
                ? runtimeAnalysis.detected_runtime_risks.join(', ')
                : 'None'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-4">
          <p className="text-xs uppercase tracking-wide text-slate-400 mb-3">AI Merge Diagnostics</p>
          <div className="space-y-2 text-sm text-slate-300">
            <p>Pre-dedupe issues: {merge.pre_dedupe_issue_count ?? 0}</p>
            <p>Duplicates removed: {merge.dedupe_removed ?? 0}</p>
            <p>Final issue count: {merge.final_issue_count ?? (report?.issues?.length || 0)}</p>
          </div>
        </div>

        <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-4">
          <p className="text-xs uppercase tracking-wide text-slate-400 mb-3">AI Recommendations</p>
          {recommendations.length > 0 ? (
            <ul className="space-y-2 text-sm text-slate-300">
              {recommendations.map((item, index) => (
                <li key={`${item}-${index}`} className="leading-6">
                  {index + 1}. {item}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-400">No AI recommendations were returned for this run.</p>
          )}
        </div>
      </div>

      <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-4 mt-4">
        <p className="text-xs uppercase tracking-wide text-slate-400 mb-3">Original vs Corrected Diff Preview</p>
        {diffPreview.length > 0 ? (
          <pre className="m-0 text-xs text-slate-300 max-h-56 overflow-auto whitespace-pre-wrap">
            {diffPreview.slice(0, 80).join('\n')}
          </pre>
        ) : (
          <p className="text-sm text-slate-400">No diff preview available for this run.</p>
        )}
      </div>
    </motion.section>
  );
}

function MetricCard({ icon: Icon, label, value, tone }) {
  return (
    <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-4">
      <div className="flex items-center gap-2 mb-2">
        <Icon size={16} className="text-slate-400" />
        <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
      </div>
      <p className={`text-sm font-semibold capitalize ${tone}`}>{value}</p>
    </div>
  );
}

function SectionCard({ title, content }) {
  return (
    <div className="bg-slate-900/70 border border-slate-700 rounded-xl p-4">
      <p className="text-xs uppercase tracking-wide text-slate-400 mb-3">{title}</p>
      <p className="text-sm text-slate-300 leading-7 whitespace-pre-wrap">
        {content || 'No analysis available.'}
      </p>
    </div>
  );
}
