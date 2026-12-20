import { AlertTriangle, RefreshCw, X } from 'lucide-react';

export interface ConflictState {
  recordLabel: string;
  attemptedChange: string;
  serverVersion?: number;
  updatedBy?: string;
}

export function ConflictResolutionBanner({
  conflict,
  onReloadLatest,
  onDismiss,
}: {
  conflict: ConflictState | null;
  onReloadLatest: () => void;
  onDismiss: () => void;
}) {
  if (!conflict) return null;

  return (
    <div
      role="alert"
      className="bg-amber-50 border border-amber-300 text-amber-950 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between shadow-sm"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-0.5 text-xs">
          <p className="font-semibold text-amber-950">
            Update conflict detected — {conflict.recordLabel}
          </p>
          <p className="text-amber-900/85">
            Another workstation{conflict.updatedBy ? ` (${conflict.updatedBy})` : ''} updated
            this record{conflict.serverVersion ? ` to v${conflict.serverVersion}` : ''} before
            your change ({conflict.attemptedChange}) was saved. Your edit was not applied to
            prevent overwriting Desk or Chamber updates.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onReloadLatest}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-900 text-amber-50 text-xs font-semibold hover:bg-amber-950"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Reload Latest
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss conflict notice"
          className="p-1.5 rounded-xl text-amber-800 hover:bg-amber-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

