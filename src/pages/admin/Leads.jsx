import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FaPlus,
  FaBullseye,
  FaCalendarCheck,
  FaCheck,
  FaArchive,
  FaSearch,
  FaChevronRight,
} from 'react-icons/fa';
import { api } from '../../utils/apiClient';
import { fetchWithCache, getCached, invalidateCache } from '../../utils/adminCache';
import {
  AdminEmptyState,
  AdminErrorBanner,
  AdminModal,
  AdminPageHeader,
  AdminSkeleton,
  inputClassName,
  labelClassName,
} from '../../components/admin/AdminUI';

const STATUS_OPTIONS = [
  'NEW',
  'RESEARCHED',
  'CONTACTED',
  'REPLIED',
  'INTERESTED',
  'FOLLOW_UP',
  'NEGOTIATION',
  'PROPOSAL',
  'WON',
  'NOT_INTERESTED',
  'NO_RESPONSE',
  'DISQUALIFIED',
  'ARCHIVED',
];

const Leads = () => {
  const navigate = useNavigate();
  const initialLeadsCache = getCached('/api/v1/leads', { limit: 100 });
  const initialFollowUpsCache = getCached('/api/v1/follow-ups', { status: 'PENDING', limit: 50 });

  const [leads, setLeads] = useState(initialLeadsCache?.data?.data || []);
  const [followUps, setFollowUps] = useState(initialFollowUpsCache?.data?.data || []);
  const [loading, setLoading] = useState(!initialLeadsCache);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [newLead, setNewLead] = useState({
    name: '',
    phone: '',
    email: '',
    website_type: '',
    notes: '',
  });

  const fetchData = useCallback(
    async ({ force = false } = {}) => {
      const leadsQuery = {
        status: statusFilter || undefined,
        search: search || undefined,
        limit: 100,
      };
      const followUpsQuery = { status: 'PENDING', limit: 50 };

      if (!getCached('/api/v1/leads', leadsQuery)) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setErrorMessage('');

      try {
        const [leadsRes, followUpsRes] = await Promise.all([
          fetchWithCache('/api/v1/leads', leadsQuery, { force }),
          fetchWithCache('/api/v1/follow-ups', followUpsQuery, { force }),
        ]);
        setLeads(leadsRes.data || []);
        setFollowUps(followUpsRes.data || []);
      } catch (error) {
        setErrorMessage(error.message || 'Failed to load leads pipeline.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [statusFilter, search]
  );

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleCreateLead = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    try {
      const res = await api.post('/api/v1/leads', newLead);
      setLeads((prev) => [res.data, ...prev]);
      setShowCreateModal(false);
      setNewLead({ name: '', phone: '', email: '', website_type: '', notes: '' });
      invalidateCache(['/api/v1/leads', '/api/v1/dashboard']);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to create lead.');
    }
  };

  const handleArchiveLead = async (e, lead) => {
    e.stopPropagation();
    setErrorMessage('');
    try {
      await api.post(`/api/v1/leads/${lead.id}/archive`);
      setLeads((prev) => prev.filter((item) => item.id !== lead.id));
      invalidateCache(['/api/v1/leads', '/api/v1/dashboard']);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to archive lead.');
    }
  };

  const handleCompleteFollowUp = async (id) => {
    setErrorMessage('');
    try {
      await api.patch(`/api/v1/follow-ups/${id}`, { status: 'COMPLETED' });
      setFollowUps((prev) => prev.filter((item) => item.id !== id));
      invalidateCache(['/api/v1/follow-ups', '/api/v1/dashboard']);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to complete follow-up.');
    }
  };

  return (
    <div>
      <AdminPageHeader
        title="Leads & Follow-ups"
        subtitle="Click any lead to inspect score reasoning, update stages, log calls, and schedule follow-ups."
        badge={
          <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-800 text-slate-300 tabular-nums">
            {leads.length} leads
          </span>
        }
        onRefresh={() => fetchData({ force: true })}
        refreshing={refreshing}
        actions={
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#00AEEF] hover:bg-[#0099D6] text-slate-950 transition-colors"
          >
            <FaPlus /> New Lead
          </button>
        }
      />

      <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />

      <div className="flex flex-wrap gap-3 mb-5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-xs" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, email..."
            className="w-full pl-9 pr-4 py-2 bg-[#0d1320] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00AEEF]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-[#0d1320] border border-slate-800 rounded-lg px-3.5 py-2 text-sm text-white focus:border-[#00AEEF] focus:outline-none"
        >
          <option value="">All Statuses</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => fetchData({ force: true })}
          className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-4 py-2 rounded-lg text-xs font-medium transition-colors"
        >
          Apply
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {loading ? (
            <AdminSkeleton variant="cards" count={4} />
          ) : leads.length === 0 ? (
            <AdminEmptyState
              icon={<FaBullseye />}
              title="No leads found"
              description="Adjust your search/status filter or create a new CRM lead."
            />
          ) : (
            leads.map((lead) => (
              <div
                key={lead.id}
                onClick={() => navigate(`/admin/leads/${lead.id}`)}
                className="rounded-lg bg-[#0d1320] border border-slate-800 hover:border-slate-700 p-4 transition-colors cursor-pointer"
              >
                <div className="flex flex-wrap justify-between items-center gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-white">{lead.name}</h3>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-[#00AEEF]/15 text-[#00AEEF] font-medium">
                        {lead.status}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 tabular-nums">
                        Score: {lead.score}/100
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      {lead.phone} {lead.email ? `• ${lead.email}` : ''}{' '}
                      {lead.website_type ? `• ${lead.website_type}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/admin/leads/${lead.id}`);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition-colors"
                    >
                      Open <FaChevronRight className="text-[10px]" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleArchiveLead(e, lead)}
                      className="text-slate-400 hover:text-red-400 p-1.5 rounded hover:bg-red-950/50 transition-colors"
                      title="Archive lead"
                    >
                      <FaArchive className="text-xs" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-5 h-fit">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2 mb-4">
            <FaCalendarCheck className="text-cyan-400" /> Pending Follow-ups
          </h2>
          {followUps.length === 0 ? (
            <p className="text-xs text-slate-500">No pending follow-ups.</p>
          ) : (
            <div className="space-y-3">
              {followUps.map((item) => {
                const who = item.lead?.name || item.client?.name || 'General Task';
                const contact = item.lead?.phone || item.client?.phone || '';
                const isOverdue = new Date(item.due_at).getTime() < Date.now();
                const targetUrl = item.lead_id
                  ? `/admin/leads/${item.lead_id}`
                  : item.client_id
                    ? `/admin/clients/${item.client_id}`
                    : null;

                return (
                  <div
                    key={item.id}
                    onClick={() => targetUrl && navigate(targetUrl)}
                    className={`bg-[#080c15] border border-slate-800 rounded-lg p-3 space-y-1.5 ${
                      targetUrl ? 'cursor-pointer hover:border-slate-700 transition-colors' : ''
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-white">{who}</span>
                          {item.lead?.status && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#00AEEF]/15 text-[#00AEEF] font-medium">
                              {item.lead.status}
                            </span>
                          )}
                        </div>
                        {contact && (
                          <p className="text-[11px] text-slate-400 tabular-nums">{contact}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCompleteFollowUp(item.id);
                        }}
                        className="text-emerald-400 hover:text-emerald-300 p-1 rounded hover:bg-emerald-950/50"
                        title="Mark completed"
                      >
                        <FaCheck className="text-xs" />
                      </button>
                    </div>

                    <p className="text-xs text-slate-200 font-medium">{item.title}</p>
                    {item.notes && (
                      <p className="text-[11px] text-slate-400 line-clamp-2">{item.notes}</p>
                    )}
                    {item.last_activity ? (
                      <div className="text-[11px] text-slate-400 bg-slate-900/70 border border-slate-800/80 rounded px-2 py-1.5">
                        <span className="text-[#00AEEF] font-medium">
                          Last ({item.last_activity.type}):
                        </span>{' '}
                        {item.last_activity.summary}
                      </div>
                    ) : item.lead?.notes ? (
                      <div className="text-[11px] text-slate-400 bg-slate-900/70 border border-slate-800/80 rounded px-2 py-1.5 line-clamp-2">
                        <span className="text-slate-300 font-medium">Lead Note:</span>{' '}
                        {item.lead.notes}
                      </div>
                    ) : null}

                    <p
                      className={`text-[11px] tabular-nums ${
                        isOverdue ? 'text-amber-400 font-medium' : 'text-slate-500'
                      }`}
                    >
                      {isOverdue ? 'Overdue • ' : 'Due: '}
                      {new Date(item.due_at).toLocaleString()}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <AdminModal open={showCreateModal} onClose={() => setShowCreateModal(false)} maxWidth="max-w-md">
        <div className="px-6 py-4 border-b border-slate-800 flex justify-between items-center">
          <h2 className="text-base font-semibold text-white">Create CRM Lead</h2>
          <button
            type="button"
            onClick={() => setShowCreateModal(false)}
            className="text-slate-400 hover:text-white text-xl px-2"
          >
            &times;
          </button>
        </div>
        <form onSubmit={handleCreateLead} className="p-6 space-y-3.5">
          <div>
            <label className={labelClassName}>Full Name *</label>
            <input
              required
              placeholder="Full Name"
              value={newLead.name}
              onChange={(e) => setNewLead({ ...newLead, name: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Phone *</label>
            <input
              required
              placeholder="+91 98765 43210"
              value={newLead.phone}
              onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Email (optional)</label>
            <input
              type="email"
              placeholder="lead@company.com"
              value={newLead.email}
              onChange={(e) => setNewLead({ ...newLead, email: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Project / Website Type</label>
            <input
              placeholder="SaaS / E-Commerce / Corporate"
              value={newLead.website_type}
              onChange={(e) => setNewLead({ ...newLead, website_type: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Notes</label>
            <textarea
              rows={2}
              placeholder="Context or requirements..."
              value={newLead.notes}
              onChange={(e) => setNewLead({ ...newLead, notes: e.target.value })}
              className={`${inputClassName} resize-none`}
            />
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-4 py-2 rounded-lg text-sm text-slate-400 hover:text-white hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg text-sm font-semibold text-slate-950 bg-[#00AEEF] hover:bg-[#0099D6]"
            >
              Save Lead
            </button>
          </div>
        </form>
      </AdminModal>
    </div>
  );
};

export default Leads;
