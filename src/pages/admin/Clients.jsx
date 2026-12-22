import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FaPlus,
  FaTrash,
  FaEdit,
  FaBuilding,
  FaEnvelope,
  FaPhone,
  FaMapMarkerAlt,
  FaSearch,
  FaUsers,
} from 'react-icons/fa';
import { api } from '../../utils/apiClient';
import { fetchWithCache, getCached, invalidateCache, setCached } from '../../utils/adminCache';
import {
  AdminEmptyState,
  AdminErrorBanner,
  AdminModal,
  AdminPageHeader,
  AdminSkeleton,
  inputClassName,
  labelClassName,
} from '../../components/admin/AdminUI';

const INITIAL_FORM = {
  name: '',
  company: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  gstin: '',
  notes: '',
  client_type: 'Company',
};

const Clients = () => {
  const initialCached = getCached('/api/v1/clients', { limit: 100 });
  const [clients, setClients] = useState(initialCached?.data?.data || []);
  const [loading, setLoading] = useState(!initialCached);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [formData, setFormData] = useState(INITIAL_FORM);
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

  const openAddModal = () => {
    setEditingClient(null);
    setFormData(INITIAL_FORM);
    setShowModal(true);
  };

  const openEditModal = (client) => {
    setEditingClient(client);
    setFormData({
      name: client.name || '',
      company: client.company || '',
      email: client.email || '',
      phone: client.phone || '',
      address: client.address || '',
      city: client.city || '',
      state: client.state || '',
      pincode: client.pincode || '',
      gstin: client.gstin || '',
      notes: client.notes || '',
      client_type: client.client_type || 'Company',
    });
    setShowModal(true);
  };

  const handleSaveClient = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSaving(true);

    try {
      if (editingClient) {
        const result = await api.patch(`/api/v1/clients/${editingClient.id}`, formData);
        const updated = result.data;
        const nextList = clients.map((c) => (c.id === editingClient.id ? updated : c));
        setClients(nextList);
        setCached('/api/v1/clients', { limit: 100 }, { data: nextList });
      } else {
        const result = await api.post('/api/v1/clients', formData);
        const created = result.data;
        const nextList = [created, ...clients];
        setClients(nextList);
        setCached('/api/v1/clients', { limit: 100 }, { data: nextList });
        invalidateCache(['/api/v1/dashboard']);
      }
      setShowModal(false);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to save client.');
    } finally {
      setSaving(false);
    }
  };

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
        subtitle="Manage complete billing profiles, GSTINs, and company contacts."
        badge={
          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#00AEEF]/10 text-[#00AEEF] border border-[#00AEEF]/20 tabular-nums">
            {clients.length} total
          </span>
        }
        onRefresh={() => fetchClients({ force: true })}
        refreshing={refreshing}
        actions={
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#00AEEF] hover:bg-[#0099D6] text-slate-950 transition-all shadow-[0_0_20px_rgba(0,174,239,0.3)]"
          >
            <FaPlus /> Add Client
          </button>
        }
      />

      <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />

      {/* Search Bar */}
      <div className="mb-5 relative max-w-md">
        <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 text-xs" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search by name, company, email, phone, GSTIN..."
          className="w-full pl-9 pr-4 py-2.5 bg-slate-900/60 backdrop-blur-xl border border-white/[0.08] rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00AEEF] transition-all"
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
                onClick={openAddModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#00AEEF] text-slate-950"
              >
                <FaPlus /> Add Client
              </button>
            )
          }
        />
      ) : (
        <div className="rounded-2xl bg-slate-900/60 backdrop-blur-xl border border-white/[0.08] overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.35)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white/[0.02] border-b border-white/[0.07] text-slate-400 uppercase text-[11px] tracking-wider">
                  <th className="py-3.5 px-5 font-medium">Client</th>
                  <th className="py-3.5 px-5 font-medium">Company / Type</th>
                  <th className="py-3.5 px-5 font-medium">Contact</th>
                  <th className="py-3.5 px-5 font-medium">Location &amp; GSTIN</th>
                  <th className="py-3.5 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-sm">
                {filteredClients.map((client) => (
                  <tr key={client.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-4 px-5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#00AEEF]/10 border border-[#00AEEF]/20 text-[#00AEEF] flex items-center justify-center font-semibold text-xs flex-shrink-0">
                          {(client.name || '?').slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium text-white">{client.name}</div>
                          {client.notes && (
                            <div className="text-xs text-slate-400 line-clamp-1 max-w-[200px]">
                              {client.notes}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-5">
                      {client.company ? (
                        <span className="flex items-center gap-1.5 text-slate-200">
                          <FaBuilding className="text-slate-500 text-xs" /> {client.company}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                      <span className="inline-block mt-1 text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-md bg-white/[0.04] text-slate-400 border border-white/[0.06]">
                        {client.client_type || 'Company'}
                      </span>
                    </td>
                    <td className="py-4 px-5">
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
                    <td className="py-4 px-5">
                      <div className="space-y-1 text-xs">
                        {(client.city || client.state || client.address) ? (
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
                    <td className="py-4 px-5 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(client)}
                          className="p-2 rounded-lg text-slate-400 hover:text-[#00AEEF] hover:bg-[#00AEEF]/10 transition-colors"
                          title="Edit Client Profile"
                        >
                          <FaEdit />
                        </button>
                        <button
                          type="button"
                          onClick={() => setClientToDelete(client)}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                          title="Move to Trash"
                        >
                          <FaTrash />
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

      {/* Add / Edit Client Modal */}
      <AdminModal open={showModal} onClose={() => setShowModal(false)} maxWidth="max-w-2xl">
        <div className="px-6 py-5 border-b border-white/[0.08] flex justify-between items-center">
          <h2 className="text-lg font-semibold text-white">
            {editingClient ? 'Edit Client Profile' : 'Add New Client'}
          </h2>
          <button
            type="button"
            onClick={() => setShowModal(false)}
            className="text-slate-400 hover:text-white text-xl leading-none px-2 py-1"
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSaveClient} className="p-6 max-h-[80vh] overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Client Name *</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className={inputClassName}
                placeholder="John Doe"
              />
            </div>
            <div>
              <label className={labelClassName}>Client Type</label>
              <select
                value={formData.client_type}
                onChange={(e) => setFormData({ ...formData, client_type: e.target.value })}
                className={inputClassName}
              >
                <option value="Company">Company / Organization</option>
                <option value="Individual">Individual</option>
                <option value="Startup">Startup</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Company Name</label>
              <input
                type="text"
                value={formData.company}
                onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                className={inputClassName}
                placeholder="Acme Corp Pvt Ltd"
              />
            </div>
            <div>
              <label className={labelClassName}>GSTIN / Tax ID</label>
              <input
                type="text"
                value={formData.gstin}
                onChange={(e) => setFormData({ ...formData, gstin: e.target.value })}
                className={`${inputClassName} uppercase font-mono`}
                placeholder="22AAAAA0000A1Z5"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Email Address</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className={inputClassName}
                placeholder="billing@company.com"
              />
            </div>
            <div>
              <label className={labelClassName}>Phone Number *</label>
              <input
                type="text"
                required
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className={inputClassName}
                placeholder="+91 98765 43210"
              />
            </div>
          </div>

          <div>
            <label className={labelClassName}>Street / Billing Address</label>
            <input
              type="text"
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              className={inputClassName}
              placeholder="Plot 45, Industrial Area, Sector 5"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelClassName}>City</label>
              <input
                type="text"
                value={formData.city}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                className={inputClassName}
                placeholder="Mumbai"
              />
            </div>
            <div>
              <label className={labelClassName}>State</label>
              <input
                type="text"
                value={formData.state}
                onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                className={inputClassName}
                placeholder="Maharashtra"
              />
            </div>
            <div>
              <label className={labelClassName}>Pincode</label>
              <input
                type="text"
                value={formData.pincode}
                onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                className={inputClassName}
                placeholder="400001"
              />
            </div>
          </div>

          <div>
            <label className={labelClassName}>Internal Notes</label>
            <textarea
              rows={2}
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className={`${inputClassName} resize-none`}
              placeholder="Specific billing instructions, preferences, or context..."
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setShowModal(false)}
              className="px-4 py-2 rounded-xl text-sm text-slate-400 hover:text-white hover:bg-white/[0.05] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-[#00AEEF] hover:bg-[#0099D6] disabled:opacity-50 text-slate-950 transition-all shadow-[0_0_20px_rgba(0,174,239,0.25)]"
            >
              {saving ? 'Saving...' : editingClient ? 'Save Changes' : 'Create Client'}
            </button>
          </div>
        </form>
      </AdminModal>

      {/* Soft Delete Modal */}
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
              className="px-4 py-2 rounded-xl text-sm text-slate-400 hover:text-white hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSoftDelete}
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

export default Clients;
