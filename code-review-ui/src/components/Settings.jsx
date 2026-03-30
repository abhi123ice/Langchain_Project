import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Settings2, Save, RotateCcw, Check, Palette, Brain, Clock, SlidersHorizontal } from 'lucide-react';

export const SETTINGS_KEY = 'code_review_settings_v1';

export const DEFAULT_SETTINGS = {
  defaultLanguage:    'python',
  defaultAiProvider:  'groq',
  enableAiByDefault:  false,
  maxHistoryItems:    50,
  historyPageSize:    10,
  editorFontSize:     14,
  editorTheme:        'vs-dark',
  showSquiggles:      true,
  showScoreBreakdown: true,
  showLearningPanel:  true,
  showDiffViewer:     true,
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(s) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

// ─── Reusable field components ────────────────────────────────────────────────
function FieldRow({ label, hint, children }) {
  return (
    <div className="flex items-start justify-between gap-4 py-4 border-b border-slate-700/50 last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-white">{label}</p>
        {hint && <p className="text-xs text-slate-500 mt-0.5">{hint}</p>}
      </div>
      <div className="flex-shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ checked, onChange }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
        checked ? 'bg-indigo-600' : 'bg-slate-600'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

function Select({ value, onChange, options }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="input-field text-sm py-1.5 w-44"
    >
      {options.map(({ value: v, label }) => (
        <option key={v} value={v}>{label}</option>
      ))}
    </select>
  );
}

function NumberInput({ value, onChange, min, max, step = 1 }) {
  return (
    <input
      type="number"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(Number(e.target.value))}
      className="input-field text-sm py-1.5 w-24 text-center"
    />
  );
}

// ─── Section card ──────────────────────────────────────────────────────────────
function Section({ title, icon: Icon, children, delay }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="card p-6"
    >
      <div className="flex items-center gap-2 mb-1">
        <Icon size={16} className="text-indigo-400" />
        <h3 className="font-semibold text-white">{title}</h3>
      </div>
      <div>{children}</div>
    </motion.div>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────────
export default function Settings() {
  const [settings, setSettings] = useState(loadSettings);
  const [saved, setSaved]       = useState(false);

  // Keep saved flag fresh
  useEffect(() => {
    if (saved) {
      const t = setTimeout(() => setSaved(false), 2000);
      return () => clearTimeout(t);
    }
  }, [saved]);

  const set = (key) => (value) => setSettings((prev) => ({ ...prev, [key]: value }));

  const handleSave = () => {
    saveSettings(settings);
    setSaved(true);
    // Dispatch a storage event so other tabs / components can react
    window.dispatchEvent(new Event('settings-changed'));
  };

  const handleReset = () => {
    setSettings({ ...DEFAULT_SETTINGS });
    saveSettings({ ...DEFAULT_SETTINGS });
    setSaved(true);
    window.dispatchEvent(new Event('settings-changed'));
  };

  return (
    <div className="container-custom py-8 pb-20 max-w-3xl">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8 flex items-start justify-between"
      >
        <div>
          <h1 className="text-4xl font-bold text-white mb-2">Settings</h1>
          <p className="text-slate-400">Customise defaults, editor behaviour, and display preferences</p>
        </div>
        <div className="flex gap-3 mt-1">
          <button
            onClick={handleReset}
            className="btn-small flex items-center gap-2"
          >
            <RotateCcw size={14} />
            Reset
          </button>
          <button
            onClick={handleSave}
            className="btn-primary flex items-center gap-2 px-4 py-2 text-sm"
          >
            {saved ? <Check size={15} /> : <Save size={15} />}
            {saved ? 'Saved!' : 'Save'}
          </button>
        </div>
      </motion.div>

      <div className="space-y-5">

        {/* ── Analysis defaults ─────────────────────────────────── */}
        <Section title="Analysis Defaults" icon={SlidersHorizontal} delay={0.05}>
          <FieldRow label="Default Language" hint="Pre-selected language when Analyze page loads">
            <Select
              value={settings.defaultLanguage}
              onChange={set('defaultLanguage')}
              options={[
                { value: 'python',     label: 'Python' },
                { value: 'javascript', label: 'JavaScript' },
                { value: 'typescript', label: 'TypeScript' },
                { value: 'java',       label: 'Java' },
                { value: 'cpp',        label: 'C++' },
                { value: 'csharp',     label: 'C#' },
                { value: 'go',         label: 'Go' },
                { value: 'rust',       label: 'Rust' },
              ]}
            />
          </FieldRow>
          <FieldRow label="AI Enabled by Default" hint="Turn on AI analysis automatically when you open the Analyze page">
            <Toggle checked={settings.enableAiByDefault} onChange={set('enableAiByDefault')} />
          </FieldRow>
          <FieldRow label="Default AI Provider" hint="Provider selected when AI analysis is first enabled">
            <Select
              value={settings.defaultAiProvider}
              onChange={set('defaultAiProvider')}
              options={[
                { value: 'groq',    label: 'Groq (Fast)' },
                { value: 'openai',  label: 'OpenAI' },
                { value: 'chatgpt', label: 'ChatGPT' },
                { value: 'gemini',  label: 'Gemini' },
              ]}
            />
          </FieldRow>
        </Section>

        {/* ── Editor ────────────────────────────────────────────── */}
        <Section title="Editor" icon={Palette} delay={0.1}>
          <FieldRow label="Font Size" hint="Monaco editor font size (px)">
            <NumberInput value={settings.editorFontSize} onChange={set('editorFontSize')} min={10} max={24} />
          </FieldRow>
          <FieldRow label="Editor Theme" hint="Monaco colour theme">
            <Select
              value={settings.editorTheme}
              onChange={set('editorTheme')}
              options={[
                { value: 'vs-dark', label: 'Dark (VS)' },
                { value: 'vs',      label: 'Light (VS)' },
                { value: 'hc-black',label: 'High Contrast' },
              ]}
            />
          </FieldRow>
          <FieldRow label="Inline Issue Squiggles" hint="Show red/yellow underlines on issue lines in the editor">
            <Toggle checked={settings.showSquiggles} onChange={set('showSquiggles')} />
          </FieldRow>
        </Section>

        {/* ── Results display ───────────────────────────────────── */}
        <Section title="Results Display" icon={Brain} delay={0.15}>
          <FieldRow label="Score Breakdown" hint="Show the dimensional score radar chart after each analysis">
            <Toggle checked={settings.showScoreBreakdown} onChange={set('showScoreBreakdown')} />
          </FieldRow>
          <FieldRow label="Learning Resources Panel" hint="Show curated documentation links relevant to detected issues">
            <Toggle checked={settings.showLearningPanel} onChange={set('showLearningPanel')} />
          </FieldRow>
          <FieldRow label="Diff Viewer" hint="Show side-by-side code diff when a corrected version is available">
            <Toggle checked={settings.showDiffViewer} onChange={set('showDiffViewer')} />
          </FieldRow>
        </Section>

        {/* ── History ───────────────────────────────────────────── */}
        <Section title="History" icon={Clock} delay={0.2}>
          <FieldRow label="Max History Items" hint="Maximum entries stored in local history (1–200)">
            <NumberInput value={settings.maxHistoryItems} onChange={set('maxHistoryItems')} min={1} max={200} />
          </FieldRow>
          <FieldRow label="History Page Size" hint="Number of entries shown per page in History (5–50)">
            <NumberInput value={settings.historyPageSize} onChange={set('historyPageSize')} min={5} max={50} />
          </FieldRow>
        </Section>

      </div>

      {/* Sticky save bar */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25 }}
        className="fixed bottom-6 right-6"
      >
        <button
          onClick={handleSave}
          className="btn-primary flex items-center gap-2 px-5 py-2.5 shadow-xl shadow-indigo-900/40"
        >
          {saved ? <Check size={16} /> : <Save size={16} />}
          {saved ? 'Saved!' : 'Save Changes'}
        </button>
      </motion.div>
    </div>
  );
}
