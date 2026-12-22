import React, { useState, useEffect, useCallback } from 'react';
import { FaTrash, FaUndo, FaShieldAlt, FaLock } from 'react-icons/fa';
import { api } from '../../utils/apiClient';
import { fetchWithCache, getCached, invalidateCache } from '../../utils/adminCache';
import {
  AdminEmptyState,
  AdminErrorBanner,
  AdminModal,
  AdminPageHeader,
  AdminSkeleton,
} from '../../components/admin/AdminUI';

const Trash = () => {
  const initialCached = getCached('/api/v1/trash');
  const [activeSubTab, setActiveSubTab] = useState('requests');
  const [deletedRequests, setDeletedRequests] = useState(initialCached?.data?.data?.requests || []);
  const [deletedClients, setDeletedClients] = useState(initialCached?.data?.data?.clients || []);
  const [deletedInvoices, setDeletedInvoices] = useState(initialCached?.data?.data?.invoices || []);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [itemToPurge, setItemToPurge] = useState(null);

  const fetchTrashData = useCallback(async ({ force = false } = {}) => {
    if (!getCached('/api/v1/trash')) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setErrorMessage('');
    try {
      const res = await fetchWithCache('/api/v1/trash', undefined, { force });
      setDeletedRequests(res.data?.requests || []);
      setDeletedClients(res.data?.clients || []);
      setDeletedInvoices(res.data?.invoices || []);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to load archived records.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchTrashData();
  }, [fetchTrashData]);

  const handleRestore = async (type, item) => {
    setErrorMessage('');
    try {
      await api.post(`/api/v1/trash/${type}/${item.id}/restore`);
      if (type === 'request') setDeletedRequests((prev) => prev.filter((r) => r.id !== item.id));
      if (type === 'client') setDeletedClients((prev) => prev.filter((c) => c.id !== item.id));
      if (type === 'invoice') setDeletedInvoices((prev) => prev.filter((i) => i.id !== item.id));
      invalidateCache([
        '/api/v1/trash',
        '/api/v1/dashboard',
        type === 'request' ? '/api/v1/requests' : type === 'client' ? '/api/v1/clients' : '/api/v1/invoices',
      ]);
    } catch (error) {
      setErrorMessage(error.message || `Failed to restore ${type}.`);
    }
  };

  const executePermanentDelete = async (e) => {
    e.preventDefault();
    if (!itemToPurge) return;
    const { type, item } = itemToPurge;
    setErrorMessage('');

    try {
      await api.delete(`/api/v1/trash/${type}/${item.id}`);
      if (type === 'request') setDeletedRequests((prev) => prev.filter((r) => r.id !== item.id));
      if (type === 'client') setDeletedClients((prev) => prev.filter((c) => c.id !== item.id));
      setItemToPurge(null);
      invalidateCache(['/api/v1/trash']);
    } catch (error) {
      setItemToPurge(null);
      setErrorMessage(error.message || 'Permanent deletion denied.');
    }
  };

  const tabs = [
    { key: 'requests', label: 'Contact Requests', count: deletedRequests.length },
    { key: 'clients', label: 'Clients', count: deletedClients.length },
    { key: 'invoices', label: 'Invoices', count: deletedInvoices.length },
  ];

  return (
    <div>
      <AdminPageHeader
        title="Recycle Bin"
        subtitle="Restore archived items back to active views. Permanent purge is owner-only and blocked for financial invoices."
        badge={
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20">
            <FaShieldAlt className="text-[10px]" /> Protected Storage
          </span>
        }
        onRefresh={() => fetchTrashData({ force: true })}
        refreshing={refreshing}
      />

      <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />

      <div className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-slate-900/70 border border-white/[0.08] mb-6">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveSubTab(tab.key)}
            className={`px-4 py-2 rounded-xl text-xs font-medium transition-all flex items-center gap-2 ${
              activeSubTab === tab.key
                ? 'bg-[#00AEEF] text-slate-950 font-semibold shadow-[0_0_16px_rgba(0,174,239,0.25)]'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                activeSubTab === tab.key ? 'bg-slate-950/20 text-slate-950' : 'bg-white/[0.06] text-slate-300'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {loading ? (
        <AdminSkeleton variant="table" count={4} />
      ) : (
        <div className="rounded-2xl bg-slate-900/60 backdrop-blur-xl border border-white/[0.08] overflow-hidden">
          {activeSubTab === 'requests' && (
            <div className="divide-y divide-white/[0.06]">
              {deletedRequests.length > 0 ? (
                deletedRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:bg-white/[0.03] transition-colors"
                  >
                    <div>
                      <h3 className="text-base font-medium text-white">{req.name}</h3>
                      <p className="text-xs text-[#00AEEF] mt-0.5">
                        {req.phone} {req.email && `• ${req.email}`}
                      </p>
                      <p className="text-xs text-slate-400 mt-1 line-clamp-1">{req.message}</p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleRestore('request', req)}
                        className="px-3.5 py-2 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 rounded-xl font-medium text-xs flex items-center gap-1.5 transition-all border border-emerald-500/25"
                      >
                        <FaUndo className="text-[11px]" /> Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setItemToPurge({ type: 'request', item: req });
                          setErrorMessage('');
                        }}
                        className="px-3.5 py-2 bg-red-500/10 text-red-300 hover:bg-red-500/20 rounded-xl font-medium text-xs flex items-center gap-1.5 transition-all border border-red-500/20"
                      >
                        <FaTrash className="text-[11px]" /> Purge
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-6">
                  <AdminEmptyState title="No trashed requests" description="Archived contact requests appear here." />
                </div>
              )}
            </div>
          )}

          {activeSubTab === 'clients' && (
            <div className="divide-y divide-white/[0.06]">
              {deletedClients.length > 0 ? (
                deletedClients.map((client) => (
                  <div
                    key={client.id}
                    className="p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:bg-white/[0.03] transition-colors"
                  >
                    <div>
                      <h3 className="text-base font-medium text-white">{client.name}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {client.company || 'Individual'} • {client.phone}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleRestore('client', client)}
                        className="px-3.5 py-2 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 rounded-xl font-medium text-xs flex items-center gap-1.5 transition-all border border-emerald-500/25"
                      >
                        <FaUndo className="text-[11px]" /> Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setItemToPurge({ type: 'client', item: client });
                          setErrorMessage('');
                        }}
                        className="px-3.5 py-2 bg-red-500/10 text-red-300 hover:bg-red-500/20 rounded-xl font-medium text-xs flex items-center gap-1.5 transition-all border border-red-500/20"
                      >
                        <FaTrash className="text-[11px]" /> Purge
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-6">
                  <AdminEmptyState title="No trashed clients" description="Archived client profiles appear here." />
                </div>
              )}
            </div>
          )}

          {activeSubTab === 'invoices' && (
            <div className="divide-y divide-white/[0.06]">
              {deletedInvoices.length > 0 ? (
                deletedInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:bg-white/[0.03] transition-colors"
                  >
                    <div>
                      <h3 className="text-base font-medium text-white font-mono">{inv.invoice_number}</h3>
                      <p className="text-xs text-slate-400 mt-0.5">Client: {inv.client_name}</p>
                      <p className="text-xs text-emerald-400 mt-1 tabular-nums">
                        Amount: {inv.currency} {inv.total_amount?.toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleRestore('invoice', inv)}
                        className="px-3.5 py-2 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 rounded-xl font-medium text-xs flex items-center gap-1.5 transition-all border border-emerald-500/25"
                      >
                        <FaUndo className="text-[11px]" /> Restore
                      </button>
                      <span
                        className="px-3 py-2 bg-white/[0.04] text-slate-400 rounded-xl text-xs flex items-center gap-1.5 border border-white/[0.06]"
                        title="Financial records cannot be permanently purged"
                      >
                        <FaLock className="text-[10px]" /> Immutable
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-6">
                  <AdminEmptyState title="No archived invoices" description="Archived financial invoices appear here." />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <AdminModal open={Boolean(itemToPurge)} onClose={() => setItemToPurge(null)}>
        <form onSubmit={executePermanentDelete} className="p-6">
          <h2 className="text-lg font-semibold text-red-400 mb-2">Permanently Delete Record?</h2>
          <p className="text-slate-400 text-sm leading-relaxed mb-6">
            This action cannot be undone. Only account owners can permanently purge archived{' '}
            <strong className="text-white">{itemToPurge?.type}</strong> records.
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setItemToPurge(null)}
              className="px-4 py-2 rounded-xl text-sm text-slate-400 hover:text-white hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-red-500 hover:bg-red-600 text-white transition-colors"
            >
              Permanently Delete
            </button>
          </div>
        </form>
      </AdminModal>
    </div>
  );
};

export default Trash;
