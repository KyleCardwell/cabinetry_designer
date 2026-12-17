const TONES = {
  info: 'border-blue-500/60 bg-blue-500/10 text-blue-200',
  warn: 'border-amber-500/60 bg-amber-500/10 text-amber-100',
  error: 'border-red-500/60 bg-red-500/10 text-red-200',
};

export default function Notice({ tone = 'info', actions, children, className = '', ...props }) {
  return (
    <div
      role={tone === 'warn' || tone === 'error' ? 'alert' : undefined}
      {...props}
      className={`flex flex-wrap items-center gap-3 rounded border px-3 py-2 text-sm ${TONES[tone]} ${className}`.trim()}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
