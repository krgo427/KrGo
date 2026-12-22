import React, { useState, useEffect, useRef, useCallback } from 'react';
import BillingDashboard from './BillingDashboard';
import InvoiceEditor from './InvoiceEditor';
import BillingSettings from './BillingSettings';
import InvoicePreview from './InvoicePreview';
import { FaFileInvoice, FaCog, FaChartBar } from 'react-icons/fa';
import { api } from '../../../utils/apiClient';
import { fetchWithCache, getCached, invalidateCache, setCached } from '../../../utils/adminCache';
import {
  AdminErrorBanner,
  AdminModal,
  AdminPageHeader,
  AdminSkeleton,
  inputClassName,
  labelClassName,
} from '../../../components/admin/AdminUI';

const DEFAULT_SETTINGS = {
  business_name: 'KrGo Technology Solutions',
  business_address: '',
  business_email: '',
  business_phone: '',
  business_website: 'https://krgo.in',
  invoice_prefix: 'KRGO-INV-2026-',
  default_currency: 'INR',
  default_notes: 'Thank you for choosing KrGo Technology Solutions.',
  default_terms:
    'Payment is due by the stated due date. Services are provided according to the agreed scope of work.',
  gst_enabled: false,
  gstin: '',
};

const BillingApp = () => {
  const cachedSettings = getCached('/api/v1/billing-settings');
  const cachedInvoices = getCached('/api/v1/invoices', { limit: 100 });

  const [activeTab, setActiveTab] = useState('dashboard');
  const [invoices, setInvoices] = useState(cachedInvoices?.data?.data || []);
  const [settings, setSettings] = useState(cachedSettings?.data?.data || DEFAULT_SETTINGS);
  const [editingInvoice, setEditingInvoice] = useState(null);
  const [isLoading, setIsLoading] = useState(!(cachedSettings && cachedInvoices));
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const printRef = useRef(null);
  const [printingInvoice, setPrintingInvoice] = useState(null);

  const [invoiceToDelete, setInvoiceToDelete] = useState(null);
  const [paymentModalInvoice, setPaymentModalInvoice] = useState(null);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    payment_method: 'Bank Transfer',
    reference: '',
    notes: '',
  });

  const loadData = useCallback(async ({ force = false } = {}) => {
    if (!getCached('/api/v1/invoices', { limit: 100 })) {
      setIsLoading(true);
    } else {
      setRefreshing(true);
    }
    setErrorMessage('');
    try {
      const [settingsRes, invoicesRes] = await Promise.all([
        fetchWithCache('/api/v1/billing-settings', undefined, { force }),
        fetchWithCache('/api/v1/invoices', { limit: 100 }, { force }),
      ]);
      setSettings(settingsRes.data || DEFAULT_SETTINGS);
      setInvoices(invoicesRes.data || []);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load billing data.');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveSettings = async (newSettings) => {
    setErrorMessage('');
    try {
      const res = await api.put('/api/v1/billing-settings', newSettings);
      const next = res.data || newSettings;
      setSettings(next);
      setCached('/api/v1/billing-settings', undefined, { data: next });
      alert('Settings saved successfully!');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save billing settings.');
    }
  };

  const handleSaveInvoice = async (invoiceData) => {
    setErrorMessage('');
    try {
      const payload = {
        invoice_number: invoiceData.invoice_number,
        invoice_date: invoiceData.invoice_date,
        due_date: invoiceData.due_date || null,
        payment_date: invoiceData.payment_date || null,
        status: invoiceData.status || 'Pending',
        invoice_type: invoiceData.invoice_type || 'Standard',
        client_id: invoiceData.client_id || null,
        client_name: invoiceData.client_name,
        client_company: invoiceData.client_company || null,
        client_email: invoiceData.client_email || null,
        client_phone: invoiceData.client_phone || null,
        client_address: invoiceData.client_address || null,
        project_name: invoiceData.project_name || null,
        reference_number: invoiceData.reference_number || null,
        currency: invoiceData.currency || 'INR',
        discount: Number(invoiceData.discount) || 0,
        advance_payment: Number(invoiceData.advance_payment) || 0,
        tax_type: invoiceData.tax_type || 'GST',
        tax_rate: Number(invoiceData.tax_rate) || 0,
        notes: invoiceData.notes || null,
        terms: invoiceData.terms || null,
        items: (invoiceData.items || []).map((item, idx) => ({
          service_name: item.service_name,
          description: item.description || null,
          quantity: Number(item.quantity) || 1,
          rate: Number(item.rate) || 0,
          sort_order: idx,
        })),
      };

      if (invoiceData.id) {
        const res = await api.patch(`/api/v1/invoices/${invoiceData.id}`, payload);
        const nextList = invoices.map((inv) => (inv.id === invoiceData.id ? res.data : inv));
        setInvoices(nextList);
        setCached('/api/v1/invoices', { limit: 100 }, { data: nextList });
      } else {
        const res = await api.post('/api/v1/invoices', payload);
        const nextList = [res.data, ...invoices];
        setInvoices(nextList);
        setCached('/api/v1/invoices', { limit: 100 }, { data: nextList });
        invalidateCache(['/api/v1/dashboard']);
      }

      setActiveTab('dashboard');
      setEditingInvoice(null);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save invoice.');
    }
  };

  const executeDeleteInvoice = async () => {
    if (!invoiceToDelete) return;
    const targetId = invoiceToDelete.id;
    const prev = invoices;
    const nextList = invoices.filter((inv) => inv.id !== targetId);
    setInvoiceToDelete(null);
    setInvoices(nextList);
    setCached('/api/v1/invoices', { limit: 100 }, { data: nextList });
    setErrorMessage('');

    try {
      await api.post(`/api/v1/invoices/${targetId}/archive`);
      invalidateCache(['/api/v1/dashboard', '/api/v1/trash']);
    } catch (err) {
      setInvoices(prev);
      setCached('/api/v1/invoices', { limit: 100 }, { data: prev });
      setErrorMessage(err.message || 'Failed to archive invoice.');
    }
  };

  const handleStatusChange = async (id, newStatus) => {
    setErrorMessage('');
    try {
      let res;
      if (newStatus === 'Void') {
        res = await api.post(`/api/v1/invoices/${id}/void`, {
          reason: 'Marked void from billing dashboard',
        });
      } else {
        res = await api.patch(`/api/v1/invoices/${id}`, { status: newStatus });
      }
      const nextList = invoices.map((inv) => (inv.id === id ? res.data : inv));
      setInvoices(nextList);
      setCached('/api/v1/invoices', { limit: 100 }, { data: nextList });
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update invoice status.');
    }
  };

  const openPaymentModal = (invoice) => {
    setPaymentModalInvoice(invoice);
    setPaymentForm({
      amount: String(invoice.balance_due ?? 0),
      payment_method: 'Bank Transfer',
      reference: '',
      notes: '',
    });
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!paymentModalInvoice) return;
    setErrorMessage('');
    try {
      await api.post(`/api/v1/invoices/${paymentModalInvoice.id}/payments`, {
        amount: Number(paymentForm.amount),
        payment_method: paymentForm.payment_method,
        reference: paymentForm.reference || null,
        notes: paymentForm.notes || null,
      });
      setPaymentModalInvoice(null);
      await loadData({ force: true });
    } catch (err) {
      setErrorMessage(err.message || 'Failed to record payment.');
    }
  };

  const handlePrint = (invoice) => {
    setPrintingInvoice(invoice);
    setTimeout(() => {
      window.print();
      setTimeout(() => setPrintingInvoice(null), 1000);
    }, 200);
  };

  return (
    <div className="min-h-screen relative print:min-h-0">
      <div className="print:hidden">
        <AdminPageHeader
          title="Billing & Invoices"
          subtitle="Generate tax-ready invoices, record client payments, and export print/PDF documents."
          onRefresh={() => loadData({ force: true })}
          refreshing={refreshing}
          actions={
            <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-2xl bg-slate-900/70 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('dashboard');
                  setEditingInvoice(null);
                }}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all ${
                  activeTab === 'dashboard'
                    ? 'bg-[#00AEEF] text-slate-950 font-semibold shadow-[0_0_16px_rgba(0,174,239,0.25)]'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <FaChartBar /> Overview
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('create');
                  setEditingInvoice(null);
                }}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all ${
                  activeTab === 'create' || activeTab === 'edit'
                    ? 'bg-[#00AEEF] text-slate-950 font-semibold shadow-[0_0_16px_rgba(0,174,239,0.25)]'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <FaFileInvoice /> {activeTab === 'edit' ? 'Edit Invoice' : 'New Invoice'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('settings');
                  setEditingInvoice(null);
                }}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all ${
                  activeTab === 'settings'
                    ? 'bg-[#00AEEF] text-slate-950 font-semibold shadow-[0_0_16px_rgba(0,174,239,0.25)]'
                    : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <FaCog /> Settings
              </button>
            </div>
          }
        />

        <AdminErrorBanner message={errorMessage} onDismiss={() => setErrorMessage('')} />
      </div>

      {isLoading ? (
        <div className="print:hidden">
          <AdminSkeleton variant="table" count={5} />
        </div>
      ) : (
        <div className="print:hidden">
          {activeTab === 'dashboard' && (
            <BillingDashboard
              invoices={invoices}
              onNavigate={setActiveTab}
              onEdit={(inv) => {
                setEditingInvoice(inv);
                setActiveTab('edit');
              }}
              onDuplicate={(inv) => {
                const duplicate = {
                  ...inv,
                  id: undefined,
                  invoice_number:
                    (settings?.invoice_prefix || 'KRGO-INV-2026-') + Date.now().toString().slice(-4),
                  status: 'Draft',
                };
                setEditingInvoice(duplicate);
                setActiveTab('create');
              }}
              onDelete={(invoice) => setInvoiceToDelete(invoice)}
              onPrint={handlePrint}
              onStatusChange={handleStatusChange}
              onRecordPayment={openPaymentModal}
            />
          )}

          {(activeTab === 'create' || activeTab === 'edit') && (
            <InvoiceEditor
              initialData={editingInvoice}
              settings={settings}
              onSave={handleSaveInvoice}
              onCancel={() => {
                setActiveTab('dashboard');
                setEditingInvoice(null);
              }}
            />
          )}

          {activeTab === 'settings' && (
            <BillingSettings settings={settings} onSave={handleSaveSettings} />
          )}
        </div>
      )}

      <div className="hidden print:flex print:justify-center print:w-full print:bg-white print:m-0 print:p-0">
        {printingInvoice && (
          <InvoicePreview ref={printRef} invoice={printingInvoice} settings={settings} />
        )}
      </div>

      <AdminModal
        open={Boolean(paymentModalInvoice)}
        onClose={() => setPaymentModalInvoice(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRecordPayment} className="p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-white">
              Record Payment — {paymentModalInvoice?.invoice_number}
            </h2>
            <p className="text-xs text-slate-400 mt-1 tabular-nums">
              Balance due: {paymentModalInvoice?.currency}{' '}
              {Number(paymentModalInvoice?.balance_due || 0).toFixed(2)}
            </p>
          </div>
          <div>
            <label className={labelClassName}>Amount</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={paymentForm.amount}
              onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
              className={inputClassName}
              placeholder="Amount"
            />
          </div>
          <div>
            <label className={labelClassName}>Payment Method</label>
            <select
              value={paymentForm.payment_method}
              onChange={(e) => setPaymentForm({ ...paymentForm, payment_method: e.target.value })}
              className={inputClassName}
            >
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className={labelClassName}>Reference / UTR (optional)</label>
            <input
              type="text"
              value={paymentForm.reference}
              onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}
              className={inputClassName}
              placeholder="UTR / Transaction ID"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setPaymentModalInvoice(null)}
              className="px-4 py-2 rounded-xl text-sm text-slate-400 hover:text-white hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-emerald-500 hover:bg-emerald-600 text-slate-950 transition-colors"
            >
              Save Payment
            </button>
          </div>
        </form>
      </AdminModal>

      <AdminModal open={Boolean(invoiceToDelete)} onClose={() => setInvoiceToDelete(null)}>
        <div className="p-6">
          <h2 className="text-lg font-semibold text-amber-400 mb-2">Move Invoice to Trash?</h2>
          <p className="text-slate-400 text-sm leading-relaxed mb-6">
            Move invoice <strong className="text-white">{invoiceToDelete?.invoice_number}</strong>{' '}
            to Trash? You can restore it anytime from the Recycle Bin.
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setInvoiceToDelete(null)}
              className="px-4 py-2 rounded-xl text-sm text-slate-400 hover:text-white hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={executeDeleteInvoice}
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

export default BillingApp;
