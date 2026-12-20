import { useState, type FormEvent } from 'react';
import { KeyRound, ShieldCheck, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import type { SessionInfo } from '@dermanex/shared';
import { apiFetch, ApiError } from '../../lib/api';

type AuthStep = 'credentials' | 'mfa_verify' | 'mfa_enroll';

interface LoginResponse {
  mfaRequired?: boolean;
  mfaEnrollmentRequired?: boolean;
  session?: SessionInfo;
  totpProvisioningUri?: string;
  totpSecretManual?: string;
}

export function LoginAndMfaView({
  onAuthenticated,
  onEnterPreview,
}: {
  onAuthenticated: (session: SessionInfo) => void;
  onEnterPreview?: () => void;
}) {
  const clinicName = import.meta.env.VITE_CLINIC_NAME || 'DERMANEX';
  const clinicTagline =
    import.meta.env.VITE_CLINIC_TAGLINE ||
    'AESTHETIC DERMATOLOGY  •  WELLNESS  •  PERMANENT MAKEUP';

  const [step, setStep] = useState<AuthStep>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [manualSecret, setManualSecret] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<LoginResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      setPassword('');

      if (res.mfaEnrollmentRequired) {
        setManualSecret(res.totpSecretManual ?? null);
        setStep('mfa_enroll');
        return;
      }
      if (res.mfaRequired) {
        setStep('mfa_verify');
        return;
      }
      if (res.session) {
        onAuthenticated(res.session);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setError('Too many attempts. Account temporarily locked — try again shortly.');
        } else if (err.status === 401) {
          setError('Invalid email or password.');
        } else {
          setError(`Sign-in failed (${err.code}). Ensure the Dermanex API is running.`);
        }
      } else {
        setError('Unable to reach the Dermanex API server.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMfaSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint =
        step === 'mfa_enroll' ? '/api/auth/mfa/enroll/confirm' : '/api/auth/mfa/verify';
      const payload = useRecoveryCode
        ? { recoveryCode: totpCode.trim() }
        : { code: totpCode.replace(/\s+/g, '') };

      const session = await apiFetch<SessionInfo>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setTotpCode('');
      onAuthenticated(session);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError(
          useRecoveryCode
            ? 'Invalid or already used recovery code.'
            : 'Invalid 6-digit authenticator code.'
        );
      } else {
        setError('Verification failed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleBack() {
    setStep('credentials');
    setTotpCode('');
    setUseRecoveryCode(false);
    setError(null);
  }

  return (
    <div className="min-h-screen bg-cream flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-champagne rounded-3xl shadow-sm p-7 sm:p-9 space-y-6">
        <div className="text-center space-y-2 border-b border-champagne/80 pb-5">
          <p className="font-serif text-3xl font-semibold tracking-[0.22em] text-charcoal">
            {clinicName}
          </p>
          <p className="text-[10px] font-semibold tracking-[0.16em] text-goldDark uppercase">
            {clinicTagline}
          </p>
        </div>

        {step === 'credentials' && (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1">
              <h1 className="font-serif text-xl font-semibold text-charcoal">
                Staff Sign In
              </h1>
              <p className="text-xs text-muted">
                Use your individual clinic account. Sessions auto-lock when idle.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
              >
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="dx-email" className="block text-xs font-semibold text-charcoal">
                Staff Email
              </label>
              <input
                id="dx-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@dermanex.clinic"
                className="w-full rounded-xl border border-champagne bg-cream/60 px-3.5 py-2.5 text-sm text-charcoal placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-gold/50 focus:border-gold"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="dx-password" className="block text-xs font-semibold text-charcoal">
                Password
              </label>
              <div className="relative">
                <input
                  id="dx-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-champagne bg-cream/60 px-3.5 py-2.5 pr-10 text-sm text-charcoal placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-gold/50 focus:border-gold"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted hover:text-charcoal"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-charcoal text-cream py-3 text-sm font-semibold hover:bg-charcoal/90 transition disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4 text-gold" />
              {submitting ? 'Signing in...' : 'Continue'}
            </button>

            {onEnterPreview && (
              <div className="pt-2 border-t border-champagne/70">
                <button
                  type="button"
                  onClick={onEnterPreview}
                  className="w-full rounded-xl border border-champagne bg-goldLight/60 hover:bg-goldLight py-2.5 text-xs font-semibold text-goldDark transition"
                >
                  Open UI Preview Mode (Sample Non-PHI Data)
                </button>
              </div>
            )}
          </form>
        )}

        {(step === 'mfa_verify' || step === 'mfa_enroll') && (
          <form onSubmit={handleMfaSubmit} className="space-y-4">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-charcoal"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
            </button>

            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-gold" />
                <h1 className="font-serif text-xl font-semibold text-charcoal">
                  {step === 'mfa_enroll' ? 'Set Up Authenticator' : 'Two-Factor Verification'}
                </h1>
              </div>
              <p className="text-xs text-muted">
                {step === 'mfa_enroll'
                  ? 'MFA is required for all clinic accounts. Add the key below to your authenticator app and enter the 6-digit code.'
                  : useRecoveryCode
                    ? 'Enter a single-use MFA recovery code.'
                    : 'Enter the 6-digit code from your authenticator app.'}
              </p>
            </div>

            {step === 'mfa_enroll' && manualSecret && (
              <div className="rounded-xl border border-champagne bg-goldLight/60 p-3 text-center space-y-1">
                <p className="text-[11px] font-semibold text-goldDark uppercase tracking-wider">
                  Manual Setup Key
                </p>
                <p className="font-mono text-sm font-semibold text-charcoal select-all break-all">
                  {manualSecret}
                </p>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
              >
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="dx-totp" className="block text-xs font-semibold text-charcoal">
                {useRecoveryCode ? 'Recovery Code' : '6-Digit Code'}
              </label>
              <input
                id="dx-totp"
                type="text"
                inputMode={useRecoveryCode ? 'text' : 'numeric'}
                autoComplete="one-time-code"
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder={useRecoveryCode ? 'XXXX-XXXX' : '000000'}
                className="w-full rounded-xl border border-champagne bg-cream/60 px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.25em] text-charcoal placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-gold/50 focus:border-gold"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-charcoal text-cream py-3 text-sm font-semibold hover:bg-charcoal/90 transition disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4 text-gold" />
              {submitting ? 'Verifying...' : 'Verify & Open Workspace'}
            </button>

            {step === 'mfa_verify' && (
              <button
                type="button"
                onClick={() => {
                  setUseRecoveryCode((v) => !v);
                  setTotpCode('');
                  setError(null);
                }}
                className="w-full text-center text-xs font-semibold text-goldDark hover:underline"
              >
                {useRecoveryCode ? 'Use authenticator app code instead' : 'Use a recovery code'}
              </button>
            )}
          </form>
        )}
      </div>

      <p className="mt-5 text-[11px] text-muted text-center max-w-sm">
        Protected clinical workspace • Zero patient data is stored in browser storage.
      </p>
    </div>
  );
}

