import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FaPlus,
  FaTrash,
  FaBuilding,
  FaEnvelope,
  FaPhone,
  FaMapMarkerAlt,
  FaSearch,
  FaUsers,
  FaChevronRight,
} from 'react-icons/fa';
import { api } from '../../utils/apiClient';
import { fetchWithCache, getCached, invalidateCache, setCached } from '../../utils/adminCache';
import {
  AdminEmptyState,
  AdminErrorBanner,
  AdminModal,
  AdminPageHeader,
  AdminSkeleton,
} from '../../components/admin/AdminUI';

const Clients = () => {
  const navigate = useNavigate();
  const initialCached = getCached('/api/v1/clients', { limit: 100 });
  const [clients, setClients] = useState(initialCached?.data?.data || []);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [clientToDelete, setClientToDelete] = useState(null);

  const fetchClients = useCallback(async ({ force = false } = {}) => {
    if (!getCached('/api/v1/clients', { limit: 100 })) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setErrorMessage('');
    try {
      const result = await fetchWithCache('/api/v1/clients', { limit: 100 }, { force });
      setClients(result.data || []);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to load clients.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchClients();
  }, [fetchClients]);

  const filteredClients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) =>
      [c.name, c.company, c.email, c.phone, c.city, c.gstin]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [clients, searchTerm]);

  const handleSoftDelete = async () => {
    if (!clientToDelete) return;
    const targetId = clientToDelete.id;
    const prev = clients;
    const nextList = clients.filter((c) => c.id !== targetId);
    setClientToDelete(null);
    setClients(nextList);
    setCached('/api/v1/clients', { limit: 100 }, { data: nextList });
    setErrorMessage('');

    try {
      await api.post(`/api/v1/clients/${targetId}/archive`);
      invalidateCache(['/api/v1/dashboard', '/api/v1/trash']);
    } catch (error) {
      setClients(prev);
      setCached('/api/v1/clients', { limit: 100 }, { data: prev });
      setErrorMessage(error.message || 'Failed to archive client.');
    }
  };

  return (
    <div>
      <AdminPageHeader
        title="Client Directory"
        subtitle="Click any client to view their full profile, active projects, billing status, and edit details."
        badge={
          <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-800 text-slate-300 tabular-nums">
            {clients.length} total
          </span>
        }
        onRefresh={() => fetchClients({ force: true })}
        refreshing={refreshing}
        actions={
          <button
            type="button"
            onClick={() => navigate('/admin/clients/new')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#00AEEF] hover:bg-[#0099D6] text-slate-950 transition-colors"
          >
            <FaPlus /> Add Client
          </button>
        }
      />

      <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />

      <div className="mb-5 relative max-w-md">
        <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-xs" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search by name, company, email, phone, GSTIN..."
          className="w-full pl-9 pr-4 py-2 bg-[#0d1320] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00AEEF]"
        />
      </div>

      {loading ? (
        <AdminSkeleton variant="table" count={6} />
      ) : filteredClients.length === 0 ? (
        <AdminEmptyState
          icon={<FaUsers />}
          title={searchTerm ? 'No matching clients' : 'No clients added yet'}
          description={
            searchTerm
              ? 'Try clearing your search filter.'
              : 'Add your first client manually or accept an inbound contact request.'
          }
          action={
            !searchTerm && (
              <button
                type="button"
                onClick={() => navigate('/admin/clients/new')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#00AEEF] text-slate-950"
              >
                <FaPlus /> Add Client
              </button>
            )
          }
        />
      ) : (
        <div className="rounded-lg bg-[#0d1320] border border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900/70 border-b border-slate-800 text-slate-400 uppercase text-[11px] tracking-wider">
                  <th className="py-3 px-4 font-medium">Client</th>
                  <th className="py-3 px-4 font-medium">Company / Type</th>
                  <th className="py-3 px-4 font-medium">Contact</th>
                  <th className="py-3 px-4 font-medium">Location &amp; GSTIN</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-sm">
                {filteredClients.map((client) => (
                  <tr
                    key={client.id}
                    onClick={() => navigate(`/admin/clients/${client.id}`)}
                    className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-white">{client.name}</div>
                      {client.notes && (
                        <div className="text-xs text-slate-400 line-clamp-1 max-w-[220px] mt-0.5">
                          {client.notes}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {client.company ? (
                        <span className="flex items-center gap-1.5 text-slate-200 text-xs">
                          <FaBuilding className="text-slate-500 text-[11px]" /> {client.company}
                        </span>
                      ) : (
                        <span className="text-slate-500 text-xs">—</span>
                      )}
                      <span className="inline-block mt-1 text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                        {client.client_type || 'Company'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="space-y-1 text-xs">
                        {client.email && (
                          <div className="flex items-center gap-1.5 text-[#00AEEF]">
                            <FaEnvelope className="text-[11px]" /> {client.email}
                          </div>
                        )}
                        {client.phone && (
                          <div className="flex items-center gap-1.5 text-slate-300 tabular-nums">
                            <FaPhone className="text-[11px] text-slate-500" /> {client.phone}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="space-y-1 text-xs">
                        {client.city || client.state || client.address ? (
                          <div className="flex items-start gap-1.5 text-slate-300">
                            <FaMapMarkerAlt className="text-slate-500 mt-0.5 flex-shrink-0" />
                            <span>
                              {[client.city, client.state].filter(Boolean).join(', ') || client.address}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-500">No address</span>
                        )}
                        {client.gstin && (
                          <div className="text-[11px] text-emerald-400 font-mono">
                            GSTIN: {client.gstin}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end items-center gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/clients/${client.id}`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 transition-colors"
                        >
                          Open <FaChevronRight className="text-[10px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setClientToDelete(client)}
                          className="p-1.5 rounded text-slate-400 hover:text-red-400 hover:bg-red-950/50 transition-colors"
                          title="Move to Trash"
                        >
                          <FaTrash className="text-xs" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AdminModal open={Boolean(clientToDelete)} onClose={() => setClientToDelete(null)}>
        <div className="p-6">
          <h2 className="text-lg font-semibold text-amber-400 mb-2">Move Client to Trash?</h2>
          <p className="text-slate-400 text-sm leading-relaxed mb-6">
            Move <strong className="text-white">{clientToDelete?.name}</strong> to the Recycle Bin? You can restore this profile anytime.
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setClientToDelete(null)}
              className="px-4 py-2 rounded-lg text-sm text-slate-400 hover:text-white hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSoftDelete}
              className="px-5 py-2 rounded-lg text-sm font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors"
            >
              Move to Trash
            </button>
          </div>
        </div>
      </AdminModal>
    </div>
  );
};

export default Clients;
