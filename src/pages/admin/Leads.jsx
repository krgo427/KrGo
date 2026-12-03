import React, { useCallback, useEffect, useState } from 'react';
import { FaPlus, FaBullseye, FaCalendarCheck, FaCheck, FaComments, FaArchive } from 'react-icons/fa';
import { api } from '../../utils/apiClient';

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
  const [leads, setLeads] = useState([]);
  const [followUps, setFollowUps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedLead, setSelectedLead] = useState(null);
  const [activities, setActivities] = useState([]);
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

  const fetchData = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const [leadsRes, followUpsRes] = await Promise.all([
        api.get('/api/v1/leads', {
          status: statusFilter || undefined,
          search: search || undefined,
          limit: 100,
        }),
        api.get('/api/v1/follow-ups', { status: 'PENDING', limit: 50 }),
      ]);
      setLeads(leadsRes.data || []);
      setFollowUps(followUpsRes.data || []);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to load leads pipeline.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openLeadInspector = async (lead) => {
    setSelectedLead(lead);
    setActivities([]);
    try {
      const res = await api.get(`/api/v1/leads/${lead.id}/activities`);
      setActivities(res.data || []);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to load lead activities.');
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
    } catch (error) {
      setErrorMessage(error.message || 'Failed to schedule follow-up.');
    }
  };

  const handleCompleteFollowUp = async (id) => {
    setErrorMessage('');
    try {
      await api.patch(`/api/v1/follow-ups/${id}`, { status: 'COMPLETED' });
      setFollowUps((prev) => prev.filter((item) => item.id !== id));
    } catch (error) {
      setErrorMessage(error.message || 'Failed to complete follow-up.');
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-2">
            <FaBullseye className="text-[#00AEEF]" /> Leads & Follow-ups
          </h1>
          <p className="text-gray-400 text-sm mt-1">Track lead stages, activity notes, and scheduled follow-ups</p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="bg-[#00AEEF] hover:bg-[#0095CC] text-white px-5 py-2.5 rounded-xl flex items-center gap-2 font-medium transition-colors"
        >
          <FaPlus /> New Lead
        </button>
      </div>

      {errorMessage && (
        <div className="mb-6 bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-xl text-sm">
          {errorMessage}
        </div>
      )}

      <div className="flex flex-wrap gap-3 mb-6">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, phone, email..."
          className="bg-gray-900 border border-gray-800 rounded-xl px-4 py-2 text-sm text-white focus:border-[#00AEEF] focus:outline-none"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-gray-900 border border-gray-800 rounded-xl px-4 py-2 text-sm text-white focus:border-[#00AEEF] focus:outline-none"
        >
          <option value="">All Statuses</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>{st}</option>
          ))}
        </select>
        <button
          onClick={fetchData}
          className="bg-gray-800 hover:bg-gray-700 text-gray-200 px-4 py-2 rounded-xl text-sm font-medium transition-colors"
        >
          Apply
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {loading ? (
            <div className="text-gray-400">Loading leads...</div>
          ) : leads.length === 0 ? (
            <div className="bg-gray-900 border border-gray-800 rounded-2xl p-8 text-center text-gray-500">
              No leads matching your current filter.
            </div>
          ) : (
            leads.map((lead) => {
              const allowedNext = TRANSITIONS[lead.status] || [];
              return (
                <div
                  key={lead.id}
                  className={`bg-gray-900 border rounded-2xl p-5 transition-colors ${
                    selectedLead?.id === lead.id ? 'border-[#00AEEF]' : 'border-gray-800'
                  }`}
                >
                  <div className="flex flex-wrap justify-between items-start gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-bold text-white">{lead.name}</h3>
                        <span className="text-xs px-2 py-0.5 rounded bg-[#00AEEF]/10 text-[#00AEEF] font-medium">
                          {lead.status}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded bg-gray-800 text-gray-300">
                          Score: {lead.score}
                        </span>
                      </div>
                      <p className="text-sm text-gray-400 mt-1">
                        {lead.phone} {lead.email ? `• ${lead.email}` : ''} {lead.website_type ? `• ${lead.website_type}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {allowedNext.length > 0 && (
                        <select
                          aria-label={`Transition status for ${lead.name}`}
                          defaultValue=""
                          onChange={(e) => handleTransitionStatus(lead, e.target.value)}
                          className="bg-gray-950 border border-gray-800 rounded-lg px-2.5 py-1.5 text-xs text-gray-200"
                        >
                          <option value="" disabled>Move stage...</option>
                          {allowedNext.map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      )}
                      <button
                        onClick={() => openLeadInspector(lead)}
                        className="bg-gray-800 hover:bg-gray-700 text-white px-3 py-1.5 rounded-lg text-xs flex items-center gap-1"
                      >
                        <FaComments /> Details
                      </button>
                      <button
                        onClick={() => handleArchiveLead(lead)}
                        className="text-gray-400 hover:text-red-400 p-1.5"
                        title="Archive lead"
                      >
                        <FaArchive />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="space-y-6">
          <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
            <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
              <FaCalendarCheck className="text-cyan-400" /> Pending Follow-ups
            </h2>
            {followUps.length === 0 ? (
              <p className="text-sm text-gray-500">No pending follow-ups.</p>
            ) : (
              <div className="space-y-3">
                {followUps.map((item) => (
                  <div key={item.id} className="bg-gray-950 border border-gray-800 rounded-xl p-3 flex justify-between items-start gap-2">
                    <div>
                      <p className="text-sm font-medium text-white">{item.title}</p>
                      <p className="text-xs text-gray-400">Due: {new Date(item.due_at).toLocaleString()}</p>
                    </div>
                    <button
                      onClick={() => handleCompleteFollowUp(item.id)}
                      className="text-emerald-400 hover:text-emerald-300 p-1"
                      title="Mark completed"
                    >
                      <FaCheck />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selectedLead && (
            <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5 space-y-4">
              <h3 className="text-lg font-bold text-white">{selectedLead.name} — Timeline</h3>
              <form onSubmit={handleAddActivity} className="space-y-2">
                <div className="flex gap-2">
                  <select
                    value={activityForm.type}
                    onChange={(e) => setActivityForm({ ...activityForm, type: e.target.value })}
                    className="bg-gray-950 border border-gray-800 rounded-lg px-2 py-1.5 text-xs text-white"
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
                    className="flex-1 bg-gray-950 border border-gray-800 rounded-lg px-3 py-1.5 text-xs text-white"
                  />
                </div>
                <button type="submit" className="w-full bg-gray-800 hover:bg-gray-700 text-white py-1.5 rounded-lg text-xs font-medium">
                  Log Activity
                </button>
              </form>

              <form onSubmit={handleCreateFollowUp} className="space-y-2 pt-2 border-t border-gray-800">
                <input
                  required
                  value={followUpForm.title}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, title: e.target.value })}
                  placeholder="Schedule follow-up..."
                  className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-1.5 text-xs text-white"
                />
                <input
                  required
                  type="datetime-local"
                  value={followUpForm.due_at}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, due_at: e.target.value })}
                  className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-1.5 text-xs text-white"
                />
                <button type="submit" className="w-full bg-[#00AEEF] hover:bg-[#0095CC] text-white py-1.5 rounded-lg text-xs font-medium">
                  Add Follow-up
                </button>
              </form>

              <div className="space-y-2 pt-2 border-t border-gray-800 max-h-60 overflow-y-auto">
                {activities.map((act) => (
                  <div key={act.id} className="text-xs bg-gray-950 border border-gray-800 rounded-lg p-2.5">
                    <div className="flex justify-between text-gray-400 mb-1">
                      <span className="font-semibold text-[#00AEEF]">{act.type}</span>
                      <span>{new Date(act.created_at).toLocaleString()}</span>
                    </div>
                    <p className="text-gray-200">{act.summary}</p>
                    {act.details && <p className="text-gray-400 mt-1">{act.details}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateLead} className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md p-6 space-y-4">
            <h2 className="text-xl font-bold text-white">Create CRM Lead</h2>
            <input
              required
              placeholder="Full Name *"
              value={newLead.name}
              onChange={(e) => setNewLead({ ...newLead, name: e.target.value })}
              className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-2 text-sm text-white"
            />
            <input
              required
              placeholder="Phone *"
              value={newLead.phone}
              onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })}
              className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-2 text-sm text-white"
            />
            <input
              type="email"
              placeholder="Email (optional)"
              value={newLead.email}
              onChange={(e) => setNewLead({ ...newLead, email: e.target.value })}
              className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-2 text-sm text-white"
            />
            <input
              placeholder="Project / Website Type"
              value={newLead.website_type}
              onChange={(e) => setNewLead({ ...newLead, website_type: e.target.value })}
              className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-2 text-sm text-white"
            />
            <textarea
              placeholder="Notes"
              value={newLead.notes}
              onChange={(e) => setNewLead({ ...newLead, notes: e.target.value })}
              className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-2 text-sm text-white"
            />
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl text-sm text-gray-300 bg-gray-800 hover:bg-gray-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-sm text-white bg-[#00AEEF] hover:bg-[#0095CC] font-medium"
              >
                Save Lead
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default Leads;
