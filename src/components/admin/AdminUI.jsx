import React, { useEffect } from 'react';
import { FaSyncAlt } from 'react-icons/fa';

export const AdminPageHeader = ({
  title,
  subtitle,
  badge,
  onRefresh,
  refreshing = false,
  actions,
}) => (
  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-800/80">
    <div>
      <div className="flex flex-wrap items-center gap-2.5">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white">
          {title}
        </h1>
        {badge}
      </div>
      {subtitle && (
        <p className="text-slate-400 text-xs sm:text-sm mt-1 max-w-2xl">{subtitle}</p>
      )}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 transition-colors disabled:opacity-50"
          title="Refresh data"
        >
          <FaSyncAlt className={refreshing ? 'animate-spin text-[#00AEEF]' : 'text-slate-400'} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      )}
      {actions}
    </div>
  </div>
);

export const AdminErrorBanner = ({ message, onDismiss }) => {
  if (!message) return null;
  return (
    <div className="mb-5 flex items-center justify-between gap-3 bg-red-950/50 border border-red-800/70 text-red-300 px-4 py-2.5 rounded-lg text-sm">
      <span>{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs text-red-300/80 hover:text-white px-2 py-0.5 rounded hover:bg-red-900/40"
        >
          Dismiss
        </button>
      )}
    </div>
  );
};

export const AdminStatCard = ({ title, value, icon, sublabel }) => (
  <div className="rounded-lg bg-[#0d1320] border border-slate-800 hover:border-slate-700 p-4 transition-colors">
    <div className="flex items-center justify-between gap-3 mb-2.5">
      <span className="text-xs font-medium text-slate-400">{title}</span>
      <span className="text-slate-400 text-sm">{icon}</span>
    </div>
    <div className="text-2xl font-semibold text-white tabular-nums">{value}</div>
    {sublabel && <div className="text-[11px] text-slate-500 mt-1">{sublabel}</div>}
  </div>
);

export const AdminSkeleton = ({ variant = 'cards', count = 5 }) => {
  if (variant === 'stats') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className="h-24 rounded-lg bg-[#0d1320] border border-slate-800 p-4 animate-pulse"
          >
            <div className="h-3 w-20 rounded bg-slate-800 mb-4" />
            <div className="h-6 w-14 rounded bg-slate-800" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'table') {
    return (
      <div className="rounded-lg bg-[#0d1320] border border-slate-800 overflow-hidden animate-pulse">
        <div className="h-10 bg-slate-900/80 border-b border-slate-800" />
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between gap-4 px-4 py-3.5 border-b border-slate-800/60 last:border-b-0"
          >
            <div className="space-y-2 flex-1">
              <div className="h-3.5 w-44 rounded bg-slate-800" />
              <div className="h-3 w-28 rounded bg-slate-800/70" />
            </div>
            <div className="h-3.5 w-28 rounded bg-slate-800/70 hidden md:block" />
            <div className="h-7 w-16 rounded bg-slate-800" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-3 animate-pulse">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-28 rounded-lg bg-[#0d1320] border border-slate-800 p-5 space-y-2.5"
        >
          <div className="h-4 w-44 rounded bg-slate-800" />
          <div className="h-3 w-64 rounded bg-slate-800/70" />
          <div className="h-8 w-full rounded bg-slate-900" />
        </div>
      ))}
    </div>
  );
};

export const AdminEmptyState = ({ icon, title, description, action }) => (
  <div className="rounded-lg bg-[#0d1320] border border-slate-800 p-10 text-center">
    {icon && (
      <div className="mx-auto mb-3 w-10 h-10 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-400 text-lg">
        {icon}
      </div>
    )}
    <h3 className="text-sm font-medium text-white">{title}</h3>
    {description && (
      <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">{description}</p>
    )}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const AdminModal = ({ open, onClose, maxWidth = 'max-w-lg', children }) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`w-full ${maxWidth} bg-[#0d1320] border border-slate-800 rounded-lg shadow-2xl overflow-hidden`}
      >
        {children}
      </div>
    </div>
  );
};

export const inputClassName =
  'w-full px-3 py-2 bg-[#080c15] border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00AEEF] transition-colors';

export const labelClassName = 'block text-xs font-medium text-slate-400 mb-1.5';
