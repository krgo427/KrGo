import React, { useState, useEffect, useCallback } from 'react';
import { FaTrash, FaCheck, FaEnvelopeOpenText } from 'react-icons/fa';
import { api } from '../../utils/apiClient';
import { fetchWithCache, getCached, invalidateCache, setCached } from '../../utils/adminCache';
import {
  AdminEmptyState,
  AdminErrorBanner,
  AdminModal,
  AdminPageHeader,
  AdminSkeleton,
} from '../../components/admin/AdminUI';

const Requests = () => {
  const initialCached = getCached('/api/v1/requests', { status: 'unread', limit: 100 });
  const [requests, setRequests] = useState(initialCached?.data?.data || []);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [requestToDelete, setRequestToDelete] = useState(null);

  const fetchRequests = useCallback(async ({ force = false } = {}) => {
    if (!getCached('/api/v1/requests', { status: 'unread', limit: 100 })) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setErrorMessage('');
    try {
      const result = await fetchWithCache(
        '/api/v1/requests',
        { status: 'unread', limit: 100 },
        { force }
      );
      setRequests(result.data || []);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to load requests.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const handleAcceptRequest = async (req) => {
    if (req.status === 'read') return;

    const previousRequests = [...requests];
    const nextRequests = requests.filter((r) => r.id !== req.id);
    setRequests(nextRequests);
    setCached('/api/v1/requests', { status: 'unread', limit: 100 }, { data: nextRequests });
    setErrorMessage('');

    try {
      await api.post(`/api/v1/requests/${req.id}/accept`);
      invalidateCache(['/api/v1/clients', '/api/v1/dashboard']);
    } catch (error) {
      setRequests(previousRequests);
      setCached('/api/v1/requests', { status: 'unread', limit: 100 }, { data: previousRequests });
      setErrorMessage(error.message || 'Failed to accept request.');
    }
  };

  const executeDelete = async () => {
    if (!requestToDelete) return;

    const targetId = requestToDelete.id;
    const previousRequests = [...requests];
    const nextRequests = requests.filter((r) => r.id !== targetId);
    setRequests(nextRequests);
    setCached('/api/v1/requests', { status: 'unread', limit: 100 }, { data: nextRequests });
    setRequestToDelete(null);
    setErrorMessage('');

    try {
      await api.post(`/api/v1/requests/${targetId}/archive`);
      invalidateCache(['/api/v1/dashboard', '/api/v1/trash']);
    } catch (error) {
      setRequests(previousRequests);
      setCached('/api/v1/requests', { status: 'unread', limit: 100 }, { data: previousRequests });
      setErrorMessage(error.message || 'Failed to archive request.');
    }
  };

  return (
    <div>
      <AdminPageHeader
        title="Inbound Requests"
        subtitle="Review consultation submissions and convert qualified inquiries into client profiles."
        badge={
          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 tabular-nums">
            {requests.length} unread
          </span>
        }
        onRefresh={() => fetchRequests({ force: true })}
        refreshing={refreshing}
      />

      <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />

      {loading ? (
        <AdminSkeleton variant="cards" count={4} />
      ) : requests.length === 0 ? (
        <AdminEmptyState
          icon={<FaEnvelopeOpenText />}
          title="Inbox is all caught up"
          description="New consultation requests from the public website will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {requests.map((req) => (
            <div
              key={req.id}
              className={`rounded-2xl bg-slate-900/60 backdrop-blur-xl border ${
                req.status === 'read'
                  ? 'border-white/[0.06] opacity-70'
                  : 'border-[#00AEEF]/30 hover:border-[#00AEEF]/50'
              } p-6 transition-all shadow-[0_8px_30px_rgba(0,0,0,0.28)]`}
            >
              <div className="flex flex-col sm:flex-row justify-between items-start gap-4 mb-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-lg font-semibold text-white">{req.name}</h3>
                    {req.status !== 'read' && (
                      <span className="text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full bg-[#00AEEF]/15 text-[#00AEEF] border border-[#00AEEF]/25">
                        New
                      </span>
                    )}
                  </div>
                  <p className="text-[#00AEEF] text-xs mt-1">
                    {req.email} {req.phone && <span className="text-slate-400">• {req.phone}</span>}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    {new Date(req.created_at).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAcceptRequest(req)}
                    disabled={req.status === 'read'}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-all ${
                      req.status === 'read'
                        ? 'bg-white/[0.04] text-emerald-500 cursor-not-allowed opacity-50'
                        : 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 border border-emerald-500/25'
                    }`}
                    title={req.status === 'read' ? 'Accepted' : 'Accept & Add to Clients'}
                  >
                    <FaCheck className="text-[11px]" />
                    <span>{req.status === 'read' ? 'Accepted' : 'Accept to Clients'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRequestToDelete(req)}
                    className="p-2 bg-red-500/10 text-red-400 rounded-xl hover:bg-red-500/20 border border-red-500/15 transition-colors"
                    title="Move to Trash"
                  >
                    <FaTrash className="text-xs" />
                  </button>
                </div>
              </div>

              <div className="bg-slate-950/60 p-4 rounded-xl text-sm text-slate-300 whitespace-pre-wrap border border-white/[0.06] leading-relaxed">
                {req.message}
              </div>
            </div>
          ))}
        </div>
      )}

      <AdminModal open={Boolean(requestToDelete)} onClose={() => setRequestToDelete(null)}>
        <div className="p-6">
          <h2 className="text-lg font-semibold text-amber-400 mb-2">Move Request to Trash?</h2>
          <p className="text-slate-400 text-sm leading-relaxed mb-6">
            Move contact request from <strong className="text-white">{requestToDelete?.name}</strong> to Trash? You can restore it anytime from the Recycle Bin.
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setRequestToDelete(null)}
              className="px-4 py-2 rounded-xl text-sm text-slate-400 hover:text-white hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={executeDelete}
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors"
            >
              Move to Trash
            </button>
          </div>
        </div>
      </AdminModal>
    </div>
  );
};

export default Requests;
