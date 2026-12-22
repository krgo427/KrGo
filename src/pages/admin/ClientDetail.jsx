import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  FaArrowLeft,
  FaSave,
  FaTrash,
  FaFileInvoiceDollar,
  FaBuilding,
  FaEnvelope,
  FaPhone,
} from 'react-icons/fa';
import { api } from '../../utils/apiClient';
import { fetchWithCache, getCached, invalidateCache, setCached } from '../../utils/adminCache';
import {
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

const ClientDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = !id || id === 'new';

  const cachedClients = getCached('/api/v1/clients', { limit: 100 })?.data?.data || [];
  const existingFromCache = !isNew ? cachedClients.find((c) => String(c.id) === String(id)) : null;

  const [client, setClient] = useState(existingFromCache || null);
  const [formData, setFormData] = useState(
    existingFromCache
      ? {
          name: existingFromCache.name || '',
          company: existingFromCache.company || '',
          email: existingFromCache.email || '',
          phone: existingFromCache.phone || '',
          address: existingFromCache.address || '',
          city: existingFromCache.city || '',
          state: existingFromCache.state || '',
          pincode: existingFromCache.pincode || '',
          gstin: existingFromCache.gstin || '',
          notes: existingFromCache.notes || '',
          client_type: existingFromCache.client_type || 'Company',
        }
      : INITIAL_FORM
  );
  const [invoices, setInvoices] = useState(
    getCached('/api/v1/invoices', { limit: 100 })?.data?.data || []
  );
  const [loading, setLoading] = useState(!isNew && !existingFromCache);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [confirmTrash, setConfirmTrash] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!isNew && !existingFromCache) {
        setLoading(true);
      }
      try {
        const [clientsRes, invoicesRes] = await Promise.all([
          isNew ? Promise.resolve(null) : fetchWithCache('/api/v1/clients', { limit: 100 }),
          isNew ? Promise.resolve(null) : fetchWithCache('/api/v1/invoices', { limit: 100 }),
        ]);
        if (!active) return;

        if (!isNew && clientsRes?.data) {
          const found = clientsRes.data.find((c) => String(c.id) === String(id));
          if (found) {
            setClient(found);
            setFormData({
              name: found.name || '',
              company: found.company || '',
              email: found.email || '',
              phone: found.phone || '',
              address: found.address || '',
              city: found.city || '',
              state: found.state || '',
              pincode: found.pincode || '',
              gstin: found.gstin || '',
              notes: found.notes || '',
              client_type: found.client_type || 'Company',
            });
          } else {
            setErrorMessage('Client not found.');
          }
        }
        if (invoicesRes?.data) {
          setInvoices(invoicesRes.data);
        }
      } catch (err) {
        if (active) setErrorMessage(err.message || 'Failed to load client details.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id, isNew, existingFromCache]);

  const clientInvoices = useMemo(() => {
    if (!client) return [];
    return invoices.filter(
      (inv) =>
        (inv.client_id && String(inv.client_id) === String(client.id)) ||
        (client.email && inv.client_email && inv.client_email.toLowerCase() === client.email.toLowerCase()) ||
        (client.name && inv.client_name && inv.client_name.toLowerCase() === client.name.toLowerCase())
    );
  }, [invoices, client]);

  const billingSummary = useMemo(() => {
    return clientInvoices.reduce(
      (acc, inv) => {
        if (inv.status === 'Void') return acc;
        acc.total += Number(inv.total_amount || 0);
        acc.paid += Number(inv.amount_paid ?? inv.advance_payment ?? 0);
        acc.due += Number(inv.balance_due || 0);
        return acc;
      },
      { total: 0, paid: 0, due: 0 }
    );
  }, [clientInvoices]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErrorMessage('');
    setSavedNotice('');

    try {
      if (isNew) {
        const res = await api.post('/api/v1/clients', formData);
        const created = res.data;
        const prev = getCached('/api/v1/clients', { limit: 100 })?.data?.data || [];
        setCached('/api/v1/clients', { limit: 100 }, { data: [created, ...prev] });
        invalidateCache(['/api/v1/dashboard']);
        navigate(`/admin/clients/${created.id}`, { replace: true });
      } else {
        const res = await api.patch(`/api/v1/clients/${id}`, formData);
        const updated = res.data;
        setClient(updated);
        const prev = getCached('/api/v1/clients', { limit: 100 })?.data?.data || [];
        setCached(
          '/api/v1/clients',
          { limit: 100 },
          { data: prev.map((c) => (String(c.id) === String(id) ? updated : c)) }
        );
        setSavedNotice('Client profile saved.');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save client.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    setConfirmTrash(false);
    try {
      await api.post(`/api/v1/clients/${id}/archive`);
      const prev = getCached('/api/v1/clients', { limit: 100 })?.data?.data || [];
      setCached(
        '/api/v1/clients',
        { limit: 100 },
        { data: prev.filter((c) => String(c.id) !== String(id)) }
      );
      invalidateCache(['/api/v1/dashboard', '/api/v1/trash']);
      navigate('/admin/clients');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to move client to trash.');
    }
  };

  if (loading) {
    return <AdminSkeleton variant="table" count={5} />;
  }

  return (
    <div>
      <div className="mb-4">
        <Link
          to="/admin/clients"
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-400 hover:text-white transition-colors"
        >
          <FaArrowLeft /> Back to Clients
        </Link>
      </div>

      <AdminPageHeader
        title={isNew ? 'New Client Profile' : client?.name || 'Client Profile'}
        subtitle={
          isNew
            ? 'Create a complete client profile for projects and invoicing.'
            : [client?.company, client?.email, client?.phone].filter(Boolean).join(' • ')
        }
        actions={
          !isNew && (
            <button
              type="button"
              onClick={() => setConfirmTrash(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-red-950/50 hover:bg-red-900/50 text-red-300 border border-red-800/60 transition-colors"
            >
              <FaTrash className="text-[11px]" /> Move to Trash
            </button>
          )
        }
      />

      <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />

      {savedNotice && (
        <div className="mb-5 bg-emerald-950/50 border border-emerald-800/70 text-emerald-300 px-4 py-2.5 rounded-lg text-sm">
          {savedNotice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Full Profile & Edit Form */}
        <form
          onSubmit={handleSave}
          className={`${isNew ? 'lg:col-span-3 max-w-4xl' : 'lg:col-span-2'} rounded-lg bg-[#0d1320] border border-slate-800 p-6 space-y-5`}
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h2 className="text-sm font-semibold text-white">Profile &amp; Billing Information</h2>
            {!isNew && client?.client_type && (
              <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                {client.client_type}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
            <label className={labelClassName}>Project Notes &amp; Context</label>
            <textarea
              rows={3}
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className={`${inputClassName} resize-y`}
              placeholder="Current project scope, status, or billing instructions..."
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
            <Link
              to="/admin/clients"
              className="px-4 py-2 rounded-lg text-sm text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold bg-[#00AEEF] hover:bg-[#0099D6] disabled:opacity-50 text-slate-950 transition-colors"
            >
              <FaSave /> {saving ? 'Saving...' : isNew ? 'Create Client' : 'Save Changes'}
            </button>
          </div>
        </form>

        {/* Right Column: Projects & Billing Status */}
        {!isNew && (
          <div className="space-y-5">
            <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Quick Summary</h3>
              <div className="space-y-2 text-xs text-slate-300">
                <div className="flex items-center gap-2">
                  <FaBuilding className="text-slate-500" />
                  <span>{client?.company || 'No company set'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <FaEnvelope className="text-slate-500" />
                  <span>{client?.email || 'No email set'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <FaPhone className="text-slate-500" />
                  <span>{client?.phone || 'No phone set'}</span>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-800 grid grid-cols-3 gap-2 text-center">
                <div className="bg-[#080c15] border border-slate-800 rounded p-2">
                  <div className="text-[10px] text-slate-500 uppercase">Billed</div>
                  <div className="text-xs font-semibold text-white tabular-nums mt-0.5">
                    ₹{billingSummary.total.toLocaleString()}
                  </div>
                </div>
                <div className="bg-[#080c15] border border-slate-800 rounded p-2">
                  <div className="text-[10px] text-slate-500 uppercase">Paid</div>
                  <div className="text-xs font-semibold text-emerald-400 tabular-nums mt-0.5">
                    ₹{billingSummary.paid.toLocaleString()}
                  </div>
                </div>
                <div className="bg-[#080c15] border border-slate-800 rounded p-2">
                  <div className="text-[10px] text-slate-500 uppercase">Due</div>
                  <div className="text-xs font-semibold text-amber-400 tabular-nums mt-0.5">
                    ₹{billingSummary.due.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <FaFileInvoiceDollar className="text-[#00AEEF]" /> Projects &amp; Invoices
                </h3>
                <Link to="/admin/billing" className="text-xs text-[#00AEEF] hover:underline">
                  Billing
                </Link>
              </div>
              {clientInvoices.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No invoices or active projects linked to this client yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {clientInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="rounded-lg bg-[#080c15] border border-slate-800 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium text-white">{inv.invoice_number}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-300">
                          {inv.status}
                        </span>
                      </div>
                      {inv.project_name && (
                        <p className="text-slate-300 mt-1">{inv.project_name}</p>
                      )}
                      <div className="flex items-center justify-between text-slate-400 mt-1.5 tabular-nums">
                        <span>
                          {inv.currency || 'INR'} {Number(inv.total_amount || 0).toLocaleString()}
                        </span>
                        {inv.due_date && (
                          <span>Due {new Date(inv.due_date).toLocaleDateString()}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <AdminModal open={confirmTrash} onClose={() => setConfirmTrash(false)}>
        <div className="p-6">
          <h2 className="text-lg font-semibold text-amber-400 mb-2">Move Client to Trash?</h2>
          <p className="text-slate-400 text-sm mb-6">
            Move <strong className="text-white">{client?.name}</strong> to the Recycle Bin? You can restore it anytime.
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setConfirmTrash(false)}
              className="px-4 py-2 rounded-lg text-sm text-slate-400 hover:text-white hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleArchive}
              className="px-5 py-2 rounded-lg text-sm font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950"
            >
              Move to Trash
            </button>
          </div>
        </div>
      </AdminModal>
    </div>
  );
};

export default ClientDetail;
