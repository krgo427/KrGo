import React, { useState, useEffect, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  FaRobot,
  FaCheck,
  FaTimes,
  FaBook,
  FaEnvelope,
  FaPlus,
  FaTrash,
  FaCheckCircle,
} from 'react-icons/fa';
import { api } from '../../utils/apiClient';
import {
  AdminEmptyState,
  AdminErrorBanner,
  AdminPageHeader,
  AdminSkeleton,
  inputClassName,
  labelClassName,
} from '../../components/admin/AdminUI';

const AiWorkspace = () => {
  const { authUser } = useOutletContext() || {};
  const [activeTab, setActiveTab] = useState('approvals');
  const [status, setStatus] = useState(null);
  const [approvals, setApprovals] = useState([]);
  const [knowledge, setKnowledge] = useState([]);
  const [defaultKnowledge, setDefaultKnowledge] = useState([]);
  const [emailSettings, setEmailSettings] = useState({
    configured: false,
    sender_name: authUser?.name || '',
    sender_email: authUser?.email || '',
    smtp_host: 'smtp.gmail.com',
    smtp_port: 587,
    smtp_secure: false,
  });
  const [appPassword, setAppPassword] = useState('');
  const [newDoc, setNewDoc] = useState({ title: '', category: 'services', content: '' });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [savingDoc, setSavingDoc] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const loadAll = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setErrorMessage('');

      try {
        const [statusRes, approvalsRes, knowledgeRes, emailRes] = await Promise.all([
          api.get('/api/v1/ai/status'),
          api.get('/api/v1/ai/approvals'),
          api.get('/api/v1/ai/knowledge'),
          api.get('/api/v1/profile/email-settings'),
        ]);
        setStatus(statusRes.data || null);
        setApprovals(approvalsRes.data || []);
        setKnowledge(knowledgeRes.data || []);
        setDefaultKnowledge(knowledgeRes.defaults || []);
        if (emailRes.data) {
          setEmailSettings({
            configured: emailRes.data.configured,
            sender_name: emailRes.data.sender_name || authUser?.name || '',
            sender_email: emailRes.data.sender_email || authUser?.email || '',
            smtp_host: emailRes.data.smtp_host || 'smtp.gmail.com',
            smtp_port: emailRes.data.smtp_port || 587,
            smtp_secure: Boolean(emailRes.data.smtp_secure),
          });
        }
      } catch (err) {
        setErrorMessage(err.message || 'Failed to load AI workspace.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [authUser?.email, authUser?.name]
  );

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleApprove = async (id) => {
    setBusyId(id);
    setErrorMessage('');
    setNotice('');
    try {
      const res = await api.post(`/api/v1/ai/approvals/${id}/approve`);
      setApprovals((prev) => prev.map((a) => (a.id === id ? res.data : a)));
      setNotice('Email approved and sent from your configured sender account.');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to approve & send.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id) => {
    setBusyId(id);
    setErrorMessage('');
    try {
      const res = await api.post(`/api/v1/ai/approvals/${id}/reject`);
      setApprovals((prev) => prev.map((a) => (a.id === id ? res.data : a)));
    } catch (err) {
      setErrorMessage(err.message || 'Failed to reject request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddDoc = async (e) => {
    e.preventDefault();
    setSavingDoc(true);
    setErrorMessage('');
    try {
      const res = await api.post('/api/v1/ai/knowledge', newDoc);
      setKnowledge((prev) => [res.data, ...prev]);
      setNewDoc({ title: '', category: 'services', content: '' });
      setNotice('Knowledge document added to RAG context.');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to add knowledge document.');
    } finally {
      setSavingDoc(false);
    }
  };

  const handleDeleteDoc = async (id) => {
    setErrorMessage('');
    try {
      await api.delete(`/api/v1/ai/knowledge/${id}`);
      setKnowledge((prev) => prev.filter((d) => d.id !== id));
    } catch (err) {
      setErrorMessage(err.message || 'Failed to delete document.');
    }
  };

  const handleSaveEmail = async (e) => {
    e.preventDefault();
    setSavingEmail(true);
    setErrorMessage('');
    setNotice('');
    try {
      const res = await api.put('/api/v1/profile/email-settings', {
        ...emailSettings,
        smtp_port: Number(emailSettings.smtp_port) || 587,
        app_password: appPassword,
      });
      setEmailSettings((prev) => ({ ...prev, configured: res.data?.configured ?? true }));
      setAppPassword('');
      setNotice('Your personal sender email credentials were encrypted and saved.');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save sender email settings.');
    } finally {
      setSavingEmail(false);
    }
  };

  const pendingCount = approvals.filter((a) => a.status === 'PENDING').length;

  return (
    <div>
      <AdminPageHeader
        title="AI & Email Workspace"
        subtitle="Approve AI-drafted outreach, manage KrGo's RAG knowledge base, and configure your personal sender email."
        badge={
          status && (
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded text-xs font-medium ${
                  status.gemini_configured
                    ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/60'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                Gemini: {status.gemini_configured ? status.gemini_model : 'Not set'}
              </span>
              <span
                className={`px-2 py-0.5 rounded text-xs font-medium ${
                  status.groq_configured
                    ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/60'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                Groq: {status.groq_configured ? status.groq_model : 'Not set'}
              </span>
            </div>
          )
        }
        onRefresh={() => loadAll({ silent: true })}
        refreshing={refreshing}
      />

      <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />

      {notice && (
        <div className="mb-5 bg-emerald-950/50 border border-emerald-800/70 text-emerald-300 px-4 py-2.5 rounded-lg text-sm flex items-center gap-2">
          <FaCheckCircle /> <span>{notice}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-lg bg-[#0d1320] border border-slate-800 mb-6">
        <button
          type="button"
          onClick={() => setActiveTab('approvals')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded text-xs font-medium transition-colors ${
            activeTab === 'approvals'
              ? 'bg-[#00AEEF] text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <FaRobot /> Approval Queue ({pendingCount})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('knowledge')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded text-xs font-medium transition-colors ${
            activeTab === 'knowledge'
              ? 'bg-[#00AEEF] text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <FaBook /> KrGo Knowledge (RAG)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('email')}
          className={`flex items-center gap-2 px-3.5 py-2 rounded text-xs font-medium transition-colors ${
            activeTab === 'email'
              ? 'bg-[#00AEEF] text-slate-950 font-semibold'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <FaEnvelope /> My Sender Email {emailSettings.configured ? '✓' : ''}
        </button>
      </div>

      {loading ? (
        <AdminSkeleton variant="cards" count={3} />
      ) : (
        <>
          {activeTab === 'approvals' && (
            <div className="space-y-4">
              {approvals.length === 0 ? (
                <AdminEmptyState
                  icon={<FaRobot />}
                  title="No AI approval requests yet"
                  description="Draft an email inside any Lead Detail page and click Queue for Approval to review and send it here."
                />
              ) : (
                approvals.map((item) => {
                  const preview = item.payloadPreview || {};
                  const isPending = item.status === 'PENDING';
                  return (
                    <div
                      key={item.id}
                      className="rounded-lg bg-[#0d1320] border border-slate-800 p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-white">
                              {item.actionSummary}
                            </span>
                            <span
                              className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded font-semibold ${
                                item.status === 'APPROVED'
                                  ? 'bg-emerald-950/70 text-emerald-300'
                                  : item.status === 'REJECTED'
                                    ? 'bg-red-950/70 text-red-300'
                                    : 'bg-amber-950/70 text-amber-300'
                              }`}
                            >
                              {item.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1 tabular-nums">
                            Created: {new Date(item.createdAt).toLocaleString()}
                          </p>
                        </div>

                        {isPending && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => handleApprove(item.id)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-600 text-slate-950 disabled:opacity-50"
                            >
                              <FaCheck /> {busyId === item.id ? 'Sending...' : 'Approve & Send'}
                            </button>
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => handleReject(item.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-950/50 hover:bg-red-900/50 text-red-300 border border-red-800/60"
                            >
                              <FaTimes /> Reject
                            </button>
                          </div>
                        )}
                      </div>

                      {preview.body && (
                        <div className="bg-[#080c15] border border-slate-800 rounded p-3.5 text-xs space-y-1.5">
                          <div className="text-slate-400">
                            <strong className="text-slate-200">To:</strong> {preview.to}
                          </div>
                          <div className="text-slate-400">
                            <strong className="text-slate-200">Subject:</strong> {preview.subject}
                          </div>
                          <div className="pt-2 border-t border-slate-800/80 text-slate-300 whitespace-pre-wrap leading-relaxed">
                            {preview.body}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'knowledge' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form
                onSubmit={handleAddDoc}
                className="rounded-lg bg-[#0d1320] border border-slate-800 p-5 space-y-4 h-fit"
              >
                <h2 className="text-sm font-semibold text-white">Add RAG Knowledge</h2>
                <p className="text-xs text-slate-400">
                  Teach the AI about KrGo services, pricing style, case studies, and communication tone.
                </p>
                <div>
                  <label className={labelClassName}>Title *</label>
                  <input
                    required
                    value={newDoc.title}
                    onChange={(e) => setNewDoc({ ...newDoc, title: e.target.value })}
                    placeholder="e.g., School ERP Package"
                    className={inputClassName}
                  />
                </div>
                <div>
                  <label className={labelClassName}>Category</label>
                  <select
                    value={newDoc.category}
                    onChange={(e) => setNewDoc({ ...newDoc, category: e.target.value })}
                    className={inputClassName}
                  >
                    <option value="services">Services</option>
                    <option value="case_study">Case Study</option>
                    <option value="pricing">Pricing / Packages</option>
                    <option value="tone">Tone &amp; Guidelines</option>
                  </select>
                </div>
                <div>
                  <label className={labelClassName}>Content *</label>
                  <textarea
                    required
                    rows={5}
                    value={newDoc.content}
                    onChange={(e) => setNewDoc({ ...newDoc, content: e.target.value })}
                    placeholder="Describe what KrGo offers, deliverables, timeline, or pitch points..."
                    className={`${inputClassName} resize-y`}
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingDoc}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold bg-[#00AEEF] hover:bg-[#0099D6] text-slate-950 disabled:opacity-50"
                >
                  <FaPlus /> {savingDoc ? 'Saving...' : 'Add Knowledge'}
                </button>
              </form>

              <div className="lg:col-span-2 space-y-3">
                {knowledge.length > 0 ? (
                  knowledge.map((doc) => (
                    <div
                      key={doc.id}
                      className="rounded-lg bg-[#0d1320] border border-slate-800 p-4 flex justify-between items-start gap-4"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-white">{doc.title}</h3>
                          <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                            {doc.category}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1.5 whitespace-pre-wrap leading-relaxed">
                          {doc.content}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteDoc(doc.id)}
                        className="p-1.5 text-slate-400 hover:text-red-400 rounded hover:bg-red-950/50"
                        title="Delete"
                      >
                        <FaTrash className="text-xs" />
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-400">
                      Using built-in KrGo defaults below. Add your own documents on the left to customize:
                    </p>
                    {defaultKnowledge.map((doc) => (
                      <div
                        key={doc.title}
                        className="rounded-lg bg-[#0d1320] border border-slate-800 p-4"
                      >
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-white">{doc.title}</h3>
                          <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                            default • {doc.category}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1.5">{doc.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'email' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form
                onSubmit={handleSaveEmail}
                className="rounded-lg bg-[#0d1320] border border-slate-800 p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Your Personal Sender Email</h2>
                  <span
                    className={`text-xs px-2 py-0.5 rounded ${
                      emailSettings.configured
                        ? 'bg-emerald-950/70 text-emerald-300'
                        : 'bg-amber-950/70 text-amber-300'
                    }`}
                  >
                    {emailSettings.configured ? 'Configured' : 'Not configured'}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Approved lead emails will be sent directly from this account (never from krgo427@gmail.com). Your App Password is encrypted with AES-256-GCM.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClassName}>Display Name</label>
                    <input
                      value={emailSettings.sender_name}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, sender_name: e.target.value })
                      }
                      placeholder="Krishna Pandey"
                      className={inputClassName}
                    />
                  </div>
                  <div>
                    <label className={labelClassName}>Your Gmail / Email *</label>
                    <input
                      type="email"
                      required
                      value={emailSettings.sender_email}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, sender_email: e.target.value })
                      }
                      placeholder="krishnapandey772@gmail.com"
                      className={inputClassName}
                    />
                  </div>
                </div>

                <div>
                  <label className={labelClassName}>
                    Gmail App Password * {emailSettings.configured ? '(enter to update)' : ''}
                  </label>
                  <input
                    type="password"
                    required
                    value={appPassword}
                    onChange={(e) => setAppPassword(e.target.value)}
                    placeholder="16-character Gmail App Password"
                    className={inputClassName}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className={labelClassName}>SMTP Host</label>
                    <input
                      value={emailSettings.smtp_host}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, smtp_host: e.target.value })
                      }
                      className={inputClassName}
                    />
                  </div>
                  <div>
                    <label className={labelClassName}>SMTP Port</label>
                    <input
                      type="number"
                      value={emailSettings.smtp_port}
                      onChange={(e) =>
                        setEmailSettings({ ...emailSettings, smtp_port: e.target.value })
                      }
                      className={inputClassName}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingEmail}
                  className="px-5 py-2 rounded-lg text-xs font-semibold bg-[#00AEEF] hover:bg-[#0099D6] text-slate-950 disabled:opacity-50"
                >
                  {savingEmail ? 'Saving...' : 'Save Sender Credentials'}
                </button>
              </form>

              <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-6 space-y-3 h-fit">
                <h3 className="text-sm font-semibold text-white">How to get a Gmail App Password</h3>
                <ol className="text-xs text-slate-400 space-y-2 list-decimal list-inside leading-relaxed">
                  <li>Open your Google Account → <strong className="text-slate-200">Security</strong>.</li>
                  <li>Make sure <strong className="text-slate-200">2-Step Verification</strong> is turned on.</li>
                  <li>Search for <strong className="text-slate-200">App passwords</strong> in the top search bar.</li>
                  <li>Create one named <strong className="text-slate-200">KrGo Admin</strong>, copy the 16-character password, and paste it here.</li>
                </ol>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default AiWorkspace;
