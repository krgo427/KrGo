import React, { useState, useEffect } from 'react';
import { Outlet, NavLink } from 'react-router-dom';
import { FaChartPie, FaUsers, FaEnvelope, FaBullseye, FaFileInvoiceDollar, FaBars, FaTimes, FaTrash } from 'react-icons/fa';
import logoImg from '../../assets/logo.png';
import { API_BASE_URL } from '../../config/siteConfig';

const AdminLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [authChecking, setAuthChecking] = useState(true);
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
      return user;
    } catch {
      setAuthUser(null);
      return null;
    }
  };

  useEffect(() => {
    sessionStorage.removeItem('krgo_admin_auth');
    let active = true;
    (async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
          method: 'GET',
          credentials: 'include',
        });
        if (!active) return;
        if (response.ok) {
          const payload = await response.json();
          setAuthUser(payload?.user || null);
        } else {
          setAuthUser(null);
        }
      } catch {
        if (active) setAuthUser(null);
      } finally {
        if (active) setAuthChecking(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError('');
    setSubmitting(true);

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
      setAuthUser(null);
      setPassword('');
    }
  };

  const navItems = [
    { name: 'Dashboard', path: '/admin', icon: <FaChartPie />, exact: true },
    { name: 'Clients', path: '/admin/clients', icon: <FaUsers /> },
    { name: 'Requests', path: '/admin/requests', icon: <FaEnvelope /> },
    { name: 'Leads & Follow-ups', path: '/admin/leads', icon: <FaBullseye /> },
    { name: 'Bill Generator', path: '/admin/billing', icon: <FaFileInvoiceDollar /> },
    { name: 'Trash Bin', path: '/admin/trash', icon: <FaTrash /> },
  ];

  if (authChecking) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4 text-gray-400 text-sm">
        Checking session...
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-gray-900 border border-gray-800 rounded-2xl p-8 shadow-2xl">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold text-white mb-2">Admin Portal</h1>
            <p className="text-gray-400">Sign in to access the KrGo admin area.</p>
          </div>
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Admin Email"
                autoComplete="email"
                className="w-full px-4 py-3 bg-gray-800 border border-gray-700 rounded-xl text-white focus:outline-none focus:border-[#00AEEF] focus:ring-1 focus:ring-[#00AEEF] transition-colors"
                required
              />
            </div>
            <div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                autoComplete="current-password"
                className="w-full px-4 py-3 bg-gray-800 border border-gray-700 rounded-xl text-white focus:outline-none focus:border-[#00AEEF] focus:ring-1 focus:ring-[#00AEEF] transition-colors"
                required
              />
            </div>
            {authError && (
              <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
                {authError}
              </p>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-[#00AEEF] hover:bg-[#0095CC] disabled:opacity-60 text-white font-semibold rounded-xl transition-colors shadow-[0_0_15px_rgba(0,174,239,0.4)]"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-gray-950 text-gray-100 overflow-hidden font-sans print:h-auto print:bg-white print:block">
      {/* Sidebar */}
      <aside
        className={`bg-gray-900 border-r border-gray-800 transition-all duration-300 flex flex-col print:hidden ${
          sidebarOpen ? 'w-64' : 'w-20'
        }`}
      >
        <div className="h-20 flex items-center justify-between px-6 border-b border-gray-800">
          {sidebarOpen && (
            <div className="flex items-center gap-2">
              <img src={logoImg} alt="KrGo Logo" className="h-8 w-auto object-contain" />
              <span className="text-xl font-black text-white tracking-tighter" style={{ fontFamily: 'Inter, sans-serif' }}>
                Kr<span className="text-[#00AEEF]">Go</span>
                <span className="text-xs text-gray-400 ml-1.5 font-semibold tracking-widest uppercase">Admin</span>
              </span>
            </div>
          )}
          <button 
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="text-gray-400 hover:text-white transition-colors p-2 rounded-lg hover:bg-gray-800"
          >
            <FaBars size={20} />
          </button>
        </div>
        
        <nav className="flex-1 py-6 px-3 space-y-2 overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.name}
              to={item.path}
              end={item.exact}
              className={({ isActive }) =>
                `flex items-center px-3 py-3 rounded-xl transition-all duration-200 ${
                  isActive
                    ? 'bg-[#00AEEF]/10 text-[#00AEEF] border border-[#00AEEF]/20 shadow-[inset_0_0_10px_rgba(0,174,239,0.1)]'
                    : 'text-gray-400 hover:bg-gray-800 hover:text-white'
                }`
              }
            >
              <div className="flex-shrink-0 text-lg">{item.icon}</div>
              {sidebarOpen && <span className="ml-4 font-medium">{item.name}</span>}
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-gray-800">
          {sidebarOpen && (
            <div className="mb-2 px-1">
              <p className="text-xs text-gray-400 truncate" title={authUser.email}>
                {authUser.email}
              </p>
              {authUser.role && (
                <span className="inline-block mt-1 text-[10px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded bg-[#00AEEF]/10 text-[#00AEEF] border border-[#00AEEF]/20">
                  {authUser.role}
                </span>
              )}
            </div>
          )}
          <button 
            onClick={handleLogout}
            className={`flex items-center text-red-400 hover:text-red-300 hover:bg-red-400/10 w-full p-3 rounded-xl transition-colors ${!sidebarOpen ? 'justify-center' : ''}`}
          >
            <FaTimes size={18} />
            {sidebarOpen && <span className="ml-4 font-medium">Logout</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto bg-gray-950 relative print:static print:bg-white print:overflow-visible print:w-full print:p-0">
        <div className="p-8 max-w-7xl mx-auto print:p-0 print:max-w-none print:m-0">
          <Outlet />
        </div>
      </main>
    </div>
  );
};

export default AdminLayout;
