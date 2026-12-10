import { useEffect, useRef, useState } from 'react';
import { ITEM_KINDS, SHAPE_KINDS } from '../model/constants.js';

export default function ItemsMenu({ shapes, tool, itemShapeId, onPick, onCancel }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef(null);
  const items = shapes.filter((shape) => ITEM_KINDS.includes(shape.kind) && !shape.archived)
    .sort((a, b) => a.name.localeCompare(b.name));
  const active = tool === 'item';
  const picked = items.find((shape) => shape.id === itemShapeId);
  const visible = items.filter((shape) => shape.name.toLowerCase().includes(search.trim().toLowerCase()));

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (!ref.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        onCancel();
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open, onCancel]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setSearch('');
          setOpen((value) => !value);
        }}
        className={`rounded px-3 py-1.5 text-sm transition-colors ${
          active ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
        }`}
      >
        {active ? `Items: ${picked?.name ?? 'Item'}` : 'Items'} ▾
      </button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-20 mt-1 min-w-64 max-h-80 overflow-y-auto rounded border border-gray-700 bg-gray-900 py-1 shadow-lg">
          {items.length > 12 && (
            <input
              type="search"
              aria-label="Search item shapes"
              placeholder="Search items"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="m-2 rounded border border-gray-700 bg-gray-800 px-2 py-1 text-sm text-gray-200"
            />
          )}
          {items.length === 0 && (
            <button type="button" role="menuitem" disabled className="block w-full px-3 py-1.5 text-left text-sm text-gray-300 disabled:cursor-not-allowed disabled:opacity-40">
              No item shapes yet — Shapes → Add starter fixtures
            </button>
          )}
          {ITEM_KINDS.map((kind) => {
            const group = visible.filter((shape) => shape.kind === kind);
            if (group.length === 0) return null;
            return (
              <div key={kind} role="group" aria-label={SHAPE_KINDS[kind]}>
                <div className="px-3 py-1 text-xs text-gray-400">{SHAPE_KINDS[kind]}</div>
                {group.map((shape) => (
                  <button
                    key={shape.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onPick(shape.id);
                      setOpen(false);
                    }}
                    className={`block w-full px-3 py-1.5 text-left text-sm ${
                      active && itemShapeId === shape.id ? 'bg-blue-600/30 text-white' : 'text-gray-300 hover:bg-gray-700'
                    }`}
                  >
                    {shape.name}
                  </button>
                ))}
              </div>
            );
          })}
          {items.length > 0 && visible.length === 0 && (
            <div className="px-3 py-1.5 text-sm text-gray-400">No matching items</div>
          )}
        </div>
      )}
    </div>
  );
}
