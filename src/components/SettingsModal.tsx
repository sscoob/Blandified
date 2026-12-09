import { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CloudDownload,
  CloudUpload,
  Download,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  buildExportPayload,
  parseImportPayload,
  syncPullGist,
  syncPushGist,
} from '../lib/storage';
import type { AppSettings, PersistedData } from '../types';

interface SettingsModalProps {
  data: PersistedData;
  storagePersisted: boolean;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onReplaceData: (next: PersistedData) => void;
  onResetAll: () => void;
}

function ToggleRow({
  title,
  subtitle,
  checked,
  onToggle,
}: {
  title: string;
  subtitle: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      role="switch"
      aria-checked={checked}
      className="flex w-full items-center justify-between gap-3 py-3 text-left"
    >
      <div>
        <div className="text-sm font-medium text-[var(--text)]">{title}</div>
        <div className="text-xs text-[var(--text-muted)]">{subtitle}</div>
      </div>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-[var(--accent)]' : 'bg-[var(--surface-active)]'
        }`}
        style={{ border: '1px solid var(--border-strong)' }}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}

export function SettingsModal({
  data,
  storagePersisted,
  onClose,
  onUpdateSettings,
  onReplaceData,
  onResetAll,
}: SettingsModalProps) {
  const { settings } = data;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [gistOpen, setGistOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const handleExport = () => {
    const json = buildExportPayload(data);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blandified-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg({ kind: 'ok', text: 'Exported progress JSON backup.' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportPayload(text, settings);
      onReplaceData(imported);
      setStatusMsg({
        kind: 'ok',
        text: `Imported progress (${Object.keys(imported.countries).length} countries).`,
      });
    } catch (err) {
      const isJsonError =
        err instanceof SyntaxError ||
        (err instanceof Error && err.message.toLowerCase().includes('json'));
      setStatusMsg({
        kind: 'err',
        text: isJsonError
          ? "That file doesn't look like a valid Blandified backup (bad JSON)."
          : "Could not read the backup file. Make sure it's a Blandified JSON export.",
      });
    }
  };

  const handleGistPush = async () => {
    setSyncing(true);
    setStatusMsg(null);
    try {
      const { gistId } = await syncPushGist(data, settings.gistToken, settings.gistId);
      onUpdateSettings({ gistId, lastGistSync: Date.now() });
      setStatusMsg({ kind: 'ok', text: `Backed up to private Gist (${gistId.slice(0, 8)}...).` });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text:
          err instanceof TypeError
            ? 'No network connection. Check your internet and try again.'
            : err instanceof Error
              ? err.message
              : 'Gist backup failed. Try again.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleGistPull = async () => {
    setSyncing(true);
    setStatusMsg(null);
    try {
      const pulled = await syncPullGist(settings.gistToken, settings.gistId, settings);
      pulled.settings.lastGistSync = Date.now();
      onReplaceData(pulled);
      setStatusMsg({ kind: 'ok', text: 'Restored progress from private Gist.' });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text:
          err instanceof TypeError
            ? 'No network connection. Check your internet and try again.'
            : err instanceof Error
              ? err.message
              : 'Gist restore failed. Try again.',
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="surface-static animate-sheet-up flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex shrink-0 items-center justify-between px-5 py-4 backdrop-blur-xl"
          style={{
            backgroundColor: 'var(--header-bg)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <h2 id="settings-modal-title" className="text-base font-semibold text-[var(--text)]">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="btn-press flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-4 safe-bottom">
          <section className="flex flex-col gap-2">
            <h3 className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              Appearance
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'dark' })}
                className={`btn-press flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-medium ${
                  settings.theme === 'dark'
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--text)]'
                }`}
              >
                <Moon className="h-4 w-4" strokeWidth={1.8} />
                OLED Dark
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'light' })}
                className={`btn-press flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-medium ${
                  settings.theme === 'light'
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--text)]'
                }`}
              >
                <Sun className="h-4 w-4" strokeWidth={1.8} />
                Light
              </button>
            </div>
          </section>

          <section className="divide-y divide-[var(--border)]">
            <ToggleRow
              title="Atlas: Include Territories (+35)"
              subtitle="Adds Taiwan, Kosovo, Hong Kong, Puerto Rico, Greenland, and more"
              checked={settings.includeTerritories}
              onToggle={() =>
                onUpdateSettings({ includeTerritories: !settings.includeTerritories })
              }
            />
            <ToggleRow
              title="Sound Effects"
              subtitle="Subtle synthesized ticks and chimes"
              checked={settings.soundEnabled}
              onToggle={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
            />
            <ToggleRow
              title="Atlas: Flag Hint in Locate on Map"
              subtitle="Show country flag beside name while locating on the map"
              checked={settings.showFlagInMapLocate}
              onToggle={() =>
                onUpdateSettings({ showFlagInMapLocate: !settings.showFlagInMapLocate })
              }
            />
          </section>

          <section className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                Backup &amp; Sync
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                <ShieldCheck
                  className={`h-3.5 w-3.5 ${
                    storagePersisted ? 'text-[var(--success)]' : 'text-[var(--text-dim)]'
                  }`}
                />
                {storagePersisted ? 'Persistent storage active' : 'Local IndexedDB'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="btn-press flex items-center justify-center gap-2 rounded-xl bg-[var(--surface-subtle)] py-2.5 text-xs font-medium text-[var(--text)]"
                style={{ border: '1px solid var(--border-card)' }}
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.9} />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-press flex items-center justify-center gap-2 rounded-xl bg-[var(--surface-subtle)] py-2.5 text-xs font-medium text-[var(--text)]"
                style={{ border: '1px solid var(--border-card)' }}
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={1.9} />
                Import JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>

            <div
              className="rounded-2xl bg-[var(--surface-subtle)] p-3.5"
              style={{ border: '1px solid var(--border-card)' }}
            >
              <button
                type="button"
                onClick={() => setGistOpen((o) => !o)}
                className="flex w-full items-center justify-between text-left"
              >
                <div>
                  <div className="text-xs font-semibold text-[var(--text)]">
                    Private GitHub Gist Sync (Optional)
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Sync across devices with a GitHub token (gist scope)
                  </div>
                </div>
                {gistOpen ? (
                  <ChevronUp className="h-4 w-4 text-[var(--text-dim)]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[var(--text-dim)]" />
                )}
              </button>

              {gistOpen && (
                <div className="mt-3 flex flex-col gap-2.5">
                  <input
                    type="password"
                    value={settings.gistToken}
                    onChange={(e) => onUpdateSettings({ gistToken: e.target.value })}
                    placeholder="GitHub Personal Access Token (gist scope)"
                    autoComplete="off"
                    className="w-full rounded-xl bg-[var(--surface)] px-3 py-2 text-[16px] text-[var(--text)] outline-none placeholder:text-[var(--text-dim)]"
                    style={{ border: '1px solid var(--border-card)' }}
                  />
                  <input
                    type="text"
                    value={settings.gistId}
                    onChange={(e) => onUpdateSettings({ gistId: e.target.value })}
                    placeholder="Gist ID (leave blank on first Push to auto-create)"
                    autoComplete="off"
                    className="w-full rounded-xl bg-[var(--surface)] px-3 py-2 text-[16px] text-[var(--text)] outline-none placeholder:text-[var(--text-dim)]"
                    style={{ border: '1px solid var(--border-card)' }}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={handleGistPush}
                      className="btn-press flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      Push Backup
                    </button>
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={handleGistPull}
                      className="btn-press flex items-center justify-center gap-1.5 rounded-xl bg-[var(--surface)] py-2 text-xs font-medium text-[var(--text)] disabled:opacity-50"
                      style={{ border: '1px solid var(--border-strong)' }}
                    >
                      <CloudDownload className="h-3.5 w-3.5" />
                      Pull Backup
                    </button>
                  </div>
                </div>
              )}
            </div>

            {statusMsg && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl px-3 py-2 text-xs font-medium"
                style={{
                  backgroundColor:
                    statusMsg.kind === 'ok' ? 'var(--success-soft)' : 'var(--error-soft)',
                  color: statusMsg.kind === 'ok' ? 'var(--success)' : 'var(--error)',
                }}
              >
                {statusMsg.text}
              </div>
            )}
          </section>

          <section className="pt-1">
            {!confirmResetAll ? (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="btn-press flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-medium text-[var(--error)]"
                style={{ border: '1px solid rgba(239, 68, 68, 0.25)' }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Reset All Progress
              </button>
            ) : (
              <div
                className="rounded-2xl p-3.5"
                style={{
                  backgroundColor: 'var(--error-soft)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                }}
              >
                <p className="text-xs font-medium text-[var(--error)]">
                  Clear all mastery stats, weak spots, and stars?
                </p>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(false)}
                    className="btn-press flex-1 rounded-xl bg-[var(--surface)] py-2 text-xs font-medium text-[var(--text)]"
                    style={{ border: '1px solid var(--border-card)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetAll();
                      setConfirmResetAll(false);
                      setStatusMsg({ kind: 'ok', text: 'All progress reset.' });
                    }}
                    className="btn-press flex-1 rounded-xl bg-[var(--error)] py-2 text-xs font-semibold text-white"
                  >
                    Confirm Reset
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}