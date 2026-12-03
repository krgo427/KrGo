import React, { useState, useEffect } from 'react';
import { FaTrash, FaUndo, FaExclamationTriangle, FaShieldAlt } from 'react-icons/fa';
import { api } from '../../utils/apiClient';

const Trash = () => {
  const [activeSubTab, setActiveSubTab] = useState('requests');
  const [deletedRequests, setDeletedRequests] = useState([]);
  const [deletedClients, setDeletedClients] = useState([]);
  const [deletedInvoices, setDeletedInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [itemToPurge, setItemToPurge] = useState(null);

  useEffect(() => {
    fetchTrashData();
  }, []);

  const fetchTrashData = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const res = await api.get('/api/v1/trash');
      setDeletedRequests(res.data?.requests || []);
      setDeletedClients(res.data?.clients || []);
      setDeletedInvoices(res.data?.invoices || []);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to load archived records.');
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = async (type, item) => {
    setErrorMessage('');
    try {
      await api.post(`/api/v1/trash/${type}/${item.id}/restore`);
      if (type === 'request') setDeletedRequests((prev) => prev.filter((r) => r.id !== item.id));
      if (type === 'client') setDeletedClients((prev) => prev.filter((c) => c.id !== item.id));
      if (type === 'invoice') setDeletedInvoices((prev) => prev.filter((i) => i.id !== item.id));
    } catch (error) {
      setErrorMessage(error.message || `Failed to restore ${type}.`);
    }
  };

  const initiatePermanentDelete = (type, item) => {
    setItemToPurge({ type, item });
    setErrorMessage('');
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
    } catch (error) {
      setItemToPurge(null);
      setErrorMessage(error.message || 'Permanent deletion denied.');
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold text-white">Recycle Bin &amp; Trash</h1>
            <span className="bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs px-3 py-1 rounded-full font-medium flex items-center gap-1.5">
              <FaShieldAlt /> Protected Storage
            </span>
          </div>
          <p className="text-gray-400 text-sm mt-1">
            Restore archived items back to active views. Permanent purge is restricted to account owners and blocked for financial invoices.
          </p>
        </div>
      </div>

      {errorMessage && (
        <div className="mb-6 bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
          <FaExclamationTriangle className="flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-6 border-b border-gray-800 pb-4">
        <button
          onClick={() => setActiveSubTab('requests')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
            activeSubTab === 'requests'
              ? 'bg-[#00AEEF] text-white shadow-lg shadow-[#00AEEF]/20'
              : 'bg-gray-900 text-gray-400 hover:text-white border border-gray-800'
          }`}
        >
          Contact Requests ({deletedRequests.length})
        </button>
        <button
          onClick={() => setActiveSubTab('clients')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
            activeSubTab === 'clients'
              ? 'bg-[#00AEEF] text-white shadow-lg shadow-[#00AEEF]/20'
              : 'bg-gray-900 text-gray-400 hover:text-white border border-gray-800'
          }`}
        >
          Clients ({deletedClients.length})
        </button>
        <button
          onClick={() => setActiveSubTab('invoices')}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
            activeSubTab === 'invoices'
              ? 'bg-[#00AEEF] text-white shadow-lg shadow-[#00AEEF]/20'
              : 'bg-gray-900 text-gray-400 hover:text-white border border-gray-800'
          }`}
        >
          Invoices ({deletedInvoices.length})
        </button>
      </div>

      {loading ? (
        <div className="text-gray-400 py-12 text-center">Loading archived files...</div>
      ) : (
        <div className="bg-gray-900 border border-gray-800 rounded-2xl overflow-hidden">
          {activeSubTab === 'requests' && (
            <div className="divide-y divide-gray-800">
              {deletedRequests.length > 0 ? (
                deletedRequests.map((req) => (
                  <div key={req.id} className="p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:bg-gray-800/40 transition-colors">
                    <div>
                      <h3 className="text-lg font-bold text-white">{req.name}</h3>
                      <p className="text-sm text-[#00AEEF]">{req.phone} | {req.email}</p>
                      <p className="text-xs text-gray-400 mt-1 line-clamp-1">{req.message}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => handleRestore('request', req)}
                        className="px-4 py-2 bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 rounded-xl font-medium text-xs flex items-center gap-2 transition-all border border-emerald-500/30"
                      >
                        <FaUndo /> Restore
                      </button>
                      <button
                        onClick={() => initiatePermanentDelete('request', req)}
                        className="px-4 py-2 bg-red-500/10 text-red-400 hover:bg-red-500/20 rounded-xl font-medium text-xs flex items-center gap-2 transition-all border border-red-500/20"
                      >
                        <FaTrash /> Permanent Delete
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-12 text-center text-gray-500">No trashed requests found.</div>
              )}
            </div>
          )}

          {activeSubTab === 'clients' && (
            <div className="divide-y divide-gray-800">
              {deletedClients.length > 0 ? (
                deletedClients.map((client) => (
                  <div key={client.id} className="p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:bg-gray-800/40 transition-colors">
                    <div>
                      <h3 className="text-lg font-bold text-white">{client.name}</h3>
                      <p className="text-sm text-gray-400">{client.company || 'Individual'} • {client.phone}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => handleRestore('client', client)}
                        className="px-4 py-2 bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 rounded-xl font-medium text-xs flex items-center gap-2 transition-all border border-emerald-500/30"
                      >
                        <FaUndo /> Restore
                      </button>
                      <button
                        onClick={() => initiatePermanentDelete('client', client)}
                        className="px-4 py-2 bg-red-500/10 text-red-400 hover:bg-red-500/20 rounded-xl font-medium text-xs flex items-center gap-2 transition-all border border-red-500/20"
                      >
                        <FaTrash /> Permanent Delete
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-12 text-center text-gray-500">No trashed clients found.</div>
              )}
            </div>
          )}

          {activeSubTab === 'invoices' && (
            <div className="divide-y divide-gray-800">
              {deletedInvoices.length > 0 ? (
                deletedInvoices.map((inv) => (
                  <div key={inv.id} className="p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:bg-gray-800/40 transition-colors">
                    <div>
                      <h3 className="text-lg font-bold text-white">{inv.invoice_number}</h3>
                      <p className="text-sm text-gray-400">Client: {inv.client_name}</p>
                      <p className="text-xs text-emerald-400 mt-1">Amount: {inv.currency} {inv.total_amount?.toLocaleString()}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => handleRestore('invoice', inv)}
                        className="px-4 py-2 bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 rounded-xl font-medium text-xs flex items-center gap-2 transition-all border border-emerald-500/30"
                      >
                        <FaUndo /> Restore
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-12 text-center text-gray-500">No trashed invoices found.</div>
              )}
            </div>
          )}
        </div>
      )}

      {itemToPurge && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md flex items-center justify-center z-50 p-4 animate-fade-in">
          <div className="bg-gray-900 border border-red-500/40 rounded-2xl p-6 w-full max-w-md shadow-2xl">
            <h2 className="text-2xl font-bold text-red-500 mb-2">Confirm Permanent Deletion</h2>
            <p className="text-gray-300 text-xs mb-6 leading-relaxed">
              This will permanently purge this {itemToPurge.type} record from PostgreSQL. Only authorized account owners may execute permanent deletion, and all actions are audit-logged.
            </p>
            <form onSubmit={executePermanentDelete} className="flex gap-3">
              <button
                type="button"
                onClick={() => setItemToPurge(null)}
                className="flex-1 px-4 py-2.5 bg-gray-800 hover:bg-gray-700 text-white rounded-xl transition-colors text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-xl transition-colors font-medium text-xs shadow-lg shadow-red-600/30"
              >
                Confirm Permanent Delete
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Trash;
