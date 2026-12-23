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
  FaRobot,
} from 'react-icons/fa';
import logoImg from '../../assets/logo.png';
import { API_BASE_URL } from '../../config/siteConfig';
import { invalidateCache, prefetchAdminCore, prefetchAdminRoute } from '../../utils/adminCache';

const SESSION_USER_KEY = 'krgo_admin_session_user';

const NAV_ITEMS = [
  { name: 'Dashboard', path: '/admin', icon: <FaChartPie />, exact: true },
  { name: 'Clients', path: '/admin/clients', icon: <FaUsers /> },
  { name: 'Requests', path: '/admin/requests', icon: <FaEnvelope /> },
  { name: 'Leads & Follow-ups', path: '/admin/leads', icon: <FaBullseye /> },
  { name: 'Bill Generator', path: '/admin/billing', icon: <FaFileInvoiceDollar /> },
  { name: 'AI & Email', path: '/admin/ai', icon: <FaRobot /> },
  { name: 'Trash Bin', path: '/admin/trash', icon: <FaTrash /> },
];

function readCachedUser() {
  try {
    const raw = sessionStorage.getItem(SESSION_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(user) {
  try {
    if (user) {
      sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
    } else {
      sessionStorage.removeItem(SESSION_USER_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

const AdminLayout = () => {
  const location = useLocation();
  const cachedUser = readCachedUser();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [authChecking, setAuthChecking] = useState(!cachedUser);
  const [wakingServer, setWakingServer] = useState(false);
  const [authUser, setAuthUser] = useState(cachedUser);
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
        writeCachedUser(null);
        return null;
      }
      const payload = await response.json();
      const user = payload?.user || null;
      setAuthUser(user);
      writeCachedUser(user);
      if (user) prefetchAdminCore();
      return user;
    } catch {
      setAuthUser(null);
      writeCachedUser(null);
      return null;
    }
  };

  useEffect(() => {
    sessionStorage.removeItem('krgo_admin_auth');
    if (cachedUser) {
      prefetchAdminCore();
    }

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
          writeCachedUser(user);
          if (user) prefetchAdminCore();
        } else {
          setAuthUser(null);
          writeCachedUser(null);
        }
      } catch {
        if (active && !cachedUser) setAuthUser(null);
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
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
      writeCachedUser(null);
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
      <div className="min-h-screen bg-[#080c15] flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <img src={logoImg} alt="KrGo" className="h-10 w-auto object-contain" />
          <p className="text-sm text-slate-300">Checking session...</p>
          {wakingServer && (
            <p className="text-xs text-[#00AEEF]">
              Waking up API server (first cold start can take ~20–30s)...
            </p>
          )}
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-screen bg-[#080c15] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-[#0d1320] border border-slate-800 rounded-lg p-8 shadow-xl">
          <div className="text-center mb-7">
            <img src={logoImg} alt="KrGo Logo" className="h-10 w-auto object-contain mx-auto mb-3" />
            <h1 className="text-2xl font-semibold text-white">
              Kr<span className="text-[#00AEEF]">Go</span> Admin
            </h1>
            <p className="text-slate-400 text-sm mt-1">Sign in to manage clients, leads, and billing.</p>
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
                className="w-full px-3.5 py-2.5 bg-[#080c15] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00AEEF]"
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
                className="w-full px-3.5 py-2.5 bg-[#080c15] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00AEEF]"
                required
              />
            </div>
            {authError && (
              <p className="text-xs text-red-300 bg-red-950/60 border border-red-800/70 rounded-lg px-3 py-2">
                {authError}
              </p>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 bg-[#00AEEF] hover:bg-[#0099D6] disabled:opacity-60 text-slate-950 font-semibold text-sm rounded-lg transition-colors"
            >
              {submitting ? (wakingServer ? 'Waking up server...' : 'Signing in...') : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#080c15] text-slate-100 overflow-hidden font-sans print:h-auto print:bg-white print:block">
      {/* Sidebar */}
      <aside
        className={`bg-[#0b101b] border-r border-slate-800 transition-all duration-200 flex flex-col flex-shrink-0 print:hidden ${
          sidebarOpen ? 'w-60' : 'w-14'
        }`}
      >
        <div
          className={`h-16 flex items-center border-b border-slate-800 ${
            sidebarOpen ? 'justify-between px-4' : 'justify-center px-1.5'
          }`}
        >
          {sidebarOpen ? (
            <div className="flex items-center gap-2.5">
              <img src={logoImg} alt="KrGo Logo" className="h-9 w-auto object-contain" />
              <span className="text-xl font-bold text-white tracking-tight">
                Kr<span className="text-[#00AEEF]">Go</span>
              </span>
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="text-slate-400 hover:text-white transition-colors p-2 rounded-lg hover:bg-slate-800/80"
            aria-label="Toggle sidebar"
          >
            <FaBars size={16} />
          </button>
        </div>

        <nav className={`flex-1 py-4 space-y-1 overflow-y-auto ${sidebarOpen ? 'px-2.5' : 'px-1.5'}`}>
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.name}
              to={item.path}
              end={item.exact}
              onMouseEnter={() => prefetchAdminRoute(item.path)}
              onFocus={() => prefetchAdminRoute(item.path)}
              title={!sidebarOpen ? item.name : undefined}
              className={({ isActive }) =>
                `flex items-center rounded-lg text-sm transition-colors ${
                  sidebarOpen ? 'px-3 py-2.5 gap-3' : 'justify-center py-2.5 px-1'
                } ${
                  isActive
                    ? 'bg-[#00AEEF]/15 text-[#00AEEF] font-medium'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
                }`
              }
            >
              <span className="flex-shrink-0 text-base">{item.icon}</span>
              {sidebarOpen && <span className="truncate">{item.name}</span>}
            </NavLink>
          ))}
        </nav>

        <div className={`border-t border-slate-800 ${sidebarOpen ? 'p-3' : 'p-1.5'}`}>
          {sidebarOpen && (
            <div className="mb-2 px-2 py-1.5">
              <p className="text-xs text-slate-200 font-medium truncate" title={authUser.email}>
                {authUser.name || authUser.email}
              </p>
              <p className="text-[11px] text-slate-500 truncate">{authUser.email}</p>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            title={!sidebarOpen ? 'Sign Out' : undefined}
            className={`flex items-center text-red-400 hover:text-red-300 hover:bg-red-950/40 w-full rounded-lg text-sm transition-colors ${
              sidebarOpen ? 'px-3 py-2 gap-3' : 'justify-center py-2.5 px-1'
            }`}
          >
            <FaSignOutAlt size={15} />
            {sidebarOpen && <span className="font-medium">Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto bg-[#080c15] relative print:static print:bg-white print:overflow-visible print:w-full print:p-0">
        <header className="sticky top-0 z-30 h-14 px-5 sm:px-8 flex items-center justify-between bg-[#080c15]/95 backdrop-blur-sm border-b border-slate-800/80 print:hidden">
          <div className="flex items-center gap-2 text-xs sm:text-sm">
            <span className="text-slate-500">KrGo</span>
            <span className="text-slate-600">/</span>
            <span className="text-slate-200 font-medium">{currentNav.name}</span>
          </div>
        </header>

        <div className="p-5 sm:p-8 max-w-7xl mx-auto print:p-0 print:max-w-none print:m-0">
          <Outlet context={{ authUser }} />
        </div>
      </main>
    </div>
  );
};

export default AdminLayout;
