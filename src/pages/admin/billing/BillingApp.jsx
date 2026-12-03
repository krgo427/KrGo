import React, { useState, useEffect, useRef } from 'react';
import BillingDashboard from './BillingDashboard';
import InvoiceEditor from './InvoiceEditor';
import BillingSettings from './BillingSettings';
import InvoicePreview from './InvoicePreview';
import { FaFileInvoice, FaCog, FaChartBar } from 'react-icons/fa';
import { api } from '../../../utils/apiClient';

const DEFAULT_SETTINGS = {
  business_name: 'KrGo Technology Solutions',
  business_address: '',
  business_email: '',
  business_phone: '',
  business_website: 'https://krgo.in',
  invoice_prefix: 'KRGO-INV-2026-',
  default_currency: 'INR',
  default_notes: 'Thank you for choosing KrGo Technology Solutions.',
  default_terms: 'Payment is due by the stated due date. Services are provided according to the agreed scope of work.',
  gst_enabled: false,
  gstin: '',
};

const BillingApp = () => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [invoices, setInvoices] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [editingInvoice, setEditingInvoice] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const printRef = useRef(null);
  const [printingInvoice, setPrintingInvoice] = useState(null);

  const [invoiceToDelete, setInvoiceToDelete] = useState(null);
  const [paymentModalInvoice, setPaymentModalInvoice] = useState(null);
  const [paymentForm, setPaymentForm] = useState({ amount: '', payment_method: 'Bank Transfer', reference: '', notes: '' });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const [settingsRes, invoicesRes] = await Promise.all([
        api.get('/api/v1/billing-settings'),
        api.get('/api/v1/invoices', { limit: 100 }),
      ]);
      setSettings(settingsRes.data || DEFAULT_SETTINGS);
      setInvoices(invoicesRes.data || []);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load billing data.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveSettings = async (newSettings) => {
    setErrorMessage('');
    try {
      const res = await api.put('/api/v1/billing-settings', newSettings);
      setSettings(res.data || newSettings);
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
        setInvoices((prev) => prev.map((inv) => (inv.id === invoiceData.id ? res.data : inv)));
      } else {
        const res = await api.post('/api/v1/invoices', payload);
        setInvoices((prev) => [res.data, ...prev]);
      }

      setActiveTab('dashboard');
      setEditingInvoice(null);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to save invoice.');
    }
  };

  const handleDeleteInvoice = (invoice) => {
    setInvoiceToDelete(invoice);
  };

  const executeDeleteInvoice = async () => {
    if (!invoiceToDelete) return;
    const targetId = invoiceToDelete.id;
    setInvoiceToDelete(null);
    setErrorMessage('');

    try {
      await api.post(`/api/v1/invoices/${targetId}/archive`);
      setInvoices((prev) => prev.filter((inv) => inv.id !== targetId));
    } catch (err) {
      setErrorMessage(err.message || 'Failed to archive invoice.');
    }
  };

  const handleStatusChange = async (id, newStatus) => {
    setErrorMessage('');
    try {
      let res;
      if (newStatus === 'Void') {
        res = await api.post(`/api/v1/invoices/${id}/void`, { reason: 'Marked void from billing dashboard' });
      } else {
        res = await api.patch(`/api/v1/invoices/${id}`, { status: newStatus });
      }
      setInvoices((prev) => prev.map((inv) => (inv.id === id ? res.data : inv)));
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
      await loadData();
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

  if (isLoading) {
    return <div className="text-white">Loading Billing System...</div>;
  }

  return (
    <div className="min-h-screen relative">
      <div className="print:hidden mb-8 flex flex-wrap gap-2 border-b border-gray-800 pb-4">
        <button
          onClick={() => { setActiveTab('dashboard'); setEditingInvoice(null); }}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${activeTab === 'dashboard' ? 'bg-[#00AEEF]/10 text-[#00AEEF]' : 'text-gray-400 hover:text-white hover:bg-gray-800'}`}
        >
          <FaChartBar /> Dashboard
        </button>
        <button
          onClick={() => { setActiveTab('create'); setEditingInvoice(null); }}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${activeTab === 'create' || activeTab === 'edit' ? 'bg-[#00AEEF]/10 text-[#00AEEF]' : 'text-gray-400 hover:text-white hover:bg-gray-800'}`}
        >
          <FaFileInvoice /> {activeTab === 'edit' ? 'Edit Invoice' : 'Create Invoice'}
        </button>
        <button
          onClick={() => { setActiveTab('settings'); setEditingInvoice(null); }}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${activeTab === 'settings' ? 'bg-[#00AEEF]/10 text-[#00AEEF]' : 'text-gray-400 hover:text-white hover:bg-gray-800'}`}
        >
          <FaCog /> Settings
        </button>
      </div>

      {errorMessage && (
        <div className="print:hidden mb-6 bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-xl text-sm">
          {errorMessage}
        </div>
      )}

      <div className="print:hidden">
        {activeTab === 'dashboard' && (
          <BillingDashboard
            invoices={invoices}
            onNavigate={setActiveTab}
            onEdit={(inv) => { setEditingInvoice(inv); setActiveTab('edit'); }}
            onDuplicate={(inv) => {
              const duplicate = {
                ...inv,
                id: undefined,
                invoice_number: (settings?.invoice_prefix || 'KRGO-INV-2026-') + Date.now().toString().slice(-4),
                status: 'Draft',
              };
              setEditingInvoice(duplicate);
              setActiveTab('create');
            }}
            onDelete={handleDeleteInvoice}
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
            onCancel={() => { setActiveTab('dashboard'); setEditingInvoice(null); }}
          />
        )}

        {activeTab === 'settings' && (
          <BillingSettings
            settings={settings}
            onSave={handleSaveSettings}
          />
        )}
      </div>

      <div className="hidden print:flex print:justify-center print:w-full print:bg-white print:m-0 print:p-0">
        {printingInvoice && <InvoicePreview ref={printRef} invoice={printingInvoice} settings={settings} />}
      </div>

      {paymentModalInvoice && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm print:hidden p-4">
          <form onSubmit={handleRecordPayment} className="bg-gray-900 border border-gray-800 p-6 rounded-2xl shadow-2xl max-w-md w-full space-y-4">
            <h2 className="text-xl font-bold text-white">Record Payment — {paymentModalInvoice.invoice_number}</h2>
            <p className="text-xs text-gray-400">
              Balance due: {paymentModalInvoice.currency} {Number(paymentModalInvoice.balance_due).toFixed(2)}
            </p>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={paymentForm.amount}
              onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
              className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-2 text-sm text-white"
              placeholder="Amount"
            />
            <select
              value={paymentForm.payment_method}
              onChange={(e) => setPaymentForm({ ...paymentForm, payment_method: e.target.value })}
              className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-2 text-sm text-white"
            >
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
              <option value="Other">Other</option>
            </select>
            <input
              type="text"
              value={paymentForm.reference}
              onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}
              className="w-full bg-gray-950 border border-gray-800 rounded-xl px-4 py-2 text-sm text-white"
              placeholder="Reference / UTR (optional)"
            />
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPaymentModalInvoice(null)}
                className="px-4 py-2 text-gray-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg font-medium"
              >
                Save Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {invoiceToDelete && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-fade-in print:hidden">
          <div className="bg-gray-900 border border-gray-800 p-8 rounded-2xl shadow-2xl max-w-md w-full mx-4">
            <h2 className="text-2xl font-bold text-amber-400 mb-2">Move Invoice to Trash?</h2>
            <p className="text-gray-400 mb-6 text-sm leading-relaxed">
              Move invoice <strong className="text-white">{invoiceToDelete.invoice_number}</strong> to Trash? You can restore it anytime from the Admin Trash Bin.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setInvoiceToDelete(null)}
                className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={executeDeleteInvoice}
                className="px-6 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg font-medium transition-all"
              >
                Move to Trash
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BillingApp;
