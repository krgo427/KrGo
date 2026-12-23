import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  FaUsers,
  FaEnvelope,
  FaFileInvoiceDollar,
  FaBullseye,
  FaCalendarCheck,
  FaArrowRight,
} from 'react-icons/fa';
import { fetchWithCache, getCached, prefetchAdminRoute } from '../../utils/adminCache';
import {
  AdminErrorBanner,
  AdminPageHeader,
  AdminSkeleton,
  AdminStatCard,
} from '../../components/admin/AdminUI';

const EMPTY_STATS = {
  clients: 0,
  requests: 0,
  invoices: 0,
  leads: 0,
  pendingFollowUps: 0,
};

const Dashboard = () => {
  const initialCached = getCached('/api/v1/dashboard/stats');
  const initialFollowUps = getCached('/api/v1/follow-ups', { status: 'PENDING', limit: 50 });
  const [stats, setStats] = useState(initialCached?.data?.data || EMPTY_STATS);
  const [followUps, setFollowUps] = useState(initialFollowUps?.data?.data || []);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const fetchStats = useCallback(async ({ force = false } = {}) => {
    if (!getCached('/api/v1/dashboard/stats')) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setErrorMessage('');

    try {
      const [result, followUpsRes] = await Promise.all([
        fetchWithCache('/api/v1/dashboard/stats', undefined, { force }),
        fetchWithCache('/api/v1/follow-ups', { status: 'PENDING', limit: 50 }, { force }),
      ]);
      setStats({
        clients: result.data?.clients ?? 0,
        requests: result.data?.requests ?? 0,
        invoices: result.data?.invoices ?? 0,
        leads: result.data?.leads ?? 0,
        pendingFollowUps: result.data?.pendingFollowUps ?? 0,
      });
      setFollowUps(followUpsRes.data || []);
    } catch (error) {
      setErrorMessage(error.message || 'Unable to load dashboard stats.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const statCards = [
    {
      title: 'Total Clients',
      value: stats.clients,
      icon: <FaUsers className="text-[#00AEEF]" />,
      sublabel: 'Active profiles',
    },
    {
      title: 'Unread Requests',
      value: stats.requests,
      icon: <FaEnvelope className="text-emerald-400" />,
      sublabel: 'Awaiting review',
    },
    {
      title: 'Invoices',
      value: stats.invoices,
      icon: <FaFileInvoiceDollar className="text-purple-400" />,
      sublabel: 'Generated bills',
    },
    {
      title: 'CRM Leads',
      value: stats.leads,
      icon: <FaBullseye className="text-amber-400" />,
      sublabel: 'In pipeline',
    },
    {
      title: 'Follow-ups',
      value: stats.pendingFollowUps,
      icon: <FaCalendarCheck className="text-cyan-400" />,
      sublabel: 'Pending tasks',
    },
  ];

  const quickActions = [
    {
      title: 'Review Inbound Requests',
      desc: 'Accept new consultation leads and add them to clients.',
      to: '/admin/requests',
    },
    {
      title: 'Manage Leads & Pipeline',
      desc: 'Inspect lead scores, update stages, and schedule follow-ups.',
      to: '/admin/leads',
    },
    {
      title: 'Bill Generator & Invoices',
      desc: 'Create invoices, record payments, and export PDFs.',
      to: '/admin/billing',
    },
    {
      title: 'Client Directory',
      desc: 'Open full client profiles, project billing, and GSTIN details.',
      to: '/admin/clients',
    },
  ];

  return (
    <div>
      <AdminPageHeader
        title="Dashboard"
        subtitle="Overview of clients, inbound requests, CRM pipeline, and billing."
        onRefresh={() => fetchStats({ force: true })}
        refreshing={refreshing}
      />

      <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />

      {loading ? (
        <AdminSkeleton variant="stats" count={5} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
          {statCards.map((stat) => (
            <AdminStatCard key={stat.title} {...stat} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-lg bg-[#0d1320] border border-slate-800 p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Quick Navigation</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {quickActions.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onMouseEnter={() => prefetchAdminRoute(item.to)}
                className="group rounded-lg bg-[#080c15] hover:bg-slate-900 border border-slate-800 hover:border-slate-700 p-4 transition-colors"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-white group-hover:text-[#00AEEF] transition-colors">
                    {item.title}
                  </span>
                  <FaArrowRight className="text-xs text-slate-500 group-hover:text-[#00AEEF]" />
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
              </Link>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Upcoming Follow-ups</h2>
            <Link to="/admin/leads" className="text-xs text-[#00AEEF] hover:underline">
              View all
            </Link>
          </div>
          {followUps.length === 0 ? (
            <p className="text-xs text-slate-500">No pending follow-ups right now.</p>
          ) : (
            <div className="space-y-2.5">
              {followUps.slice(0, 5).map((item) => {
                const who = item.lead?.name || item.client?.name || 'General Task';
                const targetUrl = item.lead_id
                  ? `/admin/leads/${item.lead_id}`
                  : item.client_id
                    ? `/admin/clients/${item.client_id}`
                    : '/admin/leads';
                const isOverdue = new Date(item.due_at).getTime() < Date.now();

                return (
                  <Link
                    key={item.id}
                    to={targetUrl}
                    className="block rounded-lg bg-[#080c15] hover:bg-slate-900 border border-slate-800 hover:border-slate-700 px-3 py-2.5 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{who}</span>
                      {item.lead?.status && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#00AEEF]/15 text-[#00AEEF] font-medium">
                          {item.lead.status}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 mt-1 truncate">{item.title}</p>
                    {item.last_activity ? (
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">
                        Last ({item.last_activity.type}): {item.last_activity.summary}
                      </p>
                    ) : item.lead?.notes ? (
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">
                        Note: {item.lead.notes}
                      </p>
                    ) : null}
                    <p
                      className={`text-[11px] mt-1 tabular-nums ${
                        isOverdue ? 'text-amber-400 font-medium' : 'text-slate-500'
                      }`}
                    >
                      {isOverdue ? 'Overdue • ' : 'Due: '}
                      {new Date(item.due_at).toLocaleString()}
                    </p>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
