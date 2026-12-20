import { useState, type ChangeEvent } from 'react';
import { Lock, Upload } from 'lucide-react';
import type { AttachmentItem } from '@dermanex/shared';
import { apiFetch, ApiError } from '../../lib/api';

export function AttachmentsPanel({
  patientId,
  canViewClinical,
  items,
  onUploaded,
}: {
  patientId: string;
  canViewClinical: boolean;
  items: AttachmentItem[];
  onUploaded: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>, category: string) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append('patientId', patientId);
      form.append('category', category);
      form.append('file', file);
      await apiFetch('/api/attachments/upload', { method: 'POST', body: form });
      onUploaded();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PHOTO_CONSENT_REQUIRED') {
        setError('Record explicit photo consent under DPDP tab before uploading imagery.');
      } else {
        setError('Upload failed. Ensure file is JPG, PNG, WebP, or PDF under 15 MB.');
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function openSignedPreview(id: string) {
    try {
      const { url } = await apiFetch<{ url: string }>(`/api/attachments/${id}/url`);
      // Opens 60-second signed Octos S3 URL in isolated tab; never cached in app storage
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      setError('You do not have permission to view this clinical file.');
    }
  }

  return (
    <div className="bg-cream rounded-2xl p-4 border border-champagne space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h4 className="font-serif text-base font-semibold">Clinical Photos &amp; Lab PDFs</h4>
        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gold text-white text-xs font-semibold hover:bg-goldDark transition">
          <Upload className="w-3.5 h-3.5" />
          <span>{uploading ? 'Uploading...' : 'Upload'}</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => handleFileChange(e, 'before_after_photo')}
          />
        </label>
      </div>

      {error && <p className="text-xs text-rose-700 bg-rose-50 p-2 rounded-lg">{error}</p>}

      {items.length === 0 ? (
        <p className="text-xs text-muted py-2">No clinical attachments uploaded yet.</p>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-champagne/80 text-xs"
            >
              <span className="truncate font-medium">{item.originalFilenameSanitized}</span>
              {canViewClinical ? (
                <button
                  type="button"
                  onClick={() => openSignedPreview(item.id)}
                  className="text-goldDark font-semibold hover:underline shrink-0"
                >
                  View (60s link)
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-muted shrink-0">
                  <Lock className="w-3 h-3" /> Doctor Only
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

