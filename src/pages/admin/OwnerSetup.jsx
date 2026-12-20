import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaCheckCircle, FaEye, FaEyeSlash, FaLock, FaShieldAlt } from 'react-icons/fa';
import logoImg from '../../assets/logo.png';
import { api, apiRequest } from '../../utils/apiClient';

const OwnerSetup = () => {
  const [checking, setChecking] = useState(true);
  const [status, setStatus] = useState({ available: false, consumed: false });
  const [loadError, setLoadError] = useState('');

  const [bootstrapToken, setBootstrapToken] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showToken, setShowToken] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [createdOwner, setCreatedOwner] = useState(null);

  useEffect(() => {
    let active = true;
    const fetchStatus = async () => {
      setChecking(true);
      setLoadError('');
      try {
        const res = await api.get('/api/v1/bootstrap-owner/status');
        if (active) {
          setStatus({
            available: Boolean(res?.data?.available),
            consumed: Boolean(res?.data?.consumed),
          });
        }
      } catch (err) {
        if (active) {
          setLoadError(err.message || 'Unable to verify setup availability.');
        }
      } finally {
        if (active) setChecking(false);
      }
    };
    fetchStatus();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    const trimmedToken = bootstrapToken.trim();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedToken) {
      setErrorMessage('One-time bootstrap token is required.');
      return;
    }
    if (trimmedName.length < 2) {
      setErrorMessage('Full name must be at least 2 characters.');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (password.length < 10 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setErrorMessage('Password must be at least 10 characters and include letters and numbers.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Password confirmation does not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/api/v1/bootstrap-owner', {
        method: 'POST',
        headers: {
          'X-Bootstrap-Token': trimmedToken,
        },
        body: {
          name: trimmedName,
          email: trimmedEmail,
          password,
        },
      });

      setBootstrapToken('');
      setPassword('');
      setConfirmPassword('');
      setCreatedOwner(res.data || { email: trimmedEmail, role: 'owner' });
      setStatus({ available: false, consumed: true });
    } catch (err) {
      setErrorMessage(err.message || 'Owner setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4 text-gray-400 text-sm">
        Checking setup availability...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-gray-900 border border-gray-800 rounded-2xl p-6 sm:p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="flex items-center gap-2 mb-3">
            <img src={logoImg} alt="KrGo Logo" className="h-9 w-auto object-contain" />
            <span className="text-2xl font-black text-white tracking-tight">
              Kr<span className="text-[#00AEEF]">Go</span>
            </span>
          </div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <FaShieldAlt className="text-[#00AEEF]" /> One-Time Owner Setup
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            Initialize the first KrGo account owner. Automatically locks after a single successful use.
          </p>
        </div>

        {loadError && (
          <div className="mb-4 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
            {loadError}
          </div>
        )}

        {createdOwner ? (
          <div className="space-y-4 text-center">
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 text-emerald-300 text-sm">
              <FaCheckCircle className="mx-auto text-2xl mb-2" />
              <p className="font-semibold">Owner Account Created</p>
              <p className="text-xs text-emerald-200/80 mt-1">
                {createdOwner.email} ({createdOwner.role})
              </p>
            </div>
            <p className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3 text-left">
              Security reminder: Remove <code>OWNER_BOOTSTRAP_TOKEN</code> from Render environment variables and redeploy without this setup route.
            </p>
            <Link
              to="/admin"
              className="block w-full py-3 bg-[#00AEEF] hover:bg-[#0095CC] text-white font-semibold rounded-xl transition-colors"
            >
              Continue to Admin Sign In
            </Link>
          </div>
        ) : !status.available ? (
          <div className="space-y-4 text-center">
            <div className="bg-gray-950 border border-gray-800 rounded-xl p-5 text-gray-300">
              <FaLock className="mx-auto text-2xl text-amber-400 mb-2" />
              <p className="font-semibold text-white">Setup Disabled or Already Completed</p>
              <p className="text-xs text-gray-400 mt-1">
                {status.consumed
                  ? 'An owner account already exists. One-time bootstrap is permanently consumed.'
                  : 'One-time owner setup is currently disabled by server configuration.'}
              </p>
            </div>
            <Link
              to="/admin"
              className="block w-full py-3 bg-gray-800 hover:bg-gray-700 text-white font-medium rounded-xl transition-colors text-sm"
            >
              Go to Admin Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
            <div>
              <label htmlFor="bootstrapToken" className="block text-xs font-medium text-gray-300 mb-1">
                One-Time Bootstrap Token
              </label>
              <div className="relative">
                <input
                  id="bootstrapToken"
                  type={showToken ? 'text' : 'password'}
                  value={bootstrapToken}
                  onChange={(e) => setBootstrapToken(e.target.value)}
                  placeholder="Paste temporary Render bootstrap token"
                  required
                  className="w-full px-4 py-2.5 pr-10 bg-gray-950 border border-gray-700 rounded-xl text-white text-sm focus:outline-none focus:border-[#00AEEF]"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  aria-label={showToken ? 'Hide token' : 'Show token'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                >
                  {showToken ? <FaEyeSlash /> : <FaEye />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="ownerName" className="block text-xs font-medium text-gray-300 mb-1">
                Full Name
              </label>
              <input
                id="ownerName"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter owner full name"
                required
                className="w-full px-4 py-2.5 bg-gray-950 border border-gray-700 rounded-xl text-white text-sm focus:outline-none focus:border-[#00AEEF]"
              />
            </div>

            <div>
              <label htmlFor="ownerEmail" className="block text-xs font-medium text-gray-300 mb-1">
                Owner Email
              </label>
              <input
                id="ownerEmail"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
                className="w-full px-4 py-2.5 bg-gray-950 border border-gray-700 rounded-xl text-white text-sm focus:outline-none focus:border-[#00AEEF]"
              />
            </div>

            <div>
              <label htmlFor="ownerPassword" className="block text-xs font-medium text-gray-300 mb-1">
                Strong Password
              </label>
              <div className="relative">
                <input
                  id="ownerPassword"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 10 chars with letters & numbers"
                  required
                  className="w-full px-4 py-2.5 pr-10 bg-gray-950 border border-gray-700 rounded-xl text-white text-sm focus:outline-none focus:border-[#00AEEF]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                >
                  {showPassword ? <FaEyeSlash /> : <FaEye />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="ownerPasswordConfirm" className="block text-xs font-medium text-gray-300 mb-1">
                Confirm Password
              </label>
              <input
                id="ownerPasswordConfirm"
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter strong password"
                required
                className="w-full px-4 py-2.5 bg-gray-950 border border-gray-700 rounded-xl text-white text-sm focus:outline-none focus:border-[#00AEEF]"
              />
            </div>

            {errorMessage && (
              <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2.5">
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-[#00AEEF] hover:bg-[#0095CC] disabled:opacity-60 text-white font-semibold rounded-xl transition-colors shadow-[0_0_15px_rgba(0,174,239,0.35)]"
            >
              {submitting ? 'Creating Owner Account...' : 'Create First Owner Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default OwnerSetup;
