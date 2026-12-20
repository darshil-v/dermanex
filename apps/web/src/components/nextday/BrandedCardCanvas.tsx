import { useEffect, useRef } from 'react';
import { Download } from 'lucide-react';

export interface CardAppointment {
  patientName: string;
  procedure: string;
  dateLabel: string;
  timeLabel: string;
  sessionLabel: string;
}

export function BrandedCardCanvas({ apt }: { apt: CardAppointment | null }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function render() {
      await document.fonts.ready;
      if (cancelled || !canvasRef.current) return;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = canvas.width;
      const H = canvas.height;
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#FAF7F2');
      bg.addColorStop(1, '#EFE6D8');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = '#B69150';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(22, 22, W - 44, H - 44);
      ctx.strokeStyle = 'rgba(182, 145, 80, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(30, 30, W - 60, H - 60);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#2C2926';
      ctx.font = '600 32px "Playfair Display", Georgia, serif';
      ctx.fillText('D E R M A N E X', W / 2, 78);
      ctx.fillStyle = '#9A783C';
      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('AESTHETIC DERMATOLOGY  •  WELLNESS  •  PERMANENT MAKEUP', W / 2, 100);

      if (!apt) {
        ctx.fillStyle = '#6E685F';
        ctx.font = 'italic 18px "Playfair Display", Georgia, serif';
        ctx.fillText('Select an appointment to preview invitation card', W / 2, H / 2 + 20);
        return;
      }

      const consultant = import.meta.env.VITE_DEFAULT_CONSULTANT || 'Dr. Aditi Pandya Vala';

      ctx.fillStyle = '#2C2926';
      ctx.font = '600 28px "Playfair Display", Georgia, serif';
      ctx.fillText(apt.patientName, W / 2, 184);
      ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(apt.procedure, W / 2, 254);
      ctx.fillStyle = '#4A443D';
      ctx.font = '600 14px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`${apt.dateLabel}   |   ${apt.timeLabel}`, W / 2, 286);
      ctx.fillStyle = '#6E685F';
      ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`Consultant: ${consultant}  (${apt.sessionLabel})`, W / 2, 312);
      ctx.fillStyle = '#9A783C';
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('REPLY "YES" ON WHATSAPP TO CONFIRM YOUR RESERVATION', W / 2, 392);
    }
    void render();
    return () => {
      cancelled = true;
    };
  }, [apt]);

  function handleDownload() {
    if (!canvasRef.current || !apt) return;
    canvasRef.current.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Dermanex_Invite_${apt.patientName.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }

  return (
    <div className="space-y-3">
      <canvas
        ref={canvasRef}
        width={680}
        height={440}
        className="w-full max-w-[460px] h-auto rounded-xl shadow-md mx-auto"
      />
      <button
        type="button"
        onClick={handleDownload}
        disabled={!apt}
        className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-charcoal text-cream text-sm font-semibold disabled:opacity-40"
      >
        <Download className="w-4 h-4 text-gold" /> Download Card Image
      </button>
    </div>
  );
}

