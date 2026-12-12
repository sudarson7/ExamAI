import { useEffect, useRef } from 'react';

export function AmbientParticles() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId;
    const particles = Array.from({ length: 16 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: Math.random() * 1.0 + 0.4,
      vx: (Math.random() - 0.5) * 0.14,
      vy: -Math.random() * 0.2 - 0.05,
      isCrimson: Math.random() > 0.65,
      alpha: Math.random() * 0.22 + 0.08,
    }));

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) {
          p.y = canvas.height + 10;
          p.x = Math.random() * canvas.width;
        }
        if (p.x < -10) p.x = canvas.width + 10;
        if (p.x > canvas.width + 10) p.x = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.isCrimson
          ? `rgba(220, 38, 38, ${p.alpha})`
          : `rgba(180, 138, 78, ${p.alpha * 0.75})`;
        ctx.fill();
      }
      animId = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 opacity-60 dark:opacity-80"
    />
  );
}

export function AudioWaveform({ active = false, color = 'crimson', bars = 14 }) {
  const barColor =
    color === 'tactical' ? 'bg-[var(--tactical)]' : 'bg-[var(--accent)]';

  return (
    <div
      className="inline-flex items-center gap-[3px] h-5 px-1"
      aria-hidden="true"
    >
      {Array.from({ length: bars }).map((_, i) => (
        <span
          key={i}
          className={`w-[2.5px] rounded-full transition-all ${barColor} ${
            active ? 'wave-bar h-4 opacity-95' : 'h-1.5 opacity-35'
          }`}
          style={
            active
              ? {
                  animationDelay: `${(i % 5) * 0.13}s`,
                  animationDuration: `${0.65 + (i % 3) * 0.18}s`,
                }
              : undefined
          }
        />
      ))}
    </div>
  );
}
