import React, { useState, useEffect } from 'react';
import { FaTrash, FaCheck } from 'react-icons/fa';
import { api } from '../../utils/apiClient';

const Requests = () => {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [requestToDelete, setRequestToDelete] = useState(null);

  useEffect(() => {
    fetchRequests();
  }, []);

  const fetchRequests = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const result = await api.get('/api/v1/requests', { status: 'unread', limit: 100 });
      setRequests(result.data || []);
    } catch (error) {
      setErrorMessage(error.message || 'Failed to load requests.');
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptRequest = async (req) => {
    if (req.status === 'read') return;

    const previousRequests = [...requests];
    setRequests((prev) => prev.filter((r) => r.id !== req.id));
    setErrorMessage('');

    try {
      await api.post(`/api/v1/requests/${req.id}/accept`);
    } catch (error) {
      setRequests(previousRequests);
      setErrorMessage(error.message || 'Failed to accept request.');
    }
  };

  const confirmDelete = (request) => {
    setRequestToDelete(request);
  };

  const executeDelete = async () => {
    if (!requestToDelete) return;

    const targetId = requestToDelete.id;
    const previousRequests = [...requests];
    setRequests((prev) => prev.filter((r) => r.id !== targetId));
    setRequestToDelete(null);
    setErrorMessage('');

    try {
      await api.post(`/api/v1/requests/${targetId}/archive`);
    } catch (error) {
      setRequests(previousRequests);
      setErrorMessage(error.message || 'Failed to archive request.');
    }
  };

  return (
    <div>
      <h1 className="text-3xl font-bold text-white mb-8">Contact Requests</h1>

      {errorMessage && (
        <div className="mb-6 bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-xl text-sm">
          {errorMessage}
        </div>
      )}
      
      {loading ? (
        <div className="text-gray-400">Loading requests...</div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {requests.length > 0 ? requests.map((req) => (
            <div key={req.id} className={`bg-gray-900 border ${req.status === 'read' ? 'border-gray-800 opacity-70' : 'border-[#00AEEF]/50 shadow-lg'} rounded-xl p-6 transition-all`}>
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-xl font-bold text-white">{req.name}</h3>
                  <p className="text-[#00AEEF] text-sm">{req.email} {req.phone && `| ${req.phone}`}</p>
                  <p className="text-xs text-gray-500 mt-1">{new Date(req.created_at).toLocaleString()}</p>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={() => handleAcceptRequest(req)}
                    disabled={req.status === 'read'}
                    className={`p-2 rounded-lg transition-colors ${req.status === 'read' ? 'bg-gray-800 text-emerald-500 cursor-not-allowed opacity-50' : 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30'}`}
                    title={req.status === 'read' ? 'Accepted' : 'Accept & Add to Clients'}
                  >
                    <FaCheck />
                  </button>
                  <button 
                    onClick={() => confirmDelete(req)}
                    className="p-2 bg-red-500/10 text-red-400 rounded-lg hover:bg-red-500/20 transition-colors"
                  >
                    <FaTrash />
                  </button>
                </div>
              </div>
              <div className="bg-gray-950 p-4 rounded-lg text-gray-300 whitespace-pre-wrap border border-gray-800">
                {req.message}
              </div>
            </div>
          )) : (
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-8 text-center text-gray-500">
              No contact requests found.
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {requestToDelete && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-gray-900 border border-gray-800 p-8 rounded-2xl shadow-2xl max-w-md w-full mx-4">
            <h2 className="text-2xl font-bold text-amber-400 mb-2">Move to Trash?</h2>
            <p className="text-gray-400 mb-6 text-sm leading-relaxed">
              Move contact request from <strong className="text-white">{requestToDelete.name}</strong> to Trash? You can restore it anytime from the Admin Trash Bin.
            </p>

            <div className="flex justify-end gap-3">
              <button 
                onClick={() => setRequestToDelete(null)} 
                className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={executeDelete}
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

export default Requests;
