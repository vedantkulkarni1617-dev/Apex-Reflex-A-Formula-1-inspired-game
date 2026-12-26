import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import type { ParticleBurstEvent } from '../game/types';

export interface ParticleCanvasHandle {
  burst: (event: ParticleBurstEvent) => void;
  championshipShower: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  shape: 'dot' | 'spark' | 'confetti';
  rotation: number;
  vRot: number;
}

interface Ring {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export const ParticleCanvas = forwardRef<ParticleCanvasHandle>(function ParticleCanvas(_, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const ringsRef = useRef<Ring[]>([]);
  const textsRef = useRef<FloatingText[]>([]);

  useImperativeHandle(ref, () => ({
    burst({ x, y, color, count = 18, speed = 280, ring = true, text }: ParticleBurstEvent) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (text) {
        textsRef.current.push({
          x,
          y: y - 10,
          vy: reduced ? -18 : -78,
          text,
          color,
          life: 0,
          maxLife: 0.72,
        });
      }
      if (reduced) return;

      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const mag = speed * (0.35 + Math.random() * 0.85);
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag,
          size: 2 + Math.random() * 3.5,
          color,
          alpha: 1,
          life: 0,
          maxLife: 0.36 + Math.random() * 0.36,
          gravity: 240,
          shape: i % 2 === 0 ? 'spark' : 'dot',
          rotation: angle,
          vRot: 0,
        });
      }

      if (ring) {
        ringsRef.current.push({
          x,
          y,
          radius: 10,
          maxRadius: 72 + Math.random() * 24,
          color,
          alpha: 0.9,
          life: 0,
          maxLife: 0.42,
        });
      }
    },

    championshipShower() {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const w = window.innerWidth;
      const colors = ['#FFD700', '#00F0FF', '#FF1E3C', '#FFFFFF'];
      for (let i = 0; i < 65; i++) {
        const fromLeft = i % 2 === 0;
        const startX = fromLeft ? w * 0.15 + Math.random() * w * 0.2 : w * 0.65 + Math.random() * w * 0.2;
        particlesRef.current.push({
          x: startX,
          y: window.innerHeight * 0.22,
          vx: (fromLeft ? 1 : -1) * (100 + Math.random() * 240) + (Math.random() - 0.5) * 180,
          vy: -180 - Math.random() * 260,
          size: 4 + Math.random() * 5,
          color: colors[i % colors.length],
          alpha: 1,
          life: 0,
          maxLife: 1.4 + Math.random() * 0.9,
          gravity: 460,
          shape: 'confetti',
          rotation: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 10,
        });
      }
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const loop = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      // Update & render rings
      const rings = ringsRef.current;
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.life += dt;
        const p = r.life / r.maxLife;
        if (p >= 1) {
          rings.splice(i, 1);
          continue;
        }
        const eased = 1 - Math.pow(1 - p, 3);
        const rad = r.radius + (r.maxRadius - r.radius) * eased;
        ctx.save();
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = (1 - p) * 0.8;
        ctx.lineWidth = Math.max(0.8, 3 * (1 - p));
        ctx.stroke();
        ctx.restore();
      }

      // Update & render particles
      const particles = particlesRef.current;
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life += dt;
        const p = pt.life / pt.maxLife;
        if (p >= 1) {
          particles.splice(i, 1);
          continue;
        }
        pt.vy += pt.gravity * dt;
        pt.vx *= 0.985;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.rotation += pt.vRot * dt;

        ctx.save();
        ctx.globalAlpha = 1 - Math.pow(p, 1.8);
        ctx.fillStyle = pt.color;
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rotation);

        if (pt.shape === 'spark') {
          ctx.fillRect(-pt.size * 1.8, -1.1, pt.size * 3.6, 2.2);
        } else if (pt.shape === 'confetti') {
          ctx.fillRect(-pt.size, -pt.size * 0.55, pt.size * 2, pt.size * 1.1);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, pt.size * (1 - p * 0.4), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Update & render floating telemetry popups
      const texts = textsRef.current;
      for (let i = texts.length - 1; i >= 0; i--) {
        const ft = texts[i];
        ft.life += dt;
        const p = ft.life / ft.maxLife;
        if (p >= 1) {
          texts.splice(i, 1);
          continue;
        }
        ft.y += ft.vy * dt;
        ft.vy *= 0.92;
        ctx.save();
        ctx.globalAlpha = 1 - Math.pow(p, 2);
        ctx.font = '700 15px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#08090C';
        ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-30 pointer-events-none"
    />
  );
});
