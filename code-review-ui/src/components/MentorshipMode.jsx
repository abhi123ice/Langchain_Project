import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { GraduationCap, Compass, Target, Lightbulb, BookOpen } from 'lucide-react';

function toTitle(text) {
  return String(text || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function buildLearningLevel(score) {
  const value = Number(score || 0);
  if (value >= 80) return { name: 'Advanced', color: 'text-emerald-400', tip: 'Focus on optimization, architecture, and edge-case handling.' };
  if (value >= 60) return { name: 'Intermediate', color: 'text-yellow-400', tip: 'You are solid. Improve consistency and defensive coding.' };
  return { name: 'Beginner', color: 'text-orange-400', tip: 'Focus on fundamentals: correctness, control flow, and testing.' };
}

function buildMicroLesson(issue, idx) {
  const type = String(issue?.type || 'general_issue').toLowerCase();
  const title = issue?.title || toTitle(type);
  const why = issue?.explanation || issue?.description || 'This issue can cause bugs or reduce code quality if not handled carefully.';
  const fix = issue?.suggested_fix || issue?.fix || issue?.improved_code || 'Refactor this block with a clear guard condition and add a small test.';

  let drill = 'Rewrite this block in your own words and explain the intent of each line.';
  if (/runtime|exception|zero|index|null|none/.test(type)) {
    drill = 'Create 2 failing test cases and 1 passing case. Then update the code so all 3 pass.';
  } else if (/performance|complex|loop|memory/.test(type)) {
    drill = 'Compare current approach vs optimized approach and estimate time complexity for both.';
  } else if (/security|inject|xss|auth|csrf/.test(type)) {
    drill = 'Write one insecure example and one secure version, then explain exactly what changed.';
  } else if (/style|naming|readab|maintain/.test(type)) {
    drill = 'Refactor this code for readability: better names, shorter blocks, and clear function boundaries.';
  }

  return {
    id: `${type}-${idx}`,
    title,
    why,
    fix,
    drill,
  };
}

export default function MentorshipMode({ issues, report, language }) {
  const safeIssues = Array.isArray(issues) ? issues : [];
  if (safeIssues.length === 0) return null;

  const overallScore = Number(report?.score?.overall ?? report?.score ?? 0);
  const level = buildLearningLevel(overallScore);

  const topTypes = useMemo(() => {
    const counts = {};
    for (const issue of safeIssues) {
      const key = String(issue?.type || 'general_issue').toLowerCase();
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts)
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  }, [safeIssues]);

  const lessons = useMemo(
    () => safeIssues.slice(0, 5).map((issue, idx) => buildMicroLesson(issue, idx)),
    [safeIssues],
  );

  const learningPath = useMemo(() => {
    const areas = topTypes.map((item) => toTitle(item.type));
    return [
      {
        step: 'Step 1: Understand the bug',
        goal: `For each issue, explain why it happens in ${language} and when it appears in real code.`,
      },
      {
        step: 'Step 2: Apply one safe fix at a time',
        goal: 'Fix high-severity issues first, then re-run analysis to verify the score improves.',
      },
      {
        step: 'Step 3: Add confidence with tests',
        goal: 'Write small test cases for fixed sections, especially edge cases and invalid inputs.',
      },
      {
        step: 'Step 4: Practice target topics',
        goal: areas.length ? `Prioritise: ${areas.join(', ')}.` : 'Prioritise repeated issue categories from your reports.',
      },
    ];
  }, [topTypes, language]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="card p-6"
    >
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <GraduationCap size={18} className="text-indigo-400" />
          <h3 className="subsection-title mb-0">Mentorship Mode</h3>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500 uppercase tracking-wide">Current Level</p>
          <p className={`text-sm font-semibold ${level.color}`}>{level.name}</p>
        </div>
      </div>

      <div className="bg-slate-900/60 border border-slate-700 rounded-xl p-4 mb-4">
        <p className="text-xs text-slate-500 uppercase tracking-wide mb-1">Coach Tip</p>
        <p className="text-sm text-slate-300">{level.tip}</p>
      </div>

      <div className="grid md:grid-cols-2 gap-4 mb-5">
        <div className="bg-slate-900/60 border border-slate-700 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <Target size={15} className="text-emerald-400" />
            <p className="text-sm font-semibold text-white">Focus Areas</p>
          </div>
          <div className="space-y-2">
            {topTypes.map((item) => (
              <div key={item.type} className="flex items-center justify-between text-sm">
                <span className="text-slate-300">{toTitle(item.type)}</span>
                <span className="text-slate-500">{item.count} issue{item.count > 1 ? 's' : ''}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-700 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2">
            <Compass size={15} className="text-blue-400" />
            <p className="text-sm font-semibold text-white">Progressive Learning Path</p>
          </div>
          <ol className="space-y-2 text-sm text-slate-300">
            {learningPath.map((item, idx) => (
              <li key={item.step}>
                <span className="text-slate-500 mr-1">{idx + 1}.</span>
                <span className="font-medium">{item.step}</span>
                <p className="text-slate-400 ml-5">{item.goal}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="space-y-3">
        {lessons.map((lesson) => (
          <div key={lesson.id} className="bg-slate-900/60 border border-slate-700 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <Lightbulb size={14} className="text-amber-400" />
              <p className="text-sm font-semibold text-white">{lesson.title}</p>
            </div>
            <p className="text-sm text-slate-300 mb-2"><span className="text-slate-500">Why:</span> {lesson.why}</p>
            <p className="text-sm text-slate-300 mb-2"><span className="text-slate-500">Fix Pattern:</span> {lesson.fix}</p>
            <p className="text-sm text-indigo-300"><span className="text-indigo-400">Practice Drill:</span> {lesson.drill}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 text-xs text-slate-500 flex items-center gap-2">
        <BookOpen size={13} />
        Re-run Analyze after each drill to measure score and issue-count improvements.
      </div>
    </motion.section>
  );
}
