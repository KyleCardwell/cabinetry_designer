export default function Card({ media, title, detail, badges, actions, open, onToggle, children, className = '', ...props }) {
  const expanded = !onToggle || Boolean(open);
  return (
    <div {...props} className={`overflow-hidden rounded border border-gray-600 bg-gray-800 ${className}`.trim()}>
      <div className={`flex items-start justify-between gap-3 p-3${expanded ? ' bg-gray-700/50' : ''}`}>
        {media && <div className="shrink-0">{media}</div>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {onToggle ? (
              <button type="button" onClick={onToggle} aria-expanded={expanded} className="text-left text-sm font-semibold text-gray-100">
                <span aria-hidden="true">{expanded ? '▾' : '▸'}</span> {title}
              </button>
            ) : <span className="text-sm font-semibold text-gray-100">{title}</span>}
            {badges}
          </div>
          {detail && <div className="mt-1 text-xs text-gray-400">{detail}</div>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {expanded && children && <div className="border-t border-gray-700 p-3">{children}</div>}
    </div>
  );
}
