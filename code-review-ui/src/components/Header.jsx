import { Link, useLocation } from 'react-router-dom';
import { Code2, Home, History, Moon, Sun, BarChart2, Settings2, GraduationCap, MessagesSquare, ClipboardCheck } from 'lucide-react';
import { useState, useEffect } from 'react';

export default function Header() {
  const location = useLocation();
  const [darkMode, setDarkMode] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const isActive = (path) => location.pathname === path;

  const primaryLinks = [
    { to: '/', icon: Home, label: 'Home' },
    { to: '/analyze', icon: Code2, label: 'Analyze' },
    { to: '/history', icon: History, label: 'History' },
    { to: '/dashboard', icon: BarChart2, label: 'Dashboard' },
  ];

  const learningLinks = [
    { to: '/practice', icon: ClipboardCheck, label: 'Practice' },
    { to: '/mentorship', icon: GraduationCap, label: 'Mentorship' },
    { to: '/interview', icon: MessagesSquare, label: 'Interview' },
    { to: '/settings', icon: Settings2, label: 'Settings' },
  ];

  return (
    <header className="sticky top-0 z-50 border-b border-slate-700/65 bg-slate-950/80 backdrop-blur-xl">
      <div className="container-custom py-3">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3 transition-opacity hover:opacity-90">
            <div className="rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 p-2.5 shadow-lg shadow-cyan-900/35">
              <Code2 size={22} className="text-white" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-white">AI Code Reviewer</h1>
              <p className="text-[11px] text-slate-400">Analyze, Practice, Improve</p>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-3">
            <div className="flex items-center gap-1 rounded-xl border border-slate-700/60 bg-slate-900/70 p-1.5">
              {primaryLinks.map((item) => (
                <NavLink key={item.to} to={item.to} icon={item.icon} label={item.label} isActive={isActive(item.to)} />
              ))}
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-slate-700/60 bg-slate-900/70 p-1.5">
              {learningLinks.map((item) => (
                <NavLink key={item.to} to={item.to} icon={item.icon} label={item.label} isActive={isActive(item.to)} />
              ))}
            </div>
          </nav>

          <button
            onClick={() => setDarkMode(!darkMode)}
            className="rounded-xl border border-slate-700/70 bg-slate-900/75 p-2 text-slate-300 transition-colors hover:bg-slate-800"
            title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {darkMode ? (
              <Sun size={20} className="text-yellow-400" />
            ) : (
              <Moon size={20} className="text-slate-400" />
            )}
          </button>
        </div>

        <nav className="lg:hidden mt-3 flex gap-2 overflow-x-auto pb-1 pt-3 border-t border-slate-700/70">
          {[...primaryLinks, ...learningLinks].map((item) => (
            <NavLink key={item.to} to={item.to} icon={item.icon} label={item.label} isActive={isActive(item.to)} compact />
          ))}
        </nav>
      </div>
    </header>
  );
}

function NavLink({ to, icon: Icon, label, isActive, compact = false }) {
  return (
    <Link
      to={to}
      className={`flex items-center gap-2 whitespace-nowrap rounded-lg font-medium transition-colors ${compact ? 'px-3 py-1.5 text-sm' : 'px-3.5 py-2 text-sm'} ${
        isActive
          ? 'bg-cyan-600 text-white shadow-md shadow-cyan-900/35'
          : 'text-slate-300 hover:bg-slate-800/90 hover:text-white'
      }`}
    >
      <Icon size={16} />
      <span>{label}</span>
    </Link>
  );
}
