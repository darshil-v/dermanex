import { useState, type FormEvent } from 'react';
import { Lock, LogOut, Unlock } from 'lucide-react';
import type { StaffUser } from '@dermanex/shared';
import { apiFetch, ApiError } from '../../lib/api';

export function IdleLockModal({
  open,
  user,
  isPreviewMode,
  onUnlock,
  onLogout,
}: {
  open: boolean;
  user: StaffUser;
  isPreviewMode?: boolean;
  onUnlock: () => void;
  onLogout: () => void;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  async function handleUnlock(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (isPreviewMode) {
      setPassword('');
      onUnlock();
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/auth/unlock', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setPassword('');
      onUnlock();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError('Incorrect password. Please try again.');
      } else {
        setError('Could not unlock session. Try signing out and back in.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="idle-lock-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/75 backdrop-blur-md p-4"
    >
      <div className="w-full max-w-sm bg-cream border border-champagne rounded-3xl shadow-2xl p-7 space-y-5">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-goldLight border border-champagne flex items-center justify-center">
            <Lock className="w-5 h-5 text-goldDark" />
          </div>
          <h2 id="idle-lock-title" className="font-serif text-xl font-semibold text-charcoal">
            Workstation Locked
          </h2>
          <p className="text-xs text-muted">
            Session paused after inactivity for patient privacy. Signed in as{' '}
            <span className="font-semibold text-charcoal">{user.fullName}</span>.
          </p>
        </div>

        <form onSubmit={handleUnlock} className="space-y-3.5">
          {error && (
            <p
              role="alert"
              className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2"
            >
              {error}
            </p>
          )}

          <div className="space-y-1">
            <label htmlFor="unlock-password" className="block text-xs font-semibold text-charcoal">
              {isPreviewMode ? 'Press Unlock to resume preview' : 'Re-enter Password'}
            </label>
            {!isPreviewMode && (
              <input
                id="unlock-password"
                type="password"
                autoComplete="current-password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-champagne bg-white px-3.5 py-2.5 text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-gold/50 focus:border-gold"
              />
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-charcoal text-cream py-2.5 text-sm font-semibold hover:bg-charcoal/90 disabled:opacity-50"
          >
            <Unlock className="w-4 h-4 text-gold" />
            {submitting ? 'Unlocking...' : 'Unlock Session'}
          </button>
        </form>

        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold text-muted hover:text-charcoal pt-1"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign out completely
        </button>
      </div>
    </div>
  );
}

