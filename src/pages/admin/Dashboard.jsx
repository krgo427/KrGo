import React, { useState, useEffect } from 'react';
import { FaUsers, FaEnvelope, FaFileInvoiceDollar, FaBullseye, FaCalendarCheck } from 'react-icons/fa';
import { api } from '../../utils/apiClient';

const Dashboard = () => {
  const [stats, setStats] = useState({
    clients: 0,
    requests: 0,
    invoices: 0,
    leads: 0,
    pendingFollowUps: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    fetchStats();
  }, []);

  const fetchStats = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const result = await api.get('/api/v1/dashboard/stats');
      setStats({
        clients: result.data?.clients ?? 0,
        requests: result.data?.requests ?? 0,
        invoices: result.data?.invoices ?? 0,
        leads: result.data?.leads ?? 0,
        pendingFollowUps: result.data?.pendingFollowUps ?? 0,
      });
    } catch (error) {
      setErrorMessage(error.message || 'Unable to load dashboard stats.');
    } finally {
      setLoading(false);
    }
  };

  const statCards = [
    { title: 'Total Clients', value: stats.clients, icon: <FaUsers className="text-[#00AEEF] text-3xl" />, borderClass: 'border-[#00AEEF]/20 hover:border-[#00AEEF]/50' },
    { title: 'New Requests', value: stats.requests, icon: <FaEnvelope className="text-emerald-400 text-3xl" />, borderClass: 'border-emerald-400/20 hover:border-emerald-400/50' },
    { title: 'Invoices Generated', value: stats.invoices, icon: <FaFileInvoiceDollar className="text-purple-400 text-3xl" />, borderClass: 'border-purple-400/20 hover:border-purple-400/50' },
    { title: 'CRM Leads', value: stats.leads, icon: <FaBullseye className="text-amber-400 text-3xl" />, borderClass: 'border-amber-400/20 hover:border-amber-400/50' },
    { title: 'Pending Follow-ups', value: stats.pendingFollowUps, icon: <FaCalendarCheck className="text-cyan-400 text-3xl" />, borderClass: 'border-cyan-400/20 hover:border-cyan-400/50' },
  ];

  if (loading) return <div className="text-white text-center mt-10">Loading Dashboard...</div>;

  return (
    <div>
      <h1 className="text-3xl font-bold text-white mb-8">Admin Dashboard</h1>

      {errorMessage && (
        <div className="mb-6 bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-xl text-sm">
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-6 mb-10">
        {statCards.map((stat, index) => (
          <div key={index} className={`bg-gray-900 border ${stat.borderClass} rounded-2xl p-6 shadow-lg relative overflow-hidden transition-colors`}>
            <div className="flex justify-between items-center mb-4 relative z-10">
              <h3 className="text-gray-400 font-medium text-sm">{stat.title}</h3>
              {stat.icon}
            </div>
            <div className="text-4xl font-bold text-white relative z-10">{stat.value}</div>
          </div>
        ))}
      </div>

      <div className="bg-gray-900 border border-gray-800 rounded-2xl p-8">
        <h2 className="text-2xl font-bold text-white mb-4">Welcome to KrGo Admin Portal</h2>
        <p className="text-gray-400 mb-4">
          Manage clients, inbound consultation requests, CRM leads and follow-ups, billing, payments, and archived records through authenticated KrGo APIs.
        </p>
        <div className="bg-gray-950 rounded-xl p-4 border border-gray-800 text-sm text-gray-400">
          <p><strong>Security Mode:</strong> All admin reads and writes are server-authenticated, RBAC-checked, and recorded in the audit log.</p>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
