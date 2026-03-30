import { Link } from 'react-router-dom';
import { ArrowRight, Zap, Shield, TrendingUp, Code } from 'lucide-react';
import { motion } from 'framer-motion';

export default function Home() {
  const features = [
    {
      icon: Shield,
      title: 'Error Detection',
      description: 'Find syntax, runtime, and reliability issues before they become repeated mistakes.'
    },
    {
      icon: Zap,
      title: 'Performance Insights',
      description: 'Spot bottlenecks and receive optimization guidance with complexity-aware suggestions.'
    },
    {
      icon: TrendingUp,
      title: 'Code Quality',
      description: 'Improve readability, structure, and maintainability with actionable feedback.'
    },
    {
      icon: Code,
      title: 'Refactored Code',
      description: 'Review improved code examples and guided hints before applying fixes.'
    }
  ];

  const quickSteps = [
    {
      title: 'Analyze Your Code',
      text: 'Paste code, choose language, and run instant analysis with issue prioritization.',
      to: '/analyze',
      cta: 'Open Analyzer',
    },
    {
      title: 'Practice Weak Topics',
      text: 'Jump into recommended quizzes based on your recurring issue patterns.',
      to: '/practice',
      cta: 'Start Practice',
    },
    {
      title: 'Track Progress',
      text: 'Use history and dashboard insights to monitor score trends and learning growth.',
      to: '/dashboard',
      cta: 'View Dashboard',
    },
  ];

  return (
    <div className="min-h-screen">
      <section className="container-custom py-16 md:py-24">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55 }}
          className="mx-auto max-w-5xl"
        >
          <div className="card p-8 md:p-10 border-cyan-700/35">
            <div className="inline-flex items-center rounded-full border border-cyan-700/40 bg-cyan-950/25 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-cyan-200 mb-5">
              Student-Focused Code Learning
            </div>
            <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-white mb-4">
              Turn Code Reviews Into
              <span className="block bg-gradient-to-r from-cyan-300 to-blue-300 bg-clip-text text-transparent">Clear Learning Progress</span>
            </h1>
            <p className="text-lg text-slate-300 max-w-3xl">
              Analyze code, understand why issues happen, practice targeted topics, and track your growth with adaptive recommendations.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/analyze"
                className="btn-primary"
              >
                Start Analysis <ArrowRight size={18} />
              </Link>
              <Link
                to="/practice"
                className="btn-secondary"
              >
                Practice Recommended Topics
              </Link>
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.12 }}
          className="mt-10 grid md:grid-cols-2 gap-6 max-w-5xl mx-auto"
        >
          <div className="card p-6">
            <div className="text-xs text-slate-400 mb-3 uppercase tracking-wide">Input Example</div>
            <pre className="text-sm text-slate-300 overflow-auto max-h-64 leading-6">
{`def calculate_avg(numbers):
    total = sum(
    average = total / len(numbers)
    return average

result = calculate_avg([1, 2, 3])
print(result)`}
            </pre>
          </div>

          <div className="card p-6">
            <div className="text-xs text-slate-400 mb-3 uppercase tracking-wide">Clarity-First Feedback</div>
            <div className="space-y-3">
              <div className="rounded-lg border border-rose-700/35 bg-rose-950/25 px-3 py-2">
                <p className="text-sm font-semibold text-rose-200">Critical: Syntax Error</p>
                <p className="text-xs text-slate-300 mt-0.5">Unclosed function call near line 2.</p>
              </div>
              <div className="rounded-lg border border-amber-700/35 bg-amber-950/20 px-3 py-2">
                <p className="text-sm font-semibold text-amber-200">High: Logic Risk</p>
                <p className="text-xs text-slate-300 mt-0.5">Variable usage can break execution path.</p>
              </div>
              <div className="rounded-lg border border-cyan-700/35 bg-cyan-950/20 px-3 py-2">
                <p className="text-sm font-semibold text-cyan-200">Next Step</p>
                <p className="text-xs text-slate-300 mt-0.5">Practice loops and function boundaries to reinforce the fix.</p>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      <section className="container-custom py-6">
        <div className="grid md:grid-cols-3 gap-4">
          {quickSteps.map((step, idx) => (
            <motion.div
              key={step.title}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: idx * 0.08 }}
              className="card p-5"
            >
              <p className="text-xs text-cyan-300 font-semibold uppercase tracking-wide mb-2">Step {idx + 1}</p>
              <h3 className="text-lg font-semibold text-white mb-2">{step.title}</h3>
              <p className="text-sm text-slate-300 mb-4">{step.text}</p>
              <Link to={step.to} className="btn-small">
                {step.cta}
              </Link>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="container-custom py-16">
        <h2 className="section-title text-center">Why Students Find It Clearer</h2>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
          {features.map((feature, idx) => (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: idx * 0.1 }}
              className="card-hover p-6"
            >
              <feature.icon size={28} className="text-cyan-300 mb-4" />
              <h3 className="font-semibold text-white mb-2">{feature.title}</h3>
              <p className="text-sm text-slate-300 leading-6">{feature.description}</p>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="container-custom pb-20">
        <div className="card p-8 text-center border-cyan-700/35">
          <h2 className="text-3xl font-extrabold text-white mb-3 tracking-tight">Ready to Improve Faster?</h2>
          <p className="text-slate-300 mb-6 max-w-2xl mx-auto">
            Start with one analysis, follow the adaptive study plan, and use targeted practice to close your weakest areas.
          </p>
            <Link
              to="/analyze"
            className="btn-primary"
            >
            Start Analysis <ArrowRight size={18} />
          </Link>
        </div>
      </section>
    </div>
  );
}
