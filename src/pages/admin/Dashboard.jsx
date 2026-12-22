import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  FaUsers,
  FaEnvelope,
  FaFileInvoiceDollar,
  FaBullseye,
  FaCalendarCheck,
  FaArrowRight,
  FaShieldAlt,
  FaBolt,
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
  const [stats, setStats] = useState(initialCached?.data?.data || EMPTY_STATS);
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
      const result = await fetchWithCache('/api/v1/dashboard/stats', undefined, { force });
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
      accentClass: 'from-[#00AEEF]/20 to-transparent',
      borderClass: 'border-white/[0.08] hover:border-[#00AEEF]/40',
      sublabel: 'Active billing profiles',
    },
    {
      title: 'New Requests',
      value: stats.requests,
      icon: <FaEnvelope className="text-emerald-400" />,
      accentClass: 'from-emerald-500/20 to-transparent',
      borderClass: 'border-white/[0.08] hover:border-emerald-400/40',
      sublabel: 'Unread inbound leads',
    },
    {
      title: 'Invoices',
      value: stats.invoices,
      icon: <FaFileInvoiceDollar className="text-purple-400" />,
      accentClass: 'from-purple-500/20 to-transparent',
      borderClass: 'border-white/[0.08] hover:border-purple-400/40',
      sublabel: 'Generated documents',
    },
    {
      title: 'CRM Leads',
      value: stats.leads,
      icon: <FaBullseye className="text-amber-400" />,
      accentClass: 'from-amber-500/20 to-transparent',
      borderClass: 'border-white/[0.08] hover:border-amber-400/40',
      sublabel: 'Active pipeline',
    },
    {
      title: 'Follow-ups',
      value: stats.pendingFollowUps,
      icon: <FaCalendarCheck className="text-cyan-400" />,
      accentClass: 'from-cyan-500/20 to-transparent',
      borderClass: 'border-white/[0.08] hover:border-cyan-400/40',
      sublabel: 'Pending action items',
    },
  ];

  const quickActions = [
    {
      title: 'Review Inbound Requests',
      desc: 'Accept new consultation leads and convert them into client profiles.',
      to: '/admin/requests',
      color: 'text-emerald-400',
    },
    {
      title: 'Manage CRM Pipeline',
      desc: 'Update deal stages, log call notes, and schedule follow-ups.',
      to: '/admin/leads',
      color: 'text-amber-400',
    },
    {
      title: 'Create or Track Invoices',
      desc: 'Auto-fill client details, record payments, and export PDFs.',
      to: '/admin/billing',
      color: 'text-purple-400',
    },
    {
      title: 'Client Directory',
      desc: 'Update GSTIN, billing addresses, and company contacts.',
      to: '/admin/clients',
      color: 'text-[#00AEEF]',
    },
  ];

  return (
    <div>
      <AdminPageHeader
        title="Command Overview"
        subtitle="Real-time operational pulse across clients, inbound requests, CRM pipeline, and billing."
        onRefresh={() => fetchStats({ force: true })}
        refreshing={refreshing}
      />

      <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />

      {loading ? (
        <AdminSkeleton variant="stats" count={5} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
          {statCards.map((stat) => (
            <AdminStatCard key={stat.title} {...stat} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl bg-slate-900/60 backdrop-blur-xl border border-white/[0.08] p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <FaBolt className="text-[#00AEEF] text-sm" /> Quick Launch
            </h2>
            <span className="text-xs text-slate-400">Hover to prefetch</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {quickActions.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onMouseEnter={() => prefetchAdminRoute(item.to)}
                className="group rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.07] hover:border-white/[0.15] p-4 transition-all"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className={`text-sm font-medium ${item.color}`}>{item.title}</span>
                  <FaArrowRight className="text-xs text-slate-500 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
              </Link>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-slate-900/60 backdrop-blur-xl border border-white/[0.08] p-6 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-medium bg-[#00AEEF]/10 text-[#00AEEF] border border-[#00AEEF]/20 mb-4">
              <FaShieldAlt className="text-[10px]" /> Security &amp; Architecture
            </div>
            <h2 className="text-base font-semibold text-white mb-2">
              KrGo 2.0 Production Mode
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Every admin read and mutation is cookie-authenticated, RBAC-verified, and recorded in the PostgreSQL audit log with Supabase RLS locked down.
            </p>
          </div>
          <div className="mt-6 pt-4 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-400">
            <span>Cache Mode</span>
            <span className="text-emerald-400 font-medium">Instant SWR + Prefetch</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
