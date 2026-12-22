import React, { useCallback, useEffect, useState } from 'react';
import {
  FaPlus,
  FaBullseye,
  FaCalendarCheck,
  FaCheck,
  FaComments,
  FaArchive,
  FaSearch,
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

const TRANSITIONS = {
  NEW: ['RESEARCHED', 'CONTACTED', 'DISQUALIFIED', 'ARCHIVED'],
  RESEARCHED: ['CONTACTED', 'FOLLOW_UP', 'NOT_INTERESTED', 'DISQUALIFIED', 'ARCHIVED'],
  CONTACTED: ['REPLIED', 'FOLLOW_UP', 'INTERESTED', 'NO_RESPONSE', 'NOT_INTERESTED', 'DISQUALIFIED', 'ARCHIVED'],
  REPLIED: ['INTERESTED', 'FOLLOW_UP', 'NEGOTIATION', 'PROPOSAL', 'NOT_INTERESTED', 'DISQUALIFIED', 'ARCHIVED'],
  INTERESTED: ['FOLLOW_UP', 'NEGOTIATION', 'PROPOSAL', 'NOT_INTERESTED', 'ARCHIVED'],
  FOLLOW_UP: ['CONTACTED', 'REPLIED', 'INTERESTED', 'NEGOTIATION', 'PROPOSAL', 'NO_RESPONSE', 'NOT_INTERESTED', 'ARCHIVED'],
  NEGOTIATION: ['PROPOSAL', 'WON', 'FOLLOW_UP', 'NOT_INTERESTED', 'ARCHIVED'],
  PROPOSAL: ['NEGOTIATION', 'WON', 'FOLLOW_UP', 'NOT_INTERESTED', 'NO_RESPONSE', 'ARCHIVED'],
  WON: ['ARCHIVED'],
  NOT_INTERESTED: ['FOLLOW_UP', 'ARCHIVED'],
  NO_RESPONSE: ['CONTACTED', 'FOLLOW_UP', 'ARCHIVED'],
  DISQUALIFIED: ['ARCHIVED'],
  ARCHIVED: ['NEW'],
};

const Leads = () => {
  const initialLeadsCache = getCached('/api/v1/leads', { limit: 100 });
  const initialFollowUpsCache = getCached('/api/v1/follow-ups', { status: 'PENDING', limit: 50 });

  const [leads, setLeads] = useState(initialLeadsCache?.data?.data || []);
  const [followUps, setFollowUps] = useState(initialFollowUpsCache?.data?.data || []);
  const [loading, setLoading] = useState(!initialLeadsCache);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedLead, setSelectedLead] = useState(null);
  const [activities, setActivities] = useState([]);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [newLead, setNewLead] = useState({
    name: '',
    phone: '',
    email: '',
    website_type: '',
    notes: '',
  });
  const [activityForm, setActivityForm] = useState({ type: 'NOTE', summary: '', details: '' });
  const [followUpForm, setFollowUpForm] = useState({ title: '', due_at: '' });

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

  const openLeadInspector = async (lead) => {
    setSelectedLead(lead);
    setActivities([]);
    setActivitiesLoading(true);
    try {
      const res = await api.get(`/api/v1/leads/${lead.id}/activities`);
      setActivities(res.data || []);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to load lead activities.');
    } finally {
      setActivitiesLoading(false);
    }
  };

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

  const handleTransitionStatus = async (lead, nextStatus) => {
    if (!nextStatus || nextStatus === lead.status) return;
    setErrorMessage('');
    try {
      const res = await api.post(`/api/v1/leads/${lead.id}/status`, { status: nextStatus });
      const updated = res.data;
      setLeads((prev) => prev.map((item) => (item.id === lead.id ? updated : item)));
      invalidateCache(['/api/v1/leads']);
      if (selectedLead?.id === lead.id) {
        setSelectedLead(updated);
        const actRes = await api.get(`/api/v1/leads/${lead.id}/activities`);
        setActivities(actRes.data || []);
      }
    } catch (error) {
      setErrorMessage(error.message || 'Failed to transition lead status.');
    }
  };

  const handleArchiveLead = async (lead) => {
    setErrorMessage('');
    try {
      await api.post(`/api/v1/leads/${lead.id}/archive`);
      setLeads((prev) => prev.filter((item) => item.id !== lead.id));
      if (selectedLead?.id === lead.id) setSelectedLead(null);
      invalidateCache(['/api/v1/leads', '/api/v1/dashboard']);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to archive lead.');
    }
  };

  const handleAddActivity = async (e) => {
    e.preventDefault();
    if (!selectedLead) return;
    setErrorMessage('');
    try {
      const res = await api.post(`/api/v1/leads/${selectedLead.id}/activities`, activityForm);
      setActivities((prev) => [res.data, ...prev]);
      setActivityForm({ type: 'NOTE', summary: '', details: '' });
    } catch (error) {
      setErrorMessage(error.message || 'Failed to record activity.');
    }
  };

  const handleCreateFollowUp = async (e) => {
    e.preventDefault();
    if (!selectedLead || !followUpForm.title || !followUpForm.due_at) return;
    setErrorMessage('');
    try {
      const isoDue = new Date(followUpForm.due_at).toISOString();
      const res = await api.post('/api/v1/follow-ups', {
        lead_id: selectedLead.id,
        title: followUpForm.title,
        due_at: isoDue,
      });
      setFollowUps((prev) => [...prev, res.data]);
      setFollowUpForm({ title: '', due_at: '' });
      invalidateCache(['/api/v1/follow-ups', '/api/v1/dashboard']);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to schedule follow-up.');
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
        subtitle="Track pipeline stages, call notes, lead scores, and scheduled follow-ups."
        badge={
          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20 tabular-nums">
            {leads.length} leads
          </span>
        }
        onRefresh={() => fetchData({ force: true })}
        refreshing={refreshing}
        actions={
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#00AEEF] hover:bg-[#0099D6] text-slate-950 transition-all shadow-[0_0_20px_rgba(0,174,239,0.3)]"
          >
            <FaPlus /> New Lead
          </button>
        }
      />

      <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-6">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-xs" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, email..."
            className="w-full pl-9 pr-4 py-2.5 bg-slate-900/60 backdrop-blur-xl border border-white/[0.08] rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00AEEF]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-slate-900/60 backdrop-blur-xl border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm text-white focus:border-[#00AEEF] focus:outline-none"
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
          className="bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 px-4 py-2.5 rounded-xl text-xs font-medium transition-colors"
        >
          Apply
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3.5">
          {loading ? (
            <AdminSkeleton variant="cards" count={4} />
          ) : leads.length === 0 ? (
            <AdminEmptyState
              icon={<FaBullseye />}
              title="No leads found"
              description="Adjust your search/status filter or create a new CRM lead."
            />
          ) : (
            leads.map((lead) => {
              const allowedNext = TRANSITIONS[lead.status] || [];
              const isSelected = selectedLead?.id === lead.id;
              return (
                <div
                  key={lead.id}
                  className={`rounded-2xl bg-slate-900/60 backdrop-blur-xl border p-5 transition-all ${
                    isSelected
                      ? 'border-[#00AEEF]/60 shadow-[0_0_24px_rgba(0,174,239,0.12)]'
                      : 'border-white/[0.08] hover:border-white/[0.15]'
                  }`}
                >
                  <div className="flex flex-wrap justify-between items-start gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-white">{lead.name}</h3>
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#00AEEF]/12 text-[#00AEEF] border border-[#00AEEF]/20 font-medium">
                          {lead.status}
                        </span>
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/[0.05] text-slate-300 border border-white/[0.07] tabular-nums">
                          Score: {lead.score}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1.5">
                        {lead.phone} {lead.email ? `• ${lead.email}` : ''}{' '}
                        {lead.website_type ? `• ${lead.website_type}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {allowedNext.length > 0 && (
                        <select
                          aria-label={`Transition status for ${lead.name}`}
                          defaultValue=""
                          onChange={(e) => handleTransitionStatus(lead, e.target.value)}
                          className="bg-slate-950/80 border border-white/[0.1] rounded-xl px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-[#00AEEF]"
                        >
                          <option value="" disabled>
                            Move stage...
                          </option>
                          {allowedNext.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => openLeadInspector(lead)}
                        className="bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-white px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                      >
                        <FaComments className="text-[#00AEEF]" /> Details
                      </button>
                      <button
                        type="button"
                        onClick={() => handleArchiveLead(lead)}
                        className="text-slate-400 hover:text-red-400 p-2 rounded-xl hover:bg-red-500/10 transition-colors"
                        title="Archive lead"
                      >
                        <FaArchive className="text-xs" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right Rail: Follow-ups + Inspector */}
        <div className="space-y-6">
          <div className="rounded-2xl bg-slate-900/60 backdrop-blur-xl border border-white/[0.08] p-5">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2 mb-4">
              <FaCalendarCheck className="text-cyan-400" /> Pending Follow-ups
            </h2>
            {followUps.length === 0 ? (
              <p className="text-xs text-slate-500">No pending follow-ups.</p>
            ) : (
              <div className="space-y-2.5">
                {followUps.map((item) => (
                  <div
                    key={item.id}
                    className="bg-slate-950/60 border border-white/[0.06] rounded-xl p-3 flex justify-between items-start gap-2"
                  >
                    <div>
                      <p className="text-xs font-medium text-white">{item.title}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        Due: {new Date(item.due_at).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCompleteFollowUp(item.id)}
                      className="text-emerald-400 hover:text-emerald-300 p-1.5 rounded-lg hover:bg-emerald-500/10"
                      title="Mark completed"
                    >
                      <FaCheck className="text-xs" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selectedLead && (
            <div className="rounded-2xl bg-slate-900/70 backdrop-blur-xl border border-[#00AEEF]/30 p-5 space-y-4 shadow-[0_12px_40px_rgba(0,0,0,0.35)]">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white truncate">
                  {selectedLead.name} — Timeline
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedLead(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>

              <form onSubmit={handleAddActivity} className="space-y-2">
                <div className="flex gap-2">
                  <select
                    value={activityForm.type}
                    onChange={(e) => setActivityForm({ ...activityForm, type: e.target.value })}
                    className="bg-slate-950/80 border border-white/[0.1] rounded-xl px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="NOTE">NOTE</option>
                    <option value="CALL">CALL</option>
                    <option value="EMAIL">EMAIL</option>
                    <option value="MEETING">MEETING</option>
                  </select>
                  <input
                    required
                    value={activityForm.summary}
                    onChange={(e) => setActivityForm({ ...activityForm, summary: e.target.value })}
                    placeholder="Activity summary..."
                    className="flex-1 bg-slate-950/80 border border-white/[0.1] rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#00AEEF]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-white py-2 rounded-xl text-xs font-medium transition-colors"
                >
                  Log Activity
                </button>
              </form>

              <form onSubmit={handleCreateFollowUp} className="space-y-2 pt-3 border-t border-white/[0.07]">
                <input
                  required
                  value={followUpForm.title}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, title: e.target.value })}
                  placeholder="Schedule follow-up..."
                  className="w-full bg-slate-950/80 border border-white/[0.1] rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#00AEEF]"
                />
                <input
                  required
                  type="datetime-local"
                  value={followUpForm.due_at}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, due_at: e.target.value })}
                  className="w-full bg-slate-950/80 border border-white/[0.1] rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#00AEEF]"
                />
                <button
                  type="submit"
                  className="w-full bg-[#00AEEF] hover:bg-[#0099D6] text-slate-950 py-2 rounded-xl text-xs font-semibold transition-colors"
                >
                  Add Follow-up
                </button>
              </form>

              <div className="space-y-2 pt-3 border-t border-white/[0.07] max-h-60 overflow-y-auto">
                {activitiesLoading ? (
                  <p className="text-xs text-slate-400">Loading timeline...</p>
                ) : activities.length === 0 ? (
                  <p className="text-xs text-slate-500">No activities logged yet.</p>
                ) : (
                  activities.map((act) => (
                    <div
                      key={act.id}
                      className="text-xs bg-slate-950/60 border border-white/[0.06] rounded-xl p-3"
                    >
                      <div className="flex justify-between text-slate-400 mb-1">
                        <span className="font-semibold text-[#00AEEF]">{act.type}</span>
                        <span className="tabular-nums text-[11px]">
                          {new Date(act.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-slate-200">{act.summary}</p>
                      {act.details && <p className="text-slate-400 mt-1">{act.details}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <AdminModal open={showCreateModal} onClose={() => setShowCreateModal(false)} maxWidth="max-w-md">
        <div className="px-6 py-4 border-b border-white/[0.08] flex justify-between items-center">
          <h2 className="text-lg font-semibold text-white">Create CRM Lead</h2>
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
          <div className="flex justify-end gap-3 pt-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-4 py-2 rounded-xl text-sm text-slate-400 hover:text-white hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-sm font-semibold text-slate-950 bg-[#00AEEF] hover:bg-[#0099D6]"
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
