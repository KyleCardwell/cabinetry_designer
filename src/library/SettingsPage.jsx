import { useState } from 'react';
import SettingsView from '../elevation/components/settings/SettingsView.jsx';
import { Input } from '../ui/index.js';
import WorkspaceSourceBar, { useSandboxHidden, useShopReadOnly } from './WorkspaceSourceBar.jsx';

/** `/settings`: the shop standard (SPEC-DB4 g; moved up from plan round D5). */
export default function SettingsPage() {
  const readOnly = useShopReadOnly();
  const sandboxHidden = useSandboxHidden();
  const [query, setQuery] = useState('');
  return (
    <div className="h-full min-h-0 overflow-hidden">
      <div className="mx-auto flex h-full min-h-0 max-w-5xl flex-col">
        <header className="shrink-0 p-6">
          <h1 className="mb-4 text-xs font-medium uppercase tracking-[0.18em] text-blue-400">Shop settings</h1>
          <WorkspaceSourceBar />
          <Input
            type="search"
            aria-label="Search settings"
            placeholder="Search settings"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setQuery('');
              }
            }}
          />
        </header>
        {!sandboxHidden && <SettingsView level="team" disabled={readOnly} query={query} onClearFilters={() => setQuery('')} />}
      </div>
    </div>
  );
}
