import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Header from './components/Header';
import Home from './components/Home';
import Analyze from './components/Analyze';
import History from './components/History';
import Dashboard from './components/Dashboard';
import './styles.css';
import Settings from './components/Settings';
import MentorshipPage from './components/MentorshipPage';
import InterviewPage from './components/InterviewPage';
import PracticeQuestionsPage from './components/PracticeQuestionsPage';


export default function App() {
  return (
    <Router>
      <div className="min-h-screen bg-slate-950 text-slate-100">
        <Header />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/analyze" element={<Analyze />} />
          <Route path="/history" element={<History />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/mentorship" element={<MentorshipPage />} />
          <Route path="/interview" element={<InterviewPage />} />
          <Route path="/practice" element={<PracticeQuestionsPage />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </div>
    </Router>
  );
}
