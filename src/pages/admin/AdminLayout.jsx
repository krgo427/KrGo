import React, { useState, useEffect } from 'react';
import { Outlet, NavLink, useLocation } from 'react-router-dom';
import {
  FaChartPie,
  FaUsers,
  FaEnvelope,
  FaBullseye,
  FaFileInvoiceDollar,
  FaBars,
  FaSignOutAlt,
  FaTrash,
  FaShieldAlt,
  FaRobot,
} from 'react-icons/fa';
import logoImg from '../../assets/logo.png';
import { API_BASE_URL } from '../../config/siteConfig';
import { invalidateCache, prefetchAdminCore, prefetchAdminRoute } from '../../utils/adminCache';

const NAV_ITEMS = [
  { name: 'Dashboard', path: '/admin', icon: <FaChartPie />, exact: true },
  { name: 'Clients', path: '/admin/clients', icon: <FaUsers /> },
  { name: 'Requests', path: '/admin/requests', icon: <FaEnvelope /> },
  { name: 'Leads & Follow-ups', path: '/admin/leads', icon: <FaBullseye /> },
  { name: 'Bill Generator', path: '/admin/billing', icon: <FaFileInvoiceDollar /> },
  { name: 'Trash Bin', path: '/admin/trash', icon: <FaTrash /> },
];

const AdminLayout = () => {
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [authChecking, setAuthChecking] = useState(true);
  const [wakingServer, setWakingServer] = useState(false);
  const [authUser, setAuthUser] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const verifySession = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!response.ok) {
        setAuthUser(null);
        return null;
      }
      const payload = await response.json();
      const user = payload?.user || null;
      setAuthUser(user);
      if (user) prefetchAdminCore();
      return user;
    } catch {
      setAuthUser(null);
      return null;
    }
  };

  useEffect(() => {
    sessionStorage.removeItem('krgo_admin_auth');
    let active = true;
    const wakeTimer = setTimeout(() => {
      if (active) setWakingServer(true);
    }, 3500);

    (async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
          method: 'GET',
          credentials: 'include',
        });
        if (!active) return;
        if (response.ok) {
          const payload = await response.json();
          const user = payload?.user || null;
          setAuthUser(user);
          if (user) prefetchAdminCore();
        } else {
          setAuthUser(null);
        }
      } catch {
        if (active) setAuthUser(null);
      } finally {
        clearTimeout(wakeTimer);
        if (active) {
          setWakingServer(false);
          setAuthChecking(false);
        }
      }
    })();

    return () => {
      active = false;
      clearTimeout(wakeTimer);
    };
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    setSubmitting(true);
    const wakeTimer = setTimeout(() => setWakingServer(true), 3500);

    try {
      const signInRes = await fetch(`${API_BASE_URL}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      if (!signInRes.ok) {
        setAuthError('Invalid email or password.');
        return;
      }

      const verifiedUser = await verifySession();
      if (!verifiedUser) {
        setAuthError('Signed in, but session cookie could not be verified.');
        return;
      }

      setPassword('');
    } catch {
      setAuthError('Unable to reach authentication server. Please try again.');
    } finally {
      clearTimeout(wakeTimer);
      setWakingServer(false);
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch(`${API_BASE_URL}/api/auth/sign-out`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Clear local UI session state even if network call fails
    } finally {
      sessionStorage.removeItem('krgo_admin_auth');
      invalidateCache();
      setAuthUser(null);
      setPassword('');
    }
  };

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.exact ? location.pathname === item.path : location.pathname.startsWith(item.path)
    ) || NAV_ITEMS[0];

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#060913] relative flex items-center justify-center p-4 overflow-hidden">
        <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[640px] h-[360px] rounded-full bg-[#00AEEF]/15 blur-[130px]" />
        <div className="relative z-10 flex flex-col items-center gap-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-900/80 border border-white/[0.1] flex items-center justify-center shadow-lg">
            <img src={logoImg} alt="KrGo" className="h-7 w-auto object-contain animate-pulse" />
          </div>
          <div>
            <p className="text-sm font-medium text-white">Verifying secure session...</p>
            {wakingServer && (
              <p className="text-xs text-[#00AEEF] mt-1 animate-pulse">
                Waking up API server (first cold start can take ~20–30s)...
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-screen bg-[#060913] relative flex items-center justify-center p-4 overflow-hidden">
        <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[680px] h-[380px] rounded-full bg-[#00AEEF]/15 blur-[140px]" />
        <div className="pointer-events-none absolute -bottom-40 right-1/4 w-[480px] h-[320px] rounded-full bg-indigo-500/10 blur-[140px]" />

        <div className="relative z-10 max-w-md w-full bg-slate-900/70 backdrop-blur-2xl border border-white/[0.1] rounded-3xl p-8 shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
          <div className="text-center mb-8">
            <div className="mx-auto mb-4 w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.1] flex items-center justify-center">
              <img src={logoImg} alt="KrGo Logo" className="h-7 w-auto object-contain" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">
              Kr<span className="text-[#00AEEF]">Go</span> Command Center
            </h1>
            <p className="text-slate-400 text-sm mt-1.5">
              Sign in with your verified administrator account.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@krgo.in"
                autoComplete="email"
                className="w-full px-4 py-3 bg-slate-950/75 border border-white/[0.1] rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00AEEF] focus:ring-1 focus:ring-[#00AEEF]/40 transition-all"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                autoComplete="current-password"
                className="w-full px-4 py-3 bg-slate-950/75 border border-white/[0.1] rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00AEEF] focus:ring-1 focus:ring-[#00AEEF]/40 transition-all"
                required
              />
            </div>
            {authError && (
              <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-xl px-3.5 py-2.5">
                {authError}
              </p>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-[#00AEEF] hover:bg-[#0099D6] disabled:opacity-60 text-slate-950 font-semibold text-sm rounded-xl transition-all shadow-[0_0_25px_rgba(0,174,239,0.35)]"
            >
              {submitting ? (wakingServer ? 'Waking up server...' : 'Signing in...') : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#060913] text-slate-100 overflow-hidden font-sans print:h-auto print:bg-white print:block">
      {/* Sidebar */}
      <aside
        className={`bg-slate-950/80 backdrop-blur-2xl border-r border-white/[0.07] transition-all duration-300 flex flex-col print:hidden ${
          sidebarOpen ? 'w-64' : 'w-20'
        }`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-white/[0.07]">
          {sidebarOpen && (
            <div className="flex items-center gap-2.5 pl-1">
              <img src={logoImg} alt="KrGo Logo" className="h-7 w-auto object-contain" />
              <div className="flex items-baseline gap-1.5">
                <span className="text-lg font-bold text-white tracking-tight">
                  Kr<span className="text-[#00AEEF]">Go</span>
                </span>
                <span className="text-[10px] text-slate-400 font-semibold tracking-widest uppercase">
                  OS
                </span>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="text-slate-400 hover:text-white transition-colors p-2 rounded-xl hover:bg-white/[0.06] mx-auto"
            aria-label="Toggle sidebar"
          >
            <FaBars size={16} />
          </button>
        </div>

        <nav className="flex-1 py-5 px-3 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.name}
              to={item.path}
              end={item.exact}
              onMouseEnter={() => prefetchAdminRoute(item.path)}
              onFocus={() => prefetchAdminRoute(item.path)}
              className={({ isActive }) =>
                `group flex items-center px-3 py-2.5 rounded-xl text-sm transition-all duration-200 ${
                  isActive
                    ? 'bg-[#00AEEF]/12 text-[#00AEEF] border border-[#00AEEF]/25 shadow-[inset_0_0_16px_rgba(0,174,239,0.08)] font-medium'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-white border border-transparent'
                }`
              }
            >
              <div className="flex-shrink-0 text-base">{item.icon}</div>
              {sidebarOpen && <span className="ml-3.5 truncate">{item.name}</span>}
            </NavLink>
          ))}

          {sidebarOpen && (
            <div className="pt-4 mt-4 border-t border-white/[0.06]">
              <div className="px-3 py-2.5 rounded-xl bg-indigo-500/[0.06] border border-indigo-400/15 flex items-center justify-between">
                <div className="flex items-center gap-2.5 text-xs text-slate-300">
                  <FaRobot className="text-indigo-400" />
                  <span>AI Engine</span>
                </div>
                <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-400/20">
                  Phase 3
                </span>
              </div>
            </div>
          )}
        </nav>

        <div className="p-3 border-t border-white/[0.07]">
          {sidebarOpen && (
            <div className="mb-2.5 px-2.5 py-2 rounded-xl bg-white/[0.03] border border-white/[0.06]">
              <p className="text-xs text-slate-200 font-medium truncate" title={authUser.email}>
                {authUser.name || authUser.email}
              </p>
              <p className="text-[11px] text-slate-400 truncate">{authUser.email}</p>
              {authUser.role && (
                <span className="inline-flex items-center gap-1 mt-1.5 text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-md bg-[#00AEEF]/10 text-[#00AEEF] border border-[#00AEEF]/20">
                  <FaShieldAlt className="text-[9px]" /> {authUser.role}
                </span>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className={`flex items-center text-red-400/90 hover:text-red-300 hover:bg-red-500/10 w-full px-3 py-2.5 rounded-xl text-sm transition-colors ${
              !sidebarOpen ? 'justify-center' : ''
            }`}
          >
            <FaSignOutAlt size={15} />
            {sidebarOpen && <span className="ml-3 font-medium">Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto bg-[#060913] relative print:static print:bg-white print:overflow-visible print:w-full print:p-0">
        {/* Ambient Aura */}
        <div className="pointer-events-none fixed top-0 right-0 left-64 h-72 bg-gradient-to-b from-[#00AEEF]/[0.06] via-indigo-500/[0.03] to-transparent blur-2xl print:hidden" />

        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 h-16 px-6 sm:px-8 flex items-center justify-between bg-[#060913]/80 backdrop-blur-xl border-b border-white/[0.06] print:hidden">
          <div className="flex items-center gap-2.5 text-sm">
            <span className="text-slate-500">Admin</span>
            <span className="text-slate-600">/</span>
            <span className="text-slate-200 font-medium">{currentNav.name}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              RBAC + RLS Active
            </span>
          </div>
        </header>

        <div className="relative z-10 p-6 sm:p-8 max-w-7xl mx-auto print:p-0 print:max-w-none print:m-0">
          <Outlet context={{ authUser }} />
        </div>
      </main>
    </div>
  );
};

export default AdminLayout;
