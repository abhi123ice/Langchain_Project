import { PieChart, Pie, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell } from 'recharts';
import { motion } from 'framer-motion';

const COLORS = ['#ef4444', '#f59e0b', '#eab308', '#3b82f6'];
const SEVERITY_COLORS = {
  critical: '#ef4444',
  high: '#f59e0b',
  medium: '#eab308',
  low: '#3b82f6',
};

export default function Charts({ report }) {
  if (!report || !report.issues) {
    return null;
  }

  const issues = Array.isArray(report.issues) ? report.issues : [];
  const bySeverity = (name) => issues.filter((i) => String(i?.severity || '').toLowerCase() === name).length;

  // Prepare pie chart data - issue distribution by severity
  const severityData = [
    { name: 'Critical', value: bySeverity('critical') },
    { name: 'High', value: bySeverity('high') },
    { name: 'Medium', value: bySeverity('medium') },
    { name: 'Low', value: bySeverity('low') },
  ].filter(item => item.value > 0);

  // Prepare bar chart data - issues by category
  const categoryData = Object.entries(report.categorized_issues || {})
    .map(([name, issues]) => ({
      name: name.replace(/_/g, ' '),
      count: Array.isArray(issues) ? issues.length : 0,
    }))
    .filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  return (
    <div className="grid lg:grid-cols-2 gap-8 mb-8">
      {/* Pie Chart - Severity Distribution */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.2 }}
        className="card p-6"
      >
        <h3 className="subsection-title">Issue Distribution by Severity</h3>
        {severityData.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={severityData}
                cx="50%"
                cy="50%"
                labelLine={false}
                label={({ name, value }) => `${name}: ${value}`}
                outerRadius={100}
                fill="#8884d8"
                dataKey="value"
              >
                {severityData.map((entry, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={COLORS[index % COLORS.length]}
                  />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: '#1e293b',
                  border: '1px solid #475569',
                  borderRadius: '8px',
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <p className="text-center text-slate-400 py-8">No issues detected</p>
        )}
      </motion.div>

      {/* Bar Chart - Issues by Category */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.3 }}
        className="card p-6"
      >
        <h3 className="subsection-title">Issues by Category</h3>
        {categoryData.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={categoryData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#475569" />
              <XAxis dataKey="name" stroke="#94a3b8" angle={-45} textAnchor="end" height={100} />
              <YAxis stroke="#94a3b8" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#1e293b',
                  border: '1px solid #475569',
                  borderRadius: '8px',
                }}
              />
              <Bar dataKey="count" fill="#3b82f6" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="text-center text-slate-400 py-8">No categorical data</p>
        )}
      </motion.div>
    </div>
  );
}
