import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { audioEngine } from '../game/audio';
import { evaluateReflexRun } from '../game/scoring';
import type { ParticleBurstEvent, PersonalBests, RunResult, ShakeIntensity } from '../game/types';

type ReflexPhase = 'IDLE' | 'PLAYING' | 'FINISHED';

interface ApexTarget {
  id: number;
  xPct: number;
  yPct: number;
  kind: 'cyan' | 'gold' | 'crimson';
  spawnedAt: number;
  durationMs: number;
  baseRadiusPx: number;
}

interface TrackReflexModeProps {
  personalBests: PersonalBests;
  onUpdatePB: (patch: Partial<PersonalBests>) => void;
  onRunComplete: (result: RunResult) => void;
  onBurst: (event: ParticleBurstEvent) => void;
  onShake: (intensity: ShakeIntensity) => void;
  onChampionshipShower: () => void;
  modalOpen: boolean;
}

const GAME_DURATION_MS = 60_000;

function getMultiplier(combo: number): number {
  if (combo >= 14) return 8;
  if (combo >= 7) return 4;
  if (combo >= 3) return 2;
  return 1;
}

export function TrackReflexMode({
  personalBests,
  onUpdatePB,
  onRunComplete,
  onBurst,
  onShake,
  onChampionshipShower,
  modalOpen,
}: TrackReflexModeProps) {
  const [phase, setPhase] = useState<ReflexPhase>('IDLE');
  const [timeLeftMs, setTimeLeftMs] = useState<number>(GAME_DURATION_MS);
  const [score, setScore] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [hits, setHits] = useState<number>(0);
  const [misses, setMisses] = useState<number>(0);
  const [targets, setTargets] = useState<ApexTarget[]>([]);
  const [, setFrameTick] = useState<number>(0);

  const arenaRef = useRef<HTMLDivElement | null>(null);
  const nextIdRef = useRef<number>(1);
  const startTimeRef = useRef<number>(0);
  const lastSpawnRef = useRef<number>(0);
  const phaseRef = useRef<ReflexPhase>('IDLE');
  const statsRef = useRef({
    score: 0,
    combo: 0,
    maxCombo: 0,
    hits: 0,
    misses: 0,
    expired: 0,
    reactionSum: 0,
  });
  const targetsRef = useRef<ApexTarget[]>([]);

  phaseRef.current = phase;
  targetsRef.current = targets;

  const spawnTarget = useCallback((now: number, elapsedRatio: number) => {
    const roll = Math.random();
    const kind: ApexTarget['kind'] = roll > 0.84 ? 'gold' : roll > 0.64 ? 'crimson' : 'cyan';
    const baseDuration = kind === 'crimson' ? 1450 : kind === 'gold' ? 1650 : 2150;
    const durationMs = Math.max(780, Math.round(baseDuration * (1 - elapsedRatio * 0.38)));

    // Keep clear of outer borders and existing targets
    let xPct = 15 + Math.random() * 70;
    let yPct = 16 + Math.random() * 68;
    for (let attempt = 0; attempt < 8; attempt++) {
      const cx = 14 + Math.random() * 72;
      const cy = 16 + Math.random() * 68;
      const overlaps = targetsRef.current.some(
        (t) => Math.hypot(t.xPct - cx, t.yPct - cy) < 20
      );
      if (!overlaps) {
        xPct = cx;
        yPct = cy;
        break;
      }
    }

    const target: ApexTarget = {
      id: nextIdRef.current++,
      xPct,
      yPct,
      kind,
      spawnedAt: now,
      durationMs,
      baseRadiusPx: kind === 'crimson' ? 30 : kind === 'gold' ? 32 : 36,
    };

    const next = [...targetsRef.current, target];
    targetsRef.current = next;
    setTargets(next);
  }, []);

  const finishRun = useCallback(() => {
    phaseRef.current = 'FINISHED';
    setPhase('FINISHED');
    setTargets([]);
    targetsRef.current = [];
    audioEngine.playFinish();

    const s = statsRef.current;
    const totalAttempts = s.hits + s.misses + s.expired;
    const accuracy = totalAttempts > 0 ? Math.round((s.hits / totalAttempts) * 100) : 0;
    const avgReactionMs = s.hits > 0 ? Math.round(s.reactionSum / s.hits) : 0;
    const { tier, percentile } = evaluateReflexRun(s.score);

    const isNewPB =
      personalBests.reflexBestScore === null || s.score > personalBests.reflexBestScore;
    if (isNewPB) {
      onUpdatePB({ reflexBestScore: s.score });
    }
    if (tier === 'F1 World Champion' || isNewPB) {
      onChampionshipShower();
    }

    onRunComplete({
      mode: 'reflex',
      headlineLabel: '60s Track Score',
      primaryMetric: s.score.toLocaleString(),
      numericValue: s.score,
      isNewBest: isNewPB,
      tier,
      percentile,
      splits: [
        { label: 'Targets Hit', value: `${s.hits}`, accent: 'cyan' },
        { label: 'Accuracy', value: `${accuracy}%`, accent: accuracy >= 85 ? 'gold' : 'neutral' },
        { label: 'Max Streak', value: `${s.maxCombo} (${getMultiplier(s.maxCombo)}x)`, accent: s.maxCombo >= 7 ? 'gold' : 'neutral' },
        { label: 'Avg Tap', value: avgReactionMs > 0 ? `${avgReactionMs}ms` : '—', accent: 'neutral' },
      ],
      shareText: `APEX REFLEX · Track Reflex\nScore: ${s.score.toLocaleString()} pts · ${accuracy}% accuracy · Max ${getMultiplier(s.maxCombo)}x\nTier: ${tier} · Top ${Math.max(1, Math.round(100 - percentile))}%\nTry matching my pace on the apex grid.`,
      rawMetrics: {
        score: s.score,
        hits: s.hits,
        misses: s.misses,
        expired: s.expired,
        accuracyPct: accuracy,
        maxCombo: s.maxCombo,
        avgTapMs: avgReactionMs,
      },
    });
  }, [onChampionshipShower, onRunComplete, onUpdatePB, personalBests.reflexBestScore]);

  const startGame = useCallback(() => {
    audioEngine.unlock();
    const now = performance.now();
    startTimeRef.current = now;
    lastSpawnRef.current = now;
    statsRef.current = {
      score: 0,
      combo: 0,
      maxCombo: 0,
      hits: 0,
      misses: 0,
      expired: 0,
      reactionSum: 0,
    };
    setScore(0);
    setCombo(0);
    setHits(0);
    setMisses(0);
    setTimeLeftMs(GAME_DURATION_MS);
    setTargets([]);
    targetsRef.current = [];
    phaseRef.current = 'PLAYING';
    setPhase('PLAYING');
    spawnTarget(now, 0);
  }, [spawnTarget]);

  const resetToIdle = useCallback(() => {
    phaseRef.current = 'IDLE';
    setPhase('IDLE');
    setTargets([]);
    targetsRef.current = [];
    setTimeLeftMs(GAME_DURATION_MS);
    setScore(0);
    setCombo(0);
    setHits(0);
    setMisses(0);
  }, []);

  useEffect(() => {
    if (phase !== 'PLAYING') return;
    let rafId = 0;

    const tick = (now: number) => {
      if (phaseRef.current !== 'PLAYING') return;
      const elapsed = now - startTimeRef.current;
      const remaining = Math.max(0, GAME_DURATION_MS - elapsed);
      setTimeLeftMs(remaining);

      if (remaining <= 0) {
        finishRun();
        return;
      }

      const elapsedRatio = elapsed / GAME_DURATION_MS;

      // Remove expired targets
      const alive: ApexTarget[] = [];
      let expiredCount = 0;
      for (const t of targetsRef.current) {
        if (now - t.spawnedAt >= t.durationMs) {
          expiredCount++;
        } else {
          alive.push(t);
        }
      }
      if (expiredCount > 0) {
        statsRef.current.expired += expiredCount;
        statsRef.current.combo = 0;
        setCombo(0);
        targetsRef.current = alive;
        setTargets(alive);
      }

      // Dynamic spawn cadence as the 60s clock tightens
      const maxSimultaneous = elapsedRatio > 0.62 ? 4 : elapsedRatio > 0.28 ? 3 : 2;
      const spawnInterval = Math.max(410, 960 - elapsedRatio * 510);
      if (
        targetsRef.current.length === 0 ||
        (targetsRef.current.length < maxSimultaneous && now - lastSpawnRef.current >= spawnInterval)
      ) {
        spawnTarget(now, elapsedRatio);
        lastSpawnRef.current = now;
      }

      setFrameTick((n) => (n + 1) % 10000);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [finishRun, phase, spawnTarget]);

  // Spacebar starts when idle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && phaseRef.current === 'IDLE' && !modalOpen) {
        e.preventDefault();
        startGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, startGame]);

  const handleHitTarget = useCallback(
    (target: ApexTarget, clientX: number, clientY: number) => {
      if (phaseRef.current !== 'PLAYING') return;
      const now = performance.now();
      const reaction = now - target.spawnedAt;
      const progress = Math.min(1, reaction / target.durationMs);

      const s = statsRef.current;
      s.combo += 1;
      s.hits += 1;
      s.reactionSum += reaction;
      if (s.combo > s.maxCombo) s.maxCombo = s.combo;

      const mult = getMultiplier(s.combo);
      const basePts = target.kind === 'gold' ? 220 : target.kind === 'crimson' ? 160 : 100;
      const speedBonus = Math.round((1 - progress) * 60);
      const gained = (basePts + speedBonus) * mult;
      s.score += gained;

      setScore(s.score);
      setCombo(s.combo);
      setHits(s.hits);

      const remaining = targetsRef.current.filter((t) => t.id !== target.id);
      targetsRef.current = remaining;
      setTargets(remaining);

      const color =
        target.kind === 'gold' ? '#FFD700' : target.kind === 'crimson' ? '#FF1E3C' : '#00F0FF';

      audioEngine.playTargetHit(s.combo, target.kind === 'gold');
      onBurst({
        x: clientX,
        y: clientY,
        color,
        count: mult >= 4 ? 26 : 16,
        speed: mult >= 4 ? 330 : 250,
        ring: true,
        text: mult > 1 ? `+${gained} · ${mult}x` : `+${gained}`,
      });

      if (mult >= 8) {
        onShake('heavy');
      } else if (mult >= 2) {
        onShake('light');
      }
    },
    [onBurst, onShake]
  );

  const handleArenaMiss = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (phaseRef.current !== 'PLAYING') return;
      if ((e.target as HTMLElement).closest('[data-apex-target="true"]')) return;
      statsRef.current.misses += 1;
      statsRef.current.combo = 0;
      setMisses(statsRef.current.misses);
      setCombo(0);
      audioEngine.playMiss();
      onBurst({
        x: e.clientX,
        y: e.clientY,
        color: '#FF1E3C',
        count: 6,
        speed: 120,
        ring: false,
        text: 'MISS',
      });
    },
    [onBurst]
  );

  const multiplier = getMultiplier(combo);
  const nowPerf = performance.now();

  return (
    <div className="relative flex flex-col w-full h-full px-4 sm:px-6 pt-3 pb-4 select-none">
      {/* Live telemetry bar */}
      <div className="w-full max-w-4xl mx-auto flex items-center justify-between gap-4 mb-2.5 text-xs font-mono-tabular">
        <div className="flex items-center gap-4">
          <div>
            <span className="text-[#9CA3B5] mr-1.5">Time</span>
            <span
              className={`font-bold text-sm ${
                timeLeftMs <= 10000 && phase === 'PLAYING' ? 'text-[#FF1E3C]' : 'text-[#F4F6FA]'
              }`}
            >
              {(timeLeftMs / 1000).toFixed(1)}s
            </span>
          </div>
          <div>
            <span className="text-[#9CA3B5] mr-1.5">Score</span>
            <span className="font-bold text-sm text-[#00F0FF]">{score.toLocaleString()}</span>
          </div>
          <div className="hidden sm:block">
            <span className="text-[#9CA3B5] mr-1.5">Hits</span>
            <span className="font-semibold text-[#F4F6FA]">{hits}</span>
            {misses > 0 && <span className="text-[#FF1E3C] ml-1.5">({misses} miss)</span>}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`font-bold text-sm transition-colors ${
              multiplier >= 8
                ? 'text-[#FFD700]'
                : multiplier >= 4
                  ? 'text-[#FF1E3C]'
                  : multiplier >= 2
                    ? 'text-[#00F0FF]'
                    : 'text-[#9CA3B5]'
            }`}
          >
            {multiplier}x {combo > 0 ? `(${combo})` : ''}
          </div>
          {phase === 'PLAYING' && (
            <button
              type="button"
              onClick={resetToIdle}
              className="inline-flex items-center gap-1 min-h-[34px] px-2 text-xs text-[#9CA3B5] hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Stop
            </button>
          )}
        </div>
      </div>

      {/* Main top-down neon reflex grid arena */}
      <div
        ref={arenaRef}
        onPointerDown={handleArenaMiss}
        className="relative flex-1 w-full max-w-4xl mx-auto rounded-2xl border border-white/[0.1] bg-[#0B0D13]/90 track-grid overflow-hidden touch-none"
      >
        {/* Subtle apex kerbing / corner markings */}
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-25"
        >
          <path d="M 0 18 L 18 0" stroke="#FF1E3C" strokeWidth="0.6" strokeDasharray="3 2" />
          <path d="M 82 0 L 100 18" stroke="#00F0FF" strokeWidth="0.6" strokeDasharray="3 2" />
          <path d="M 0 82 L 18 100" stroke="#00F0FF" strokeWidth="0.6" strokeDasharray="3 2" />
          <path d="M 82 100 L 100 82" stroke="#FF1E3C" strokeWidth="0.6" strokeDasharray="3 2" />
          <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(255,255,255,0.08)" strokeWidth="0.3" strokeDasharray="2 3" />
          <line x1="0" y1="50" x2="100" y2="50" stroke="rgba(255,255,255,0.08)" strokeWidth="0.3" strokeDasharray="2 3" />
        </svg>

        {phase === 'PLAYING' &&
          targets.map((t) => {
            const p = Math.min(1, Math.max(0, (nowPerf - t.spawnedAt) / t.durationMs));
            const scale = 1 - p * 0.56;
            const ringColor =
              t.kind === 'gold' ? '#FFD700' : t.kind === 'crimson' ? '#FF1E3C' : '#00F0FF';
            const glowShadow =
              t.kind === 'gold'
                ? '0 0 24px rgba(255,215,0,0.6), inset 0 0 12px rgba(255,215,0,0.35)'
                : t.kind === 'crimson'
                  ? '0 0 24px rgba(255,30,60,0.65), inset 0 0 12px rgba(255,30,60,0.35)'
                  : '0 0 22px rgba(0,240,255,0.55), inset 0 0 12px rgba(0,240,255,0.32)';
            const size = t.baseRadiusPx * 2;
            const circumference = 2 * Math.PI * 22;
            const dashOffset = circumference * p;

            return (
              <button
                key={t.id}
                type="button"
                data-apex-target="true"
                aria-label={`${t.kind} apex target`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  handleHitTarget(t, e.clientX, e.clientY);
                }}
                style={{
                  left: `${t.xPct}%`,
                  top: `${t.yPct}%`,
                  width: `${size}px`,
                  height: `${size}px`,
                  transform: `translate(-50%, -50%) scale(${scale.toFixed(3)})`,
                  borderColor: ringColor,
                  boxShadow: glowShadow,
                }}
                className="absolute rounded-full border-2 bg-[#08090C]/75 flex items-center justify-center cursor-crosshair focus:outline-none active:scale-90"
              >
                <svg
                  viewBox="0 0 50 50"
                  className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                >
                  <circle
                    cx="25"
                    cy="25"
                    r="22"
                    fill="none"
                    stroke={ringColor}
                    strokeWidth="2.5"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    opacity="0.85"
                  />
                </svg>
                <span
                  className="w-3 h-3 rounded-full pointer-events-none"
                  style={{ backgroundColor: ringColor, boxShadow: `0 0 10px ${ringColor}` }}
                />
              </button>
            );
          })}

        {phase !== 'PLAYING' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#08090C]/45 backdrop-blur-[2px]">
            <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white text-balance">
              {phase === 'FINISHED' ? `${score.toLocaleString()} pts` : 'Track Reflex Grid'}
            </h2>
            <p className="mt-2.5 text-sm text-[#9CA3B5] max-w-sm text-balance">
              Hit glowing apex targets before they shrink out. Build streaks to unlock 2x, 4x, and 8x multipliers across 60 seconds.
            </p>
            <div className="mt-5 flex items-center gap-5 text-xs font-mono-tabular text-[#C5CBD8]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00F0FF]" /> 100 pts
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF1E3C]" /> 160 pts
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FFD700]" /> 220 pts
              </span>
            </div>
            <button
              type="button"
              onClick={startGame}
              className="mt-7 min-h-[48px] px-8 rounded-full bg-[#00F0FF] text-[#08090C] font-bold text-sm tracking-wide hover:bg-[#5CF6FF] active:scale-[0.98] transition-all cursor-pointer shadow-[0_0_28px_rgba(0,240,255,0.4)]"
            >
              {phase === 'FINISHED' ? 'Run Again' : 'Start 60s Session'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
