import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  FaArrowLeft,
  FaArchive,
  FaCheck,
  FaCalendarCheck,
  FaInfoCircle,
  FaRobot,
  FaCopy,
  FaPaperPlane,
} from 'react-icons/fa';
import { api } from '../../utils/apiClient';
import { fetchWithCache, getCached, invalidateCache } from '../../utils/adminCache';
import {
  AdminErrorBanner,
  AdminPageHeader,
  AdminSkeleton,
  inputClassName,
  labelClassName,
} from '../../components/admin/AdminUI';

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

function getScoreBreakdown(lead) {
  const meta = lead?.metadata?.score_breakdown;
  const phoneDigits = (lead?.phone || '').replace(/\D/g, '').length;
  const hasValidPhone = phoneDigits >= 10;
  const hasEmail = Boolean(lead?.email && lead.email.includes('@'));
  const hasWebsiteType = Boolean(lead?.website_type && lead.website_type.trim().length > 0);
  const hasSchedule = Boolean(lead?.call_date && lead?.call_time);
  const notesLen = (lead?.notes || '').trim().length;

  const baseScore = meta?.baseScore ?? 15;
  const phonePts = hasValidPhone ? 20 : 0;
  const emailPts = hasEmail ? 15 : 0;
  const contactAvailability = meta?.contactAvailability ?? phonePts + emailPts;
  const websiteServiceFit = meta?.websiteServiceFit ?? (hasWebsiteType ? 15 : 0);
  const scheduleIntent = meta?.scheduleIntent ?? (hasSchedule ? 15 : 0);
  const inquiryClarity =
    meta?.inquiryClarity ?? (notesLen >= 40 ? 20 : notesLen >= 15 ? 12 : 0);
  const boundedModifier = meta?.boundedModifier ?? 0;

  return [
    { label: 'Base Lead Score', points: baseScore, detail: 'Every captured lead starts at 15 pts' },
    {
      label: 'Phone Number',
      points: phonePts,
      detail: hasValidPhone ? 'Valid 10+ digit phone provided' : 'Missing or <10 digits (0 pts)',
    },
    {
      label: 'Email Address',
      points: emailPts,
      detail: hasEmail ? `Valid email (${lead.email})` : 'No valid email provided (0 pts)',
    },
    {
      label: 'Project / Website Type',
      points: websiteServiceFit,
      detail: hasWebsiteType ? `Specified: ${lead.website_type}` : 'Not specified (0 pts)',
    },
    {
      label: 'Call Schedule Intent',
      points: scheduleIntent,
      detail: hasSchedule ? `${lead.call_date} at ${lead.call_time}` : 'No preferred call slot (0 pts)',
    },
    {
      label: 'Inquiry Clarity',
      points: inquiryClarity,
      detail:
        inquiryClarity >= 20
          ? 'Detailed message/notes (40+ chars)'
          : inquiryClarity > 0
            ? 'Brief message/notes (15–39 chars)'
            : 'Short or empty notes (0 pts)',
    },
    ...(boundedModifier !== 0
      ? [{ label: 'Adjustment', points: boundedModifier, detail: 'Manual / intelligence modifier' }]
      : []),
    ...(meta && contactAvailability !== phonePts + emailPts
      ? [{ label: 'Contact Bonus', points: contactAvailability - (phonePts + emailPts), detail: 'Recorded contact score' }]
      : []),
  ];
}

const LeadDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const cachedLeads = getCached('/api/v1/leads', { limit: 100 })?.data?.data || [];
  const cachedFollowUps =
    getCached('/api/v1/follow-ups', { status: 'PENDING', limit: 50 })?.data?.data || [];

  const [lead, setLead] = useState(
    cachedLeads.find((l) => String(l.id) === String(id)) || null
  );
  const [activities, setActivities] = useState([]);
  const [followUps, setFollowUps] = useState(
    cachedFollowUps.filter((f) => String(f.lead_id) === String(id))
  );
  const [loading, setLoading] = useState(!lead);
  const [transitioning, setTransitioning] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [activityForm, setActivityForm] = useState({ type: 'NOTE', summary: '', details: '' });
  const [followUpForm, setFollowUpForm] = useState({ title: '', notes: '', due_at: '' });

  // Phase 3 AI Assistant state
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [aiAnalysis, setAiAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [draftChannel, setDraftChannel] = useState('EMAIL');
  const [draftGoal, setDraftGoal] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [queuingEmail, setQueuingEmail] = useState(false);
  const [aiNotice, setAiNotice] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      if (!lead) setLoading(true);
      try {
        const [leadsRes, actRes, fuRes] = await Promise.all([
          fetchWithCache('/api/v1/leads', { limit: 100 }),
          api.get(`/api/v1/leads/${id}/activities`),
          fetchWithCache('/api/v1/follow-ups', { status: 'PENDING', limit: 50 }),
        ]);
        if (!active) return;

        const found = (leadsRes?.data || []).find((l) => String(l.id) === String(id));
        if (found) {
          setLead(found);
        } else {
          setErrorMessage('Lead not found.');
        }
        setActivities(actRes?.data || []);
        setFollowUps((fuRes?.data || []).filter((f) => String(f.lead_id) === String(id)));
      } catch (err) {
        if (active) setErrorMessage(err.message || 'Failed to load lead details.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const scoreReasons = useMemo(() => (lead ? getScoreBreakdown(lead) : []), [lead]);

  const handleTransition = async (nextStatus) => {
    if (!lead || !nextStatus || nextStatus === lead.status) return;
    setTransitioning(true);
    setErrorMessage('');
    try {
      const res = await api.post(`/api/v1/leads/${lead.id}/status`, { status: nextStatus });
      setLead(res.data);
      invalidateCache(['/api/v1/leads']);
      const actRes = await api.get(`/api/v1/leads/${lead.id}/activities`);
      setActivities(actRes.data || []);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update lead stage.');
    } finally {
      setTransitioning(false);
    }
  };

  const handleArchive = async () => {
    if (!lead) return;
    setErrorMessage('');
    try {
      await api.post(`/api/v1/leads/${lead.id}/archive`);
      invalidateCache(['/api/v1/leads', '/api/v1/dashboard']);
      navigate('/admin/leads');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to archive lead.');
    }
  };

  const handleAddActivity = async (e) => {
    e.preventDefault();
    if (!lead) return;
    setErrorMessage('');
    try {
      const res = await api.post(`/api/v1/leads/${lead.id}/activities`, activityForm);
      setActivities((prev) => [res.data, ...prev]);
      setActivityForm({ type: 'NOTE', summary: '', details: '' });
    } catch (err) {
      setErrorMessage(err.message || 'Failed to log activity.');
    }
  };

  const handleCreateFollowUp = async (e) => {
    e.preventDefault();
    if (!lead || !followUpForm.title || !followUpForm.due_at) return;
    setErrorMessage('');
    try {
      const isoDue = new Date(followUpForm.due_at).toISOString();
      const res = await api.post('/api/v1/follow-ups', {
        lead_id: lead.id,
        title: followUpForm.title,
        notes: followUpForm.notes || null,
        due_at: isoDue,
      });
      setFollowUps((prev) => [...prev, res.data]);
      setFollowUpForm({ title: '', notes: '', due_at: '' });
      invalidateCache(['/api/v1/follow-ups', '/api/v1/dashboard']);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to schedule follow-up.');
    }
  };

  const handleCompleteFollowUp = async (followUpId) => {
    setErrorMessage('');
    try {
      await api.patch(`/api/v1/follow-ups/${followUpId}`, { status: 'COMPLETED' });
      setFollowUps((prev) => prev.filter((item) => item.id !== followUpId));
      invalidateCache(['/api/v1/follow-ups', '/api/v1/dashboard']);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to complete follow-up.');
    }
  };

  const handleAnalyzeLead = async (e) => {
    e.preventDefault();
    if (!lead) return;
    setAnalyzing(true);
    setErrorMessage('');
    setAiNotice('');
    try {
      const res = await api.post(`/api/v1/ai/leads/${lead.id}/analyze`, {
        websiteUrl: websiteUrl.trim() || undefined,
      });
      setAiAnalysis(res.data);
    } catch (err) {
      setErrorMessage(err.message || 'AI analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDraftOutreach = async (e) => {
    e.preventDefault();
    if (!lead) return;
    setDrafting(true);
    setErrorMessage('');
    setAiNotice('');
    try {
      const res = await api.post(`/api/v1/ai/leads/${lead.id}/draft-outreach`, {
        channel: draftChannel,
        goal: draftGoal.trim() || undefined,
      });
      setDraftSubject(res.data?.subject || '');
      setDraftBody(res.data?.body || '');
      setAiNotice(`Draft generated via ${res.data?.provider || 'AI'} (${res.data?.model || ''}).`);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to generate AI draft.');
    } finally {
      setDrafting(false);
    }
  };

  const handleCopyDraft = async () => {
    const text = draftChannel === 'EMAIL' && draftSubject ? `Subject: ${draftSubject}\n\n${draftBody}` : draftBody;
    await navigator.clipboard?.writeText(text);
    setAiNotice('Draft copied to clipboard.');
  };

  const handleQueueEmail = async () => {
    if (!lead?.email) {
      setErrorMessage('This lead does not have an email address.');
      return;
    }
    setQueuingEmail(true);
    setErrorMessage('');
    setAiNotice('');
    try {
      await api.post(`/api/v1/ai/leads/${lead.id}/queue-email`, {
        to: lead.email,
        subject: draftSubject || `Following up — ${lead.name}`,
        body: draftBody,
      });
      setAiNotice('Email queued in AI & Email -> Approval Queue. Approve & Send from there.');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to queue email.');
    } finally {
      setQueuingEmail(false);
    }
  };

  if (loading) return <AdminSkeleton variant="cards" count={3} />;
  if (!lead) {
    return (
      <div>
        <Link to="/admin/leads" className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-white mb-4">
          <FaArrowLeft /> Back to Leads
        </Link>
        <AdminErrorBanner message={errorMessage || 'Lead not found.'} />
      </div>
    );
  }

  const allowedNext = TRANSITIONS[lead.status] || [];

  return (
    <div>
      <div className="mb-4">
        <Link
          to="/admin/leads"
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-white transition-colors"
        >
          <FaArrowLeft /> Back to Leads &amp; Follow-ups
        </Link>
      </div>

      <AdminPageHeader
        title={lead.name}
        subtitle={[lead.phone, lead.email, lead.website_type].filter(Boolean).join(' • ')}
        badge={
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded text-xs font-medium bg-[#00AEEF]/15 text-[#00AEEF] border border-[#00AEEF]/25">
              {lead.status}
            </span>
            <span className="px-2.5 py-0.5 rounded text-xs font-medium bg-slate-800 text-slate-200 tabular-nums">
              Score: {lead.score} / 100
            </span>
          </div>
        }
        actions={
          <button
            type="button"
            onClick={handleArchive}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-950/50 hover:bg-red-900/50 text-red-300 border border-red-800/60"
          >
            <FaArchive className="text-[11px]" /> Archive Lead
          </button>
        }
      />

      <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left/Main Column: Stage Controls, Details, Activity Timeline */}
        <div className="lg:col-span-2 space-y-6">
          {/* Stage Transition Buttons */}
          <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-5">
            <h2 className="text-sm font-semibold text-white mb-1">Pipeline Stage</h2>
            <p className="text-xs text-slate-400 mb-3">
              Current stage is <strong className="text-white">{lead.status}</strong>. Select the next stage below:
            </p>
            {allowedNext.length === 0 ? (
              <p className="text-xs text-slate-500">No further transitions available from this stage.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {allowedNext.map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={transitioning}
                    onClick={() => handleTransition(st)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#080c15] hover:bg-[#00AEEF] text-slate-200 hover:text-slate-950 border border-slate-700 hover:border-[#00AEEF] transition-colors disabled:opacity-50"
                  >
                    Move to {st}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Lead Details & Notes */}
          <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Lead Information</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="bg-[#080c15] border border-slate-800 rounded p-3">
                <span className="text-slate-500 block">Phone</span>
                <span className="text-slate-200 font-medium">{lead.phone || '—'}</span>
              </div>
              <div className="bg-[#080c15] border border-slate-800 rounded p-3">
                <span className="text-slate-500 block">Email</span>
                <span className="text-slate-200 font-medium">{lead.email || '—'}</span>
              </div>
              <div className="bg-[#080c15] border border-slate-800 rounded p-3">
                <span className="text-slate-500 block">Project / Website Type</span>
                <span className="text-slate-200 font-medium">{lead.website_type || '—'}</span>
              </div>
              <div className="bg-[#080c15] border border-slate-800 rounded p-3">
                <span className="text-slate-500 block">Preferred Call Slot</span>
                <span className="text-slate-200 font-medium">
                  {lead.call_date ? `${lead.call_date} ${lead.call_time || ''}` : 'Not specified'}
                </span>
              </div>
            </div>
            {lead.notes && (
              <div className="bg-[#080c15] border border-slate-800 rounded p-3 text-xs text-slate-300 whitespace-pre-wrap">
                <span className="text-slate-500 block mb-1">Notes / Message</span>
                {lead.notes}
              </div>
            )}
          </div>

          {/* AI Assistant: Research + Outreach Drafter */}
          <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <FaRobot className="text-[#00AEEF]" /> KrGo AI Assistant
              </h2>
              <Link to="/admin/ai" className="text-xs text-[#00AEEF] hover:underline">
                Approval Queue &amp; Sender Settings →
              </Link>
            </div>

            {aiNotice && (
              <div className="bg-emerald-950/50 border border-emerald-800/70 text-emerald-300 px-3 py-2 rounded text-xs">
                {aiNotice}
              </div>
            )}

            {/* 1. Analyze Lead / Website */}
            <form onSubmit={handleAnalyzeLead} className="space-y-2.5">
              <label className={labelClassName}>1. Lead &amp; Website Research (optional URL)</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://client-website.com (optional)"
                  className="flex-1 bg-[#080c15] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00AEEF]"
                />
                <button
                  type="submit"
                  disabled={analyzing}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white disabled:opacity-50"
                >
                  {analyzing ? 'Analyzing...' : 'Analyze Lead'}
                </button>
              </div>
            </form>

            {aiAnalysis?.analysis && (
              <div className="bg-[#080c15] border border-slate-800 rounded-lg p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">AI Research Brief</span>
                  <span className="text-[11px] text-slate-400">
                    Suggested Score:{' '}
                    <strong className="text-[#00AEEF]">
                      {aiAnalysis.analysis.suggested_score}/100
                    </strong>{' '}
                    ({aiAnalysis.provider})
                  </span>
                </div>
                <p className="text-slate-300 leading-relaxed">{aiAnalysis.analysis.business_summary}</p>
                {aiAnalysis.analysis.website_gaps?.length > 0 && (
                  <div>
                    <span className="text-slate-400 font-medium block mb-1">Gaps / Opportunities:</span>
                    <ul className="list-disc list-inside text-slate-300 space-y-0.5">
                      {aiAnalysis.analysis.website_gaps.map((g, i) => (
                        <li key={i}>{g}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-800/80">
                  <span className="text-slate-400 font-medium">Recommended Pitch: </span>
                  <span className="text-slate-200">{aiAnalysis.analysis.recommended_pitch}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium">Next Step: </span>
                  <span className="text-emerald-300">{aiAnalysis.analysis.next_step}</span>
                </div>
              </div>
            )}

            {/* 2. Draft Outreach */}
            <form onSubmit={handleDraftOutreach} className="space-y-2.5 pt-3 border-t border-slate-800">
              <label className={labelClassName}>2. Draft Follow-up (Written as You — KrGo Team)</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={draftChannel}
                  onChange={(e) => setDraftChannel(e.target.value)}
                  className="bg-[#080c15] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="EMAIL">Email</option>
                  <option value="WHATSAPP">WhatsApp</option>
                </select>
                <input
                  value={draftGoal}
                  onChange={(e) => setDraftGoal(e.target.value)}
                  placeholder="Optional goal (e.g., share proposal & book 15-min call)..."
                  className="flex-1 bg-[#080c15] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00AEEF]"
                />
                <button
                  type="submit"
                  disabled={drafting}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#00AEEF] hover:bg-[#0099D6] text-slate-950 disabled:opacity-50"
                >
                  {drafting ? 'Drafting...' : 'Generate Draft'}
                </button>
              </div>
            </form>

            {(draftBody || draftSubject) && (
              <div className="space-y-2.5 bg-[#080c15] border border-slate-800 rounded-lg p-4">
                {draftChannel === 'EMAIL' && (
                  <div>
                    <label className={labelClassName}>Subject</label>
                    <input
                      value={draftSubject}
                      onChange={(e) => setDraftSubject(e.target.value)}
                      className={inputClassName}
                    />
                  </div>
                )}
                <div>
                  <label className={labelClassName}>Message</label>
                  <textarea
                    rows={6}
                    value={draftBody}
                    onChange={(e) => setDraftBody(e.target.value)}
                    className={`${inputClassName} resize-y`}
                  />
                </div>
                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyDraft}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200"
                  >
                    <FaCopy /> Copy
                  </button>
                  {draftChannel === 'EMAIL' && (
                    <button
                      type="button"
                      disabled={queuingEmail}
                      onClick={handleQueueEmail}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-600 text-slate-950 disabled:opacity-50"
                    >
                      <FaPaperPlane /> {queuingEmail ? 'Queuing...' : 'Queue Email for Approval'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Activity Log */}
          <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Activity Timeline</h2>
            <form onSubmit={handleAddActivity} className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <select
                  value={activityForm.type}
                  onChange={(e) => setActivityForm({ ...activityForm, type: e.target.value })}
                  className="bg-[#080c15] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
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
                  placeholder="Write a call summary or note..."
                  className="flex-1 bg-[#080c15] border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#00AEEF]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#00AEEF] hover:bg-[#0099D6] text-slate-950"
                >
                  Log Activity
                </button>
              </div>
            </form>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              {activities.length === 0 ? (
                <p className="text-xs text-slate-500">No activities recorded yet.</p>
              ) : (
                activities.map((act) => (
                  <div
                    key={act.id}
                    className="text-xs bg-[#080c15] border border-slate-800 rounded-lg p-3"
                  >
                    <div className="flex justify-between text-slate-400 mb-1">
                      <span className="font-semibold text-[#00AEEF]">{act.type}</span>
                      <span className="tabular-nums">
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
        </div>

        {/* Right Column: Score Reasoning + Follow-ups */}
        <div className="space-y-6">
          <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <FaInfoCircle className="text-[#00AEEF]" /> Why Score is {lead.score}
              </h2>
              <span className="text-xs font-semibold text-[#00AEEF] tabular-nums">
                {lead.score} / 100
              </span>
            </div>
            <div className="space-y-2">
              {scoreReasons.map((item) => (
                <div
                  key={item.label}
                  className="bg-[#080c15] border border-slate-800 rounded px-3 py-2 flex items-start justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="text-slate-200 font-medium">{item.label}</div>
                    <div className="text-[11px] text-slate-500">{item.detail}</div>
                  </div>
                  <span
                    className={`font-semibold tabular-nums ${
                      item.points > 0 ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {item.points > 0 ? `+${item.points}` : '0'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <FaCalendarCheck className="text-cyan-400" /> Follow-ups
            </h2>

            <form onSubmit={handleCreateFollowUp} className="space-y-2.5">
              <div>
                <label className={labelClassName}>Task Title</label>
                <input
                  required
                  value={followUpForm.title}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, title: e.target.value })}
                  placeholder="Call back regarding proposal..."
                  className={inputClassName}
                />
              </div>
              <div>
                <label className={labelClassName}>Next Action / Context (optional)</label>
                <textarea
                  rows={2}
                  value={followUpForm.notes}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, notes: e.target.value })}
                  placeholder="What was discussed & what needs to happen next..."
                  className={`${inputClassName} resize-none`}
                />
              </div>
              <div>
                <label className={labelClassName}>Due Date &amp; Time</label>
                <input
                  required
                  type="datetime-local"
                  value={followUpForm.due_at}
                  onChange={(e) => setFollowUpForm({ ...followUpForm, due_at: e.target.value })}
                  className={inputClassName}
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 rounded-lg text-xs font-semibold bg-[#00AEEF] hover:bg-[#0099D6] text-slate-950"
              >
                Schedule Follow-up
              </button>
            </form>

            <div className="space-y-2 pt-3 border-t border-slate-800">
              {followUps.length === 0 ? (
                <p className="text-xs text-slate-500">No pending follow-ups for this lead.</p>
              ) : (
                followUps.map((item) => (
                  <div
                    key={item.id}
                    className="bg-[#080c15] border border-slate-800 rounded p-3 flex justify-between items-start gap-2"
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
                      className="text-emerald-400 hover:text-emerald-300 p-1"
                      title="Mark completed"
                    >
                      <FaCheck className="text-xs" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LeadDetail;
