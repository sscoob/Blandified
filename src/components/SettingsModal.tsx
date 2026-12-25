import { useEffect, useRef, useState } from 'react';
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
import { useFocusTrap } from '../lib/useFocusTrap';
import { localDateKey } from '../lib/dailyProgress';
import type { AppSettings, PersistedData } from '../types';
import { version } from '../../package.json';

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
  const [updateStatus, setUpdateStatus] = useState(navigator.onLine ? '' : 'Offline');

  useEffect(() => {
    const refresh = () => setUpdateStatus(navigator.onLine ? '' : 'Offline');
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  }, []);

  async function checkUpdate() {
    if (!navigator.onLine) return setUpdateStatus('Offline');
    setUpdateStatus('Checking…');
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      if (!registration) return setUpdateStatus('Unavailable');
      const active = registration.active;
      await registration.update();
      const worker = registration.installing;
      if (worker) {
        const state = await new Promise<ServiceWorkerState>(resolve => {
          const changed = () => {
            if (worker.state === 'installing') return;
            worker.removeEventListener('statechange', changed);
            resolve(worker.state);
          };
          worker.addEventListener('statechange', changed);
          changed();
        });
        if (state === 'redundant') return setUpdateStatus('Check failed');
      }
      setUpdateStatus(registration.waiting || worker || registration.active !== active
        ? 'Update ready' : 'Up to date');
    } catch {
      setUpdateStatus(navigator.onLine ? 'Check failed' : 'Offline');
    }
  }

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [gistOpen, setGistOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [restore, setRestore] = useState<{ data: PersistedData; source: string } | null>(null);
  const cancelRestoreRef = useRef<HTMLButtonElement>(null);
  const backupBusy = syncing || importing || restore !== null;

  useEffect(() => {
    if (restore) cancelRestoreRef.current?.focus();
  }, [restore]);

  useFocusTrap(dialogRef, true, closeBtnRef);

  const handleExport = () => {
    const json = buildExportPayload(data);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `blandified-backup-${localDateKey()}.json`;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    // WebKit cancels the download when the object URL is revoked in the same tick.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMsg({ kind: 'ok', text: 'Exported progress JSON backup.' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || backupBusy) return;
    setImporting(true);
    setConfirmResetAll(false);
    try {
      const text = await file.text();
      if (!dialogRef.current) return;
      const imported = parseImportPayload(text, settings);
      setStatusMsg(null);
      setRestore({ data: imported, source: file.name });
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      const isJsonError = err instanceof SyntaxError || /json/i.test(message);
      const isFormatError = message.startsWith('Invalid Blandified backup');
      setStatusMsg({
        kind: 'err',
        text: isJsonError
          ? "That file isn't valid JSON. Pick a backup exported from Blandified."
          : isFormatError
            ? 'That file is not a Blandified backup. Pick the JSON export made in Settings.'
            : "Could not read the backup file. Make sure it's a Blandified JSON export.",
      });
    } finally {
      setImporting(false);
    }
  };

  const handleGistPush = async () => {
    if (backupBusy) return;
    setSyncing(true);
    setConfirmResetAll(false);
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
    if (backupBusy) return;
    setSyncing(true);
    setConfirmResetAll(false);
    setStatusMsg(null);
    try {
      const pulled = await syncPullGist(settings.gistToken, settings.gistId, settings);
      if (!dialogRef.current) return;
      pulled.settings.lastGistSync = Date.now();
      setRestore({ data: pulled, source: 'Private Gist' });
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
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        tabIndex={-1}
        className="surface-static animate-sheet-up flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex shrink-0 items-center justify-between bg-[var(--bg)] px-4 py-3"
          style={{
            borderBottom: '1px solid var(--border)',
          }}
        >
          <h2 id="settings-modal-title" className="text-base font-semibold text-[var(--text)]">
            Settings <small className="ml-1 text-xs font-normal text-[var(--text-muted)]">v{version}</small>
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="btn-press order-last flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--surface-active)] text-[var(--text-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
          <button type="button" onClick={checkUpdate} disabled={updateStatus === 'Checking…'}
            aria-label="Check for update" className="btn-press min-h-11 px-1 text-xs font-medium text-[var(--accent-strong)]">
            <span role="status">{updateStatus || 'Check for update'}</span>
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain bg-[var(--bg)] px-3 pt-3 safe-bottom [&_button]:min-h-11 [&_input]:min-h-11">
          <section className="surface-static flex shrink-0 flex-col gap-2 rounded-2xl p-3.5">
            <h3 className="text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
              Appearance &amp; Study
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdateSettings({ theme: 'dark' })}
                aria-pressed={settings.theme === 'dark'}
                className={`btn-press flex items-center justify-center gap-2 min-h-11 rounded-xl py-2.5 text-sm font-medium ${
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
                aria-pressed={settings.theme === 'light'}
                className={`btn-press flex items-center justify-center gap-2 min-h-11 rounded-xl py-2.5 text-sm font-medium ${
                  settings.theme === 'light'
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--surface-subtle)] text-[var(--text)]'
                }`}
              >
                <Sun className="h-4 w-4" strokeWidth={1.8} />
                Light
              </button>
            </div>
            <label className="mt-1 flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
              Header position
              <select value={settings.headerPosition}
                onChange={(event) => onUpdateSettings({ headerPosition: event.target.value as AppSettings['headerPosition'] })}
                className="min-h-11 rounded-xl bg-[var(--surface-subtle)] px-3 text-base"
                style={{ border: '1px solid var(--border-card)' }}>
                <option value="auto">Automatic</option>
                <option value="compact">Compact</option>
                <option value="lower">Lower controls</option>
              </select>
            </label>
            <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
              Quiz pace
              <select aria-label="Quiz pace" value={settings.quizPace}
                onChange={event => onUpdateSettings({ quizPace: event.target.value === 'fast' ? 'fast' : 'normal' })}
                className="min-h-11 rounded-xl border border-[var(--border-card)] bg-[var(--surface-subtle)] px-3 text-base">
                <option value="normal">Normal</option>
                <option value="fast">Fast</option>
              </select>
            </label>
            <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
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
                title="Haptics"
                subtitle="Short vibration on correct and wrong answers (phones that support it)"
                checked={settings.hapticsEnabled}
                onToggle={() => onUpdateSettings({ hapticsEnabled: !settings.hapticsEnabled })}
              />
              <ToggleRow
                title="Atlas: Flag Hint in Locate on Map"
                subtitle="Show country flag beside name while locating on the map"
                checked={settings.showFlagInMapLocate}
                onToggle={() =>
                  onUpdateSettings({ showFlagInMapLocate: !settings.showFlagInMapLocate })
                }
              />
            </div>
          </section>

          <section className="surface-static flex shrink-0 flex-col gap-2.5 rounded-2xl p-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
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
                disabled={backupBusy}
                className="btn-press flex items-center justify-center gap-2 rounded-xl bg-[var(--surface-subtle)] py-2.5 text-xs font-medium text-[var(--text)] disabled:opacity-50"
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
                aria-expanded={gistOpen}
                className="flex w-full items-center justify-between text-left"
              >
                <div>
                  <div className="text-xs font-semibold text-[var(--text)]">
                    Private GitHub Gist Sync (Optional)
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {settings.lastGistSync > 0
                      ? `Last synced ${new Date(settings.lastGistSync).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
                      : 'Sync across devices with a GitHub token (gist scope)'}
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
                    aria-label="GitHub Personal Access Token"
                    disabled={backupBusy}
                    value={settings.gistToken}
                    onChange={(e) => onUpdateSettings({ gistToken: e.target.value })}
                    placeholder="GitHub Personal Access Token (gist scope)"
                    autoComplete="off"
                    className="min-h-11 w-full rounded-xl bg-[var(--surface)] px-3 py-2 text-[16px] text-[var(--text)] outline-none placeholder:text-[var(--text-dim)]"
                    style={{ border: '1px solid var(--border-card)' }}
                  />
                  <input
                    type="text"
                    aria-label="Gist ID"
                    disabled={backupBusy}
                    value={settings.gistId}
                    onChange={(e) => onUpdateSettings({ gistId: e.target.value })}
                    placeholder="Gist ID (leave blank on first Push to auto-create)"
                    autoComplete="off"
                    className="min-h-11 w-full rounded-xl bg-[var(--surface)] px-3 py-2 text-[16px] text-[var(--text)] outline-none placeholder:text-[var(--text-dim)]"
                    style={{ border: '1px solid var(--border-card)' }}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={handleGistPush}
                      className="btn-press flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      Push Backup
                    </button>
                    <button
                      type="button"
                      disabled={backupBusy}
                      onClick={handleGistPull}
                      className="btn-press flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--surface)] py-2 text-xs font-medium text-[var(--text)] disabled:opacity-50"
                      style={{ border: '1px solid var(--border-strong)' }}
                    >
                      <CloudDownload className="h-3.5 w-3.5" />
                      Pull Backup
                    </button>
                  </div>
                </div>
              )}
            </div>

            {restore && (
              <div className="surface-static rounded-2xl p-3.5">
                <p className="break-words text-sm font-semibold">Restore from {restore.source}?</p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  This replaces progress on this device. The backup contains records for {Object.keys(restore.data.countries).length} Atlas countries
                  {' and '}{Object.values(restore.data.games).reduce((count, game) => count + Object.keys(game.items).length, 0)} items from other games.
                  {' '}Daily challenges completed: {restore.data.daily?.completedDates.length ?? 0}.
                </p>
                <div className="mt-3 flex gap-2">
                  <button ref={cancelRestoreRef} type="button" className="min-h-11 flex-1 rounded-xl bg-[var(--surface-active)] text-sm" onClick={() => setRestore(null)}>Cancel</button>
                  <button type="button" className="min-h-11 flex-1 rounded-xl bg-[var(--accent)] text-sm font-medium text-white" onClick={() => {
                    onReplaceData({ ...restore.data, settings: { ...restore.data.settings, gistToken: settings.gistToken } });
                    setRestore(null);
                    setStatusMsg({ kind: 'ok', text: 'Restored progress from your backup.' });
                  }}>Restore backup</button>
                </div>
              </div>
            )}
            {statusMsg && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl px-3 py-2 text-xs font-medium"
                style={{
                  backgroundColor:
                    statusMsg.kind === 'ok' ? 'var(--success-soft)' : 'var(--error-soft)',
                  color: statusMsg.kind === 'ok' ? 'var(--success-text)' : 'var(--error-text)',
                }}
              >
                {statusMsg.text}
              </div>
            )}
          </section>

          <section className="surface-static shrink-0 rounded-2xl p-3.5">
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-[var(--error-text)] uppercase">Danger Zone</h3>
            {!confirmResetAll ? (
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => setConfirmResetAll(true)}
                className="btn-press flex min-h-11 w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-medium text-[var(--error-text)]"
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
                <p id="reset-warning" className="text-xs font-medium text-[var(--error-text)]">
                  Clear all mastery stats, weak spots, stars and Daily Challenge history?
                </p>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    autoFocus
                    aria-describedby="reset-warning"
                    onClick={() => setConfirmResetAll(false)}
                    className="btn-press min-h-11 flex-1 rounded-xl bg-[var(--surface)] py-2 text-xs font-medium text-[var(--text)]"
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
                    aria-describedby="reset-warning"
                    className="btn-press min-h-11 flex-1 rounded-xl bg-[var(--error)] py-2 text-xs font-semibold text-white"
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
