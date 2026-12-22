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
  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-7">
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
          {title}
        </h1>
        {badge}
      </div>
      {subtitle && (
        <p className="text-slate-400 text-sm mt-1.5 max-w-2xl">{subtitle}</p>
      )}
    </div>
    <div className="flex flex-wrap items-center gap-2.5">
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 hover:text-white border border-white/[0.08] transition-all disabled:opacity-50"
          title="Sync latest data"
        >
          <FaSyncAlt className={refreshing ? 'animate-spin text-[#00AEEF]' : 'text-slate-400'} />
          <span>{refreshing ? 'Syncing...' : 'Sync'}</span>
        </button>
      )}
      {actions}
    </div>
  </div>
);

export const AdminErrorBanner = ({ message, onDismiss }) => {
  if (!message) return null;
  return (
    <div className="mb-6 flex items-center justify-between gap-3 bg-red-500/10 border border-red-500/25 text-red-300 px-4 py-3 rounded-xl text-sm backdrop-blur-md">
      <span>{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs text-red-300/80 hover:text-red-200 px-2 py-0.5 rounded-lg hover:bg-red-500/10"
        >
          Dismiss
        </button>
      )}
    </div>
  );
};

export const AdminStatCard = ({ title, value, icon, accentClass = 'from-[#00AEEF]/20 to-transparent', borderClass = 'border-white/[0.08] hover:border-[#00AEEF]/40', sublabel }) => (
  <div
    className={`group relative overflow-hidden rounded-2xl bg-slate-900/60 backdrop-blur-xl border ${borderClass} p-5 transition-all duration-300 hover:-translate-y-0.5 shadow-[0_8px_30px_rgb(0,0,0,0.28)]`}
  >
    <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${accentClass} opacity-40 group-hover:opacity-70 transition-opacity`} />
    <div className="relative z-10 flex items-start justify-between gap-3 mb-4">
      <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
        {title}
      </span>
      <div className="w-9 h-9 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-base">
        {icon}
      </div>
    </div>
    <div className="relative z-10 text-3xl font-semibold tracking-tight text-white tabular-nums">
      {value}
    </div>
    {sublabel && (
      <div className="relative z-10 text-[11px] text-slate-400 mt-1.5">{sublabel}</div>
    )}
  </div>
);

export const AdminSkeleton = ({ variant = 'cards', count = 5 }) => {
  if (variant === 'stats') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-8">
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className="h-32 rounded-2xl bg-slate-900/50 border border-white/[0.06] p-5 animate-pulse"
          >
            <div className="flex justify-between items-center mb-5">
              <div className="h-3 w-20 rounded bg-white/[0.07]" />
              <div className="h-8 w-8 rounded-xl bg-white/[0.07]" />
            </div>
            <div className="h-7 w-16 rounded bg-white/[0.09]" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'table') {
    return (
      <div className="rounded-2xl bg-slate-900/60 border border-white/[0.08] overflow-hidden animate-pulse">
        <div className="h-12 bg-white/[0.03] border-b border-white/[0.06]" />
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/[0.05] last:border-b-0"
          >
            <div className="space-y-2 flex-1">
              <div className="h-4 w-44 rounded bg-white/[0.08]" />
              <div className="h-3 w-28 rounded bg-white/[0.05]" />
            </div>
            <div className="h-4 w-32 rounded bg-white/[0.06] hidden md:block" />
            <div className="h-8 w-20 rounded-xl bg-white/[0.06]" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 animate-pulse">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-36 rounded-2xl bg-slate-900/60 border border-white/[0.08] p-6 space-y-3"
        >
          <div className="h-5 w-48 rounded bg-white/[0.08]" />
          <div className="h-3 w-64 rounded bg-white/[0.05]" />
          <div className="h-12 w-full rounded-xl bg-white/[0.04]" />
        </div>
      ))}
    </div>
  );
};

export const AdminEmptyState = ({ icon, title, description, action }) => (
  <div className="rounded-2xl bg-slate-900/50 backdrop-blur-xl border border-white/[0.08] p-12 text-center">
    {icon && (
      <div className="mx-auto mb-4 w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-slate-400 text-xl">
        {icon}
      </div>
    )}
    <h3 className="text-base font-medium text-white">{title}</h3>
    {description && (
      <p className="text-sm text-slate-400 mt-1 max-w-md mx-auto">{description}</p>
    )}
    {action && <div className="mt-5">{action}</div>}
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
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`w-full ${maxWidth} bg-[#0b1120]/95 border border-white/[0.1] rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden`}
      >
        {children}
      </div>
    </div>
  );
};

export const inputClassName =
  'w-full px-3.5 py-2.5 bg-slate-950/70 border border-white/[0.1] rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00AEEF] focus:ring-1 focus:ring-[#00AEEF]/40 transition-all';

export const labelClassName = 'block text-xs font-medium text-slate-400 mb-1.5';
