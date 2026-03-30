import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { Play, Download, RotateCcw, Upload, Sparkles, ChevronUp, ChevronDown, Share2, Wand2, Clock, CheckCircle2 } from 'lucide-react';
import { motion } from 'framer-motion';
import Editor from '@monaco-editor/react';
import { analyzeCode, getAnalyzeMlPatterns } from '../api';
import SummaryCards from './SummaryCards';
import IssueList from './IssueList';
import Charts from './Charts';
import AnalysisInsights from './AnalysisInsights';
import AiSummarySection from './AiSummarySection';
import LearningResources from './LearningResources';
import DiffViewer from './DiffViewer';
import ScoreBreakdown from './ScoreBreakdown';
import StudentActionPlan from './StudentActionPlan';
import { loadSettings } from './Settings';
import { createPdfLayout, scoreTone } from '../utils/pdfReport';
import { buildStudentPlan } from '../utils/studentPlan';

const HISTORY_KEY = 'code_review_history_v1';
const PREFILL_KEY = 'code_review_prefill_v1';
const LAST_ANALYSIS_KEY = 'code_review_latest_analysis_v1';
const MAX_HISTORY_ITEMS = 50;

const SAMPLE_CODE = `def calculate_average(numbers):
    total = sum(number)  # Error: should be sum(numbers)
    average = total / len(numbers)
    return average

result = calculate_average([1, 2, 3])
print(result)`;

const LANGUAGES = [
  { value: 'python', label: 'Python' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'java', label: 'Java' },
  { value: 'cpp', label: 'C++' },
  { value: 'csharp', label: 'C#' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
];

// ── Language auto-detection ────────────────────────────────────────────────────
function detectLanguage(code) {
  const c = code.slice(0, 3000);
  if (/^#!.*python/i.test(c)) return 'python';
  if (/^#!.*\bnode\b|^#!.*\bbun\b/i.test(c)) return 'javascript';
  if (/^\s*package\s+main\b/m.test(c) && /\bfunc\s+\w+\s*\(/m.test(c)) return 'go';
  if (/\bfn\s+main\s*\(\s*\)/m.test(c) && (/\blet\s+mut\b/.test(c) || /\buse\s+std::/.test(c))) return 'rust';
  if (/\bpublic\s+class\b/m.test(c) && /\bimport\s+java\./.test(c)) return 'java';
  if (/\bpublic\s+static\s+void\s+main\b/m.test(c)) return 'java';
  if (/#include\s*[<"]/m.test(c) && (/\bstd::/.test(c) || /\bcout\s*<</.test(c) || /int\s+main\s*\(/.test(c))) return 'cpp';
  if (/\busing\s+System\b/m.test(c) && /\bnamespace\s+\w+|\bclass\s+\w+/.test(c)) return 'csharp';
  if (/:\s*(string|number|boolean|void)\b/m.test(c) && /\binterface\s+\w+|\btype\s+\w+\s*=/.test(c)) return 'typescript';
  if (/import\s+\S+\s+from\s+['"]/.test(c) && /:\s*(string|number|boolean)\b/.test(c)) return 'typescript';
  if (/\brequire\s*\(|module\.exports|process\.env\b/.test(c)) return 'javascript';
  if (/\b(const|let|var)\s+\w+\s*=/.test(c) && /\bfunction\s+\w+|=>/.test(c)) return 'javascript';
  if (/^\s*(import\s+\w+|from\s+\w+\s+import)\b/m.test(c)) return 'python';
  if (/\bdef\s+\w+\s*\(|print\s*\(|if\s+__name__\s*==\s*['"]__main__['"]/.test(c)) return 'python';
  return null;
}

// ── Fix-time estimator ─────────────────────────────────────────────────────────
function estimateFixTime(issues, code) {
  if (!issues?.length) return null;
  const lines = (code || '').split('\n').length;
  const readMins = Math.max(1, Math.round(lines / 60));
  const fixMins = Math.ceil(issues.length * 0.75);
  return readMins + fixMins;
}

export default function Analyze() {
  const settings = useRef(loadSettings());

  // Re-read settings when user saves on Settings page (same tab)
  useEffect(() => {
    const onChanged = () => { settings.current = loadSettings(); };
    window.addEventListener('settings-changed', onChanged);
    return () => window.removeEventListener('settings-changed', onChanged);
  }, []);

  const [code, setCode] = useState(SAMPLE_CODE);
  const [language, setLanguage] = useState(() => loadSettings().defaultLanguage || 'python');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const [severityFilter, setSeverityFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [enableAi, setEnableAi] = useState(() => loadSettings().enableAiByDefault || false);
  const [aiProvider, setAiProvider] = useState(() => loadSettings().defaultAiProvider || 'groq');
  const [aiProviders, setAiProviders] = useState(() => [loadSettings().defaultAiProvider || 'groq']);
  const [codeBeforeApply, setCodeBeforeApply] = useState('');
  const [issueNavIndex, setIssueNavIndex] = useState(-1);
  const [shareCopied, setShareCopied] = useState(false);

  // Monaco refs for squiggles + navigation
  const editorRef = useRef(null);
  const monacoRef = useRef(null);

  const persistHistoryEntry = useCallback((result) => {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      timestamp: Date.now(),
      language,
      inputCode: code,
      correctedCode: result?.refactored_code || result?.ai_review?.corrected_code || '',
      aiStatus: result?.ai_review?.status || 'disabled',
      aiProvider: result?.ai_review?.provider || null,
      score: Number(result?.score?.overall || result?.score?.score || 0),
      issueCount: Array.isArray(result?.issues) ? result.issues.length : 0,
      summary: result?.overview?.summary || result?.ai_review?.summary || '',
      issueTypes: Array.isArray(result?.issues)
        ? Array.from(new Set(result.issues.map((i) => String(i?.type || '').toLowerCase()).filter(Boolean)))
        : [],
    };

    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const existing = raw ? JSON.parse(raw) : [];
      const list = Array.isArray(existing) ? existing : [];

      // Avoid duplicate spam when user analyzes identical input repeatedly.
      const filtered = list.filter(
        (item) => !(item?.language === entry.language && item?.inputCode === entry.inputCode)
      );
      const updated = [entry, ...filtered].slice(0, MAX_HISTORY_ITEMS);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    } catch {
      // Ignore localStorage issues and keep analyze flow uninterrupted.
    }
  }, [language, code]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(PREFILL_KEY);
      if (!raw) return;
      const payload = JSON.parse(raw);
      if (payload && typeof payload.inputCode === 'string') {
        setCode(payload.inputCode);
      }
      if (payload && typeof payload.language === 'string') {
        setLanguage(payload.language);
      }
      sessionStorage.removeItem(PREFILL_KEY);
    } catch {
      // Ignore invalid prefill payload.
    }
  }, []);

  // ── Load shared analysis from URL ────────────────────────────────────────────
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const shared = params.get('share');
      if (!shared) return;
      const decoded = JSON.parse(decodeURIComponent(atob(shared)));
      if (typeof decoded?.code === 'string') setCode(decoded.code);
      if (typeof decoded?.language === 'string') setLanguage(decoded.language);
      const clean = new URL(window.location.href);
      clean.searchParams.delete('share');
      window.history.replaceState({}, '', clean.toString());
    } catch {
      // Ignore malformed share params.
    }
  }, []);

  const issues = useMemo(() => report?.issues || [], [report]);

  // ── ML Patterns ─────────────────────────────────────────────────────────────
  const [mlPatterns, setMlPatterns] = useState(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      const history = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(history) || history.length === 0) return;
      // Enrich entries with issueTypes extracted from stored summary text
      const enriched = history.map((entry) => ({
        ...entry,
        issueTypes: Array.isArray(entry.issueTypes) ? entry.issueTypes : [],
      }));
      getAnalyzeMlPatterns({ history: enriched, language })
        .then((res) => { if (res?.status === 'ok') setMlPatterns(res.ml_patterns); })
        .catch(() => {});
    } catch {
      // localStorage unavailable
    }
  }, [language, report]); // re-run when language changes or new analysis completes

  // ── Monaco squiggles ────────────────────────────────────────────────────────
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;

    const model = editor.getModel();
    if (!model) return;

    if (!issues.length || !loadSettings().showSquiggles) {
      monaco.editor.setModelMarkers(model, 'code-review', []);
      return;
    }

    const SEV = monaco.MarkerSeverity;
    const markers = issues
      .filter((iss) => typeof iss.line === 'number' && iss.line > 0)
      .map((iss) => {
        const sev = String(iss.severity || '').toLowerCase();
        const monacoSev =
          sev === 'critical' || sev === 'high' ? SEV.Error
          : sev === 'medium' ? SEV.Warning
          : SEV.Info;

        return {
          startLineNumber: iss.line,
          endLineNumber:   iss.line,
          startColumn:     1,
          endColumn:       model.getLineMaxColumn(iss.line) || 999,
          message:         `[${String(iss.severity || '?').toUpperCase()}] ${iss.title || iss.type || 'Issue'}`,
          severity:        monacoSev,
          source:          'AI Code Review',
        };
      });

    monaco.editor.setModelMarkers(model, 'code-review', markers);
  }, [issues]);

  // Clear markers when code changes (new input, not yet analyzed)
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const model = editor.getModel();
    if (model) monaco.editor.setModelMarkers(model, 'code-review', []);
  }, [code]);

  // ── Issue navigation ────────────────────────────────────────────────────────
  const navigableIssues = useMemo(
    () => issues.filter((iss) => typeof iss.line === 'number' && iss.line > 0),
    [issues],
  );

  const navigateToIssue = useCallback((idx) => {
    const iss = navigableIssues[idx];
    if (!iss || !editorRef.current) return;
    setIssueNavIndex(idx);
    editorRef.current.revealLineInCenter(iss.line);
    editorRef.current.setPosition({ lineNumber: iss.line, column: 1 });
    editorRef.current.focus();
  }, [navigableIssues]);

  const handleNavPrev = useCallback(() => {
    const next = issueNavIndex <= 0 ? navigableIssues.length - 1 : issueNavIndex - 1;
    navigateToIssue(next);
  }, [issueNavIndex, navigableIssues.length, navigateToIssue]);

  const handleNavNext = useCallback(() => {
    const next = issueNavIndex >= navigableIssues.length - 1 ? 0 : issueNavIndex + 1;
    navigateToIssue(next);
  }, [issueNavIndex, navigableIssues.length, navigateToIssue]);
  const correctedCodeCandidate = useMemo(() => {
    const fromReport = typeof report?.refactored_code === 'string' ? report.refactored_code : '';
    const fromAi = typeof report?.ai_review?.corrected_code === 'string' ? report.ai_review.corrected_code : '';
    return (fromReport || fromAi || '').trim();
  }, [report]);

  const canApplyCorrectedCode = useMemo(() => {
    return Boolean(correctedCodeCandidate) && correctedCodeCandidate !== code;
  }, [correctedCodeCandidate, code]);

  const issueTypes = useMemo(() => {
    return Array.from(new Set(issues.map(i => i.type))).sort();
  }, [issues]);

  const timeEst = useMemo(() => estimateFixTime(issues, code), [issues, code]);
  const studentPlan = useMemo(() => {
    if (!report) return null;
    return buildStudentPlan({ language, issues, report, mlPatterns });
  }, [language, issues, report, mlPatterns]);

  const handleToggleProvider = useCallback((provider) => {
    setAiProviders((prev) => {
      if (prev.includes(provider)) {
        // Keep at least one provider selected to avoid empty ensemble requests.
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== provider);
      }
      return [...prev, provider];
    });
  }, []);

  const handleApplyCorrectedCode = useCallback(() => {
    if (!canApplyCorrectedCode) return;
    setCodeBeforeApply(code);
    setCode(correctedCodeCandidate);
  }, [canApplyCorrectedCode, code, correctedCodeCandidate]);

  const handleUndoApply = useCallback(() => {
    if (!codeBeforeApply) return;
    setCode(codeBeforeApply);
    setCodeBeforeApply('');
  }, [codeBeforeApply]);

  const handleAnalyze = useCallback(async () => {
    if (!code.trim()) {
      setError('Please enter some code to analyze');
      return;
    }

    setLoading(true);
    setError('');
    
    try {
      const result = await analyzeCode({
        language,
        code,
        enableAi,
        aiProvider,
        aiProviders: enableAi ? aiProviders : undefined,
        sortBy: 'severity',
        sortDir: 'desc',
        stableTiebreak: true,
      });

      setReport(result);
      persistHistoryEntry(result);
      try {
        localStorage.setItem(
          LAST_ANALYSIS_KEY,
          JSON.stringify({
            timestamp: Date.now(),
            language,
            code,
            report: result,
          }),
        );
      } catch {
        // Ignore storage failures and keep analysis flow uninterrupted.
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [code, language, enableAi, aiProvider, aiProviders, persistHistoryEntry]);

  const handleAutoDetect = useCallback(() => {
    const detected = detectLanguage(code);
    if (detected) setLanguage(detected);
  }, [code]);

  const handleShare = useCallback(() => {
    try {
      const payload = JSON.stringify({ language, code: code.slice(0, 8000) });
      const encoded = btoa(encodeURIComponent(payload));
      const shareUrl = `${window.location.origin}${window.location.pathname}?share=${encoded}`;
      navigator.clipboard.writeText(shareUrl).then(() => {
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2500);
      });
    } catch {
      // Ignore clipboard errors.
    }
  }, [language, code]);

  const handleApplyIssueFix = useCallback((lineNumber, fixText) => {
    if (!editorRef.current || !fixText || !lineNumber) return;
    const editor = editorRef.current;
    const model = editor.getModel();
    if (!model) return;
    const safeLineNum = Math.min(Math.max(1, lineNumber), model.getLineCount());
    editor.executeEdits('apply-fix', [{
      range: {
        startLineNumber: safeLineNum,
        startColumn: 1,
        endLineNumber: safeLineNum,
        endColumn: model.getLineMaxColumn(safeLineNum),
      },
      text: fixText.trim(),
    }]);
    editor.revealLineInCenter(safeLineNum);
    editor.focus();
  }, []);

  const handleReset = () => {
    setCode(SAMPLE_CODE);
    setLanguage('python');
    setReport(null);
    setError('');
    setSeverityFilter('all');
    setTypeFilter('all');
    setCodeBeforeApply('');
  };

  const handleDownload = async () => {
    if (!report) return;

    const { jsPDF } = await import('jspdf');

    const aiSuggestions = [
      ...(Array.isArray(report.ai_review?.recommendations) ? report.ai_review.recommendations : []),
      ...(Array.isArray(report.suggestions) ? report.suggestions : []),
      ...(Array.isArray(report.highlights) ? report.highlights : []),
    ].filter((item) => typeof item === 'string' && item.trim());

    const aiSections = report.ai_review?.analysis_sections || {};

    const correctedCode =
      (typeof report.refactored_code === 'string' && report.refactored_code.trim()) ||
      issues
        .map((issue) => issue?.correction?.after || issue?.improved_code || issue?.suggested_fix)
        .find((snippet) => typeof snippet === 'string' && snippet.trim()) ||
      'No corrected code available.';

    const issueLines = issues.slice(0, 25).map((issue, idx) => {
      const explanation = issue.explanation || issue.description || 'No explanation available.';
      const fix = issue.suggested_fix || issue.fix || issue.improved_code || 'No fix suggestion available.';
      return [
        `${idx + 1}. [${String(issue.severity || 'unknown').toUpperCase()}] ${issue.title || 'Untitled Issue'} (Line ${issue.line ?? 'N/A'})`,
        `   Type: ${issue.type || 'N/A'}`,
        `   Explanation: ${explanation}`,
        `   Suggested Fix: ${fix}`,
      ].join('\n');
    });

    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const layout = createPdfLayout(doc, {
      title: 'AI Code Review Report',
      subtitle: `Generated ${new Date().toLocaleString()} · Structured analysis report for ${String(language || 'code').toUpperCase()}`,
      brand: 'LangChain Review',
      accent: [124, 58, 237],
      themeName: 'violet',
    });

    const severityBuckets = ['critical', 'high', 'medium', 'low'].map((severity) => ({
      label: severity.toUpperCase(),
      value: issues.filter((issue) => String(issue?.severity || '').toLowerCase() === severity).length,
      color: severity === 'critical' ? [220, 38, 38] : severity === 'high' ? [249, 115, 22] : severity === 'medium' ? [245, 158, 11] : [37, 99, 235],
    })).filter((item) => item.value > 0);

    const overallScore = Number(report?.score?.overall || report?.score?.score || 0);
    layout.pillRow([
      `${String(language || 'code').toUpperCase()}`,
      `${issues.length} issue${issues.length === 1 ? '' : 's'}`,
      `AI ${report.ai_review?.status || 'disabled'}`,
      `${report.ai_review?.provider || 'No provider'}`,
    ]);

    layout.metricGrid([
      { label: 'Overall Score', value: `${overallScore}`, color: scoreTone(overallScore) },
      { label: 'Issues Found', value: `${issues.length}` },
      { label: 'AI Status', value: `${report.ai_review?.status || 'disabled'}` },
    ]);

    layout.infoCard('Executive Summary', [
      report.ai_review?.summary || report.overview?.summary || 'No AI summary available.',
    ]);

    layout.sectionTitle('Analysis Snapshot');
    layout.labeledParagraph('Language', String(language || 'N/A').toUpperCase());
    layout.labeledParagraph('AI Provider', report.ai_review?.provider || 'N/A');
    layout.labeledParagraph('Generated At', new Date().toLocaleString());
    layout.divider();

    layout.sectionTitle('Recommendations');
    if (aiSuggestions.length > 0) {
      layout.bulletList(aiSuggestions.slice(0, 10));
    } else {
      layout.paragraph('No AI suggestions available.');
    }

    layout.sectionTitle('Detailed AI Analysis');
    layout.infoCard('Root Cause Analysis', [aiSections.root_cause_analysis || 'No root-cause analysis available.']);
    layout.infoCard('Optimization Analysis', [aiSections.optimization_analysis || 'No optimization analysis available.']);
    layout.infoCard('Security Analysis', [aiSections.security_analysis || 'No security analysis available.']);
    layout.infoCard('Refactoring Rationale', [aiSections.refactoring_rationale || 'No refactoring rationale available.']);

    if (severityBuckets.length > 0) {
      layout.miniBarChart('Issue Severity Distribution', severityBuckets);
    }

    layout.sectionTitle('Issue Breakdown');
    if (issueLines.length > 0) {
      issueLines.forEach((item) => {
        layout.infoCard('Issue Detail', item.split('\n'), { fill: [248, 250, 252] });
      });
    } else {
      layout.paragraph('No issues detected.');
    }

    layout.codeBlock('Original Code', code, { codeColor: [252, 165, 165], syntaxHighlight: true });
    layout.codeBlock('Corrected Code', correctedCode, { codeColor: [134, 239, 172], syntaxHighlight: true });

    layout.finalize(`code-review-report-${Date.now()}.pdf`);
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result;
      if (typeof content === 'string') {
        setCode(content);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="container-custom py-8 pb-20">
      {/* Header Section */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8"
      >
        <h1 className="text-4xl font-bold text-white mb-2">Code Analyzer</h1>
        <p className="text-slate-400">Paste or upload your code, select a language, and get instant analysis</p>
      </motion.div>

      {/* Two Column Layout */}
      <div className="grid lg:grid-cols-2 gap-6 mb-8">
        {/* Left Panel - Input */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="space-y-4"
        >
          <div className="card p-6">
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-semibold text-white">
                Programming Language
              </label>
              <button
                onClick={handleAutoDetect}
                className="btn-small flex items-center gap-1.5"
                title="Detect language from code content"
              >
                <Wand2 size={13} />
                Auto-detect
              </button>
            </div>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="input-field"
            >
              {LANGUAGES.map(lang => (
                <option key={lang.value} value={lang.value}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <div className="card p-6">
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-semibold text-white">
                Code Input
              </label>
              <label className="cursor-pointer">
                <input
                  type="file"
                  onChange={handleFileUpload}
                  className="hidden"
                  accept=".py,.js,.ts,.java,.cpp,.cs,.go,.rs,.txt"
                />
                <span className="btn-small inline-flex items-center gap-2">
                  <Upload size={14} />
                  Upload File
                </span>
              </label>
            </div>

            <Editor
              height="400px"
              language={language}
              value={code}
              onChange={(value) => setCode(value || '')}
              theme={settings.current.editorTheme || 'vs-dark'}
              onMount={(editor, monaco) => {
                editorRef.current  = editor;
                monacoRef.current  = monaco;
              }}
              options={{
                minimap: { enabled: false },
                fontSize: settings.current.editorFontSize || 14,
                fontFamily: 'Menlo, Monaco, Courier New, monospace',
                lineNumbers: 'on',
                scrollBeyondLastLine: false,
                automaticLayout: true,
              }}
            />

            {/* Issue navigator */}
            {navigableIssues.length > 0 && (
              <div className="flex items-center gap-2 mt-2">
                <span className="text-xs text-slate-500">Jump to issue:</span>
                <button
                  onClick={handleNavPrev}
                  className="btn-small flex items-center gap-1"
                  title="Previous issue"
                >
                  <ChevronUp size={13} /> Prev
                </button>
                <button
                  onClick={handleNavNext}
                  className="btn-small flex items-center gap-1"
                  title="Next issue"
                >
                  Next <ChevronDown size={13} />
                </button>
                <span className="text-xs text-slate-500">
                  {issueNavIndex >= 0 ? `${issueNavIndex + 1} / ${navigableIssues.length}` : `${navigableIssues.length} navigable`}
                </span>
              </div>
            )}
          </div>

          {error && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="card bg-red-900/20 border-red-700 p-4 text-red-200"
            >
              {error}
            </motion.div>
          )}

          {/* AI Options */}
          <div className="card p-6">
            <label className="flex items-center gap-3 cursor-pointer mb-4">
              <input
                type="checkbox"
                checked={enableAi}
                onChange={(e) => {
                  const next = e.target.checked;
                  setEnableAi(next);
                  if (!next) {
                    setAiProviders(['groq']);
                    setAiProvider('groq');
                  }
                }}
                className="w-5 h-5 rounded border-slate-600"
              />
              <span className="text-white font-semibold">Enable AI Analysis</span>
            </label>

            {enableAi && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
              >
                <label className="block text-sm font-semibold text-white mb-2">
                  AI Provider
                </label>
                <select
                  value={aiProvider}
                  onChange={(e) => setAiProvider(e.target.value)}
                  className="input-field"
                >
                  <option value="groq">Groq (Fast)</option>
                  <option value="openai">OpenAI (Advanced)</option>
                  <option value="chatgpt">ChatGPT (OpenAI)</option>
                  <option value="gemini">Gemini</option>
                  <option value="custom">Custom</option>
                </select>

                <label className="block text-sm font-semibold text-white mt-4 mb-2">
                  Ensemble Providers (select one or more)
                </label>
                <div className="grid sm:grid-cols-2 gap-2">
                  {[
                    ['groq', 'Groq'],
                    ['openai', 'OpenAI'],
                    ['chatgpt', 'ChatGPT'],
                    ['gemini', 'Gemini'],
                  ].map(([value, label]) => (
                    <label key={value} className="btn-small inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={aiProviders.includes(value)}
                        onChange={() => handleToggleProvider(value)}
                        className="w-4 h-4"
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <p className="text-xs text-slate-400 mt-2">
                  Selected: {aiProviders.join(', ')}
                </p>
              </motion.div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex gap-4">
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handleAnalyze}
              disabled={loading}
              className="flex-1 btn-primary flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Play size={20} />
              {loading ? 'Analyzing...' : 'Analyze Code'}
            </motion.button>
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={handleReset}
              className="btn-secondary flex items-center justify-center gap-2"
            >
              <RotateCcw size={20} />
              Reset
            </motion.button>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={handleApplyCorrectedCode}
              disabled={!canApplyCorrectedCode}
              className="btn-small flex items-center gap-2 disabled:opacity-50"
            >
              <Sparkles size={16} />
              Apply Corrected Code
            </button>
            <button
              onClick={handleUndoApply}
              disabled={!codeBeforeApply}
              className="btn-small flex items-center gap-2 disabled:opacity-50"
            >
              <RotateCcw size={16} />
              Undo Apply
            </button>
            <button
              onClick={handleShare}
              className="btn-small flex items-center gap-2"
              title="Copy a shareable link with this code to clipboard"
            >
              {shareCopied ? <CheckCircle2 size={15} className="text-green-400" /> : <Share2 size={15} />}
              {shareCopied ? 'Link Copied!' : 'Share'}
            </button>
          </div>
        </motion.div>

        {/* Right Panel - Output */}
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          className="space-y-4 max-h-screen overflow-y-auto"
        >
          {!report ? (
            <div className="card p-12 text-center h-96 flex items-center justify-center">
              <div>
                <Play size={48} className="mx-auto text-slate-600 mb-4" />
                <p className="text-slate-400">Click "Analyze Code" to see results here</p>
              </div>
            </div>
          ) : (
            <>
              <SummaryCards report={report} />

              {settings.current.showScoreBreakdown !== false && (
                <ScoreBreakdown report={report} />
              )}

              <AiSummarySection report={report} />

              <Charts report={report} />

              {/* Filter Controls */}
              <div className="card p-4 space-y-3">
                <div>
                  <label className="text-sm font-semibold text-white block mb-2">
                    Filter by Severity
                  </label>
                  <select
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value)}
                    className="input-field"
                  >
                    <option value="all">All Severities</option>
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>

                {issueTypes.length > 0 && (
                  <div>
                    <label className="text-sm font-semibold text-white block mb-2">
                      Filter by Type
                    </label>
                    <select
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value)}
                      className="input-field"
                    >
                      <option value="all">All Types</option>
                      {issueTypes.map(type => (
                        <option key={type} value={type}>
                          {type.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between">
                <div className="subsection-title">Issues Found ({issues.length})</div>
                {timeEst && (
                  <span className="flex items-center gap-1.5 text-xs text-slate-400 bg-slate-800 px-2.5 py-1 rounded-full border border-slate-700">
                    <Clock size={12} />
                    ~{timeEst} min to fix
                  </span>
                )}
              </div>
              <IssueList
                issues={issues}
                severityFilter={severityFilter}
                typeFilter={typeFilter}
                language={language}
                onApplyFix={handleApplyIssueFix}
              />

              <AnalysisInsights
                report={report}
                originalCode={code}
                issues={issues}
                guidedHints={studentPlan?.guidedHints || []}
              />

              <StudentActionPlan
                language={language}
                plan={studentPlan}
              />

              {/* ── ML Code Patterns Panel ─────────────────────────────── */}
              {mlPatterns && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="card p-6 space-y-4"
                >
                  {/* Header */}
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles size={18} className="text-violet-400" />
                      <h3 className="text-base font-semibold text-white">Your Code Patterns</h3>
                      <span className="text-xs bg-violet-900/60 text-violet-300 px-2 py-0.5 rounded-full">
                        {mlPatterns.model}
                      </span>
                    </div>
                    <span className="text-xs text-slate-400">
                      Based on {mlPatterns.sessions} session{mlPatterns.sessions !== 1 ? 's' : ''}
                    </span>
                  </div>

                  {/* KPI row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Avg Score', value: `${mlPatterns.avg_score}%`, color: mlPatterns.avg_score >= 70 ? 'text-emerald-400' : mlPatterns.avg_score >= 50 ? 'text-yellow-400' : 'text-red-400' },
                      { label: 'Score Trend', value: mlPatterns.score_trend === 'improving' ? '↑ Improving' : mlPatterns.score_trend === 'declining' ? '↓ Declining' : '→ Stable', color: mlPatterns.score_trend === 'improving' ? 'text-emerald-400' : mlPatterns.score_trend === 'declining' ? 'text-red-400' : 'text-yellow-400' },
                      { label: 'Avg Issues', value: mlPatterns.avg_issues_per_session, color: 'text-slate-200' },
                      { label: 'Risk Level', value: mlPatterns.risk_label.charAt(0).toUpperCase() + mlPatterns.risk_label.slice(1), color: mlPatterns.risk_label === 'high' ? 'text-red-400' : mlPatterns.risk_label === 'medium' ? 'text-yellow-400' : 'text-emerald-400' },
                    ].map(({ label, value, color }) => (
                      <div key={label} className="bg-slate-700/50 rounded-lg p-3 text-center">
                        <p className={`text-lg font-bold ${color}`}>{value}</p>
                        <p className="text-xs text-slate-400">{label}</p>
                      </div>
                    ))}
                  </div>

                  {/* Risk score bar */}
                  <div>
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>Bug risk signal</span>
                      <span>{mlPatterns.risk_score}%</span>
                    </div>
                    <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          mlPatterns.risk_label === 'high' ? 'bg-red-500' :
                          mlPatterns.risk_label === 'medium' ? 'bg-yellow-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${mlPatterns.risk_score}%` }}
                      />
                    </div>
                  </div>

                  {/* Recurring patterns */}
                  {(mlPatterns.recurring_patterns || []).length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-amber-400 uppercase tracking-wide mb-2">Recurring Issue Types</p>
                      <div className="space-y-2">
                        {mlPatterns.recurring_patterns.map((p, idx) => (
                          <div key={`rp-${idx}`} className="flex items-center gap-3">
                            <span className="text-sm text-slate-200 w-32 capitalize">{p.label}</span>
                            <div className="flex-1 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-amber-500 rounded-full"
                                style={{ width: `${Math.round(p.frequency * 100)}%` }}
                              />
                            </div>
                            <span className="text-xs text-slate-400 w-20 text-right">
                              {p.sessions} session{p.sessions !== 1 ? 's' : ''} ({Math.round(p.frequency * 100)}%)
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
                </motion.div>
              )}

              {settings.current.showLearningPanel !== false && (
                <LearningResources
                  language={language}
                  issues={issues}
                  report={report}
                />
              )}

              {settings.current.showDiffViewer !== false && (
                <DiffViewer
                  originalCode={code}
                  correctedCode={correctedCodeCandidate}
                />
              )}

              {/* Download Button */}
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={handleDownload}
                className="w-full btn-primary flex items-center justify-center gap-2"
              >
                <Download size={20} />
                Download Report (PDF)
              </motion.button>
            </>
          )}
        </motion.div>
      </div>
    </div>
  );
}
