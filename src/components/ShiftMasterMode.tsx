import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { audioEngine } from '../game/audio';
import { evaluateShiftRun } from '../game/scoring';
import type { ParticleBurstEvent, PersonalBests, RunResult, ShakeIntensity } from '../game/types';

type ShiftPhase = 'IDLE' | 'RUNNING' | 'FINISHED';
type ShiftQuality = 'perfect' | 'good' | 'early' | 'late';

interface ShiftRecord {
  fromGear: number;
  toGear: number;
  quality: ShiftQuality;
  deltaPct: number;
  points: number;
}

interface ShiftMasterModeProps {
  personalBests: PersonalBests;
  onUpdatePB: (patch: Partial<PersonalBests>) => void;
  onRunComplete: (result: RunResult) => void;
  onBurst: (event: ParticleBurstEvent) => void;
  onShake: (intensity: ShakeIntensity) => void;
  onChampionshipShower: () => void;
  modalOpen: boolean;
}

const TOTAL_LEDS = 28;
const MAX_GEAR = 8;

function getSweetSpot(gear: number): { start: number; end: number; center: number } {
  const width = Math.max(0.085, 0.145 - (gear - 1) * 0.008);
  const center = 0.78 + ((gear % 3) - 1) * 0.025;
  return {
    start: center - width / 2,
    end: center + width / 2,
    center,
  };
}

export function ShiftMasterMode({
  personalBests,
  onUpdatePB,
  onRunComplete,
  onBurst,
  onShake,
  onChampionshipShower,
  modalOpen,
}: ShiftMasterModeProps) {
  const [phase, setPhase] = useState<ShiftPhase>('IDLE');
  const [gear, setGear] = useState<number>(1);
  const [rpm, setRpm] = useState<number>(0);
  const [score, setScore] = useState<number>(0);
  const [lastFeedback, setLastFeedback] = useState<{ label: string; quality: ShiftQuality } | null>(null);
  const [history, setHistory] = useState<ShiftRecord[]>([]);

  const phaseRef = useRef<ShiftPhase>('IDLE');
  const gearRef = useRef<number>(1);
  const rpmRef = useRef<number>(0);
  const scoreRef = useRef<number>(0);
  const historyRef = useRef<ShiftRecord[]>([]);
  const barRef = useRef<HTMLDivElement | null>(null);
  const directionRef = useRef<1 | -1>(1);
  const startTimeRef = useRef<number>(0);

  phaseRef.current = phase;
  gearRef.current = gear;
  rpmRef.current = rpm;
  scoreRef.current = score;
  historyRef.current = history;

  useEffect(() => {
    return () => audioEngine.stopEngine();
  }, []);

  // Stop engine sound when modal opens
  useEffect(() => {
    if (modalOpen) audioEngine.stopEngine();
  }, [modalOpen]);

  const finishShiftRun = useCallback(
    (records: ShiftRecord[], finalScore: number) => {
      audioEngine.stopEngine();
      phaseRef.current = 'FINISHED';
      setPhase('FINISHED');
      audioEngine.playFinish();

      const elapsedSec = ((performance.now() - startTimeRef.current) / 1000).toFixed(2);
      const perfectCount = records.filter((r) => r.quality === 'perfect').length;
      const goodCount = records.filter((r) => r.quality === 'good').length;
      const avgOffset =
        records.length > 0
          ? (records.reduce((s, r) => s + Math.abs(r.deltaPct), 0) / records.length).toFixed(1)
          : '0.0';

      const { tier, percentile } = evaluateShiftRun(finalScore);
      const isNewPB =
        personalBests.shiftBestScore === null || finalScore > personalBests.shiftBestScore;
      if (isNewPB) {
        onUpdatePB({ shiftBestScore: finalScore });
      }
      if (tier === 'F1 World Champion' || isNewPB) {
        onChampionshipShower();
      }

      onRunComplete({
        mode: 'shift',
        headlineLabel: 'Shift Master Score',
        primaryMetric: finalScore.toLocaleString(),
        numericValue: finalScore,
        isNewBest: isNewPB,
        tier,
        percentile,
        splits: [
          { label: 'Perfect Shifts', value: `${perfectCount}/7`, accent: perfectCount >= 5 ? 'gold' : 'cyan' },
          { label: 'Good Shifts', value: `${goodCount}/7`, accent: 'neutral' },
          { label: 'Avg Error', value: `±${avgOffset}%`, accent: Number(avgOffset) < 3.5 ? 'cyan' : 'neutral' },
          { label: 'Elapsed', value: `${elapsedSec}s`, accent: 'neutral' },
        ],
        shareText: `APEX REFLEX · Shift Master\nScore: ${finalScore.toLocaleString()} pts · ${perfectCount}/7 Perfect Shifts\nTier: ${tier} · Top ${Math.max(1, Math.round(100 - percentile))}%\nTry pulling Gear 1 → 8 cleaner than that.`,
        rawMetrics: {
          score: finalScore,
          perfectShifts: perfectCount,
          goodShifts: goodCount,
          avgOffsetPct: Number(avgOffset),
          elapsedSec: Number(elapsedSec),
          shiftLog: records.map((r) => Math.round(r.deltaPct)),
        },
      });
    },
    [onChampionshipShower, onRunComplete, onUpdatePB, personalBests.shiftBestScore]
  );

  const startRun = useCallback(() => {
    audioEngine.unlock();
    gearRef.current = 1;
    rpmRef.current = 0;
    scoreRef.current = 0;
    historyRef.current = [];
    directionRef.current = 1;
    startTimeRef.current = performance.now();

    setGear(1);
    setRpm(0);
    setScore(0);
    setHistory([]);
    setLastFeedback(null);
    phaseRef.current = 'RUNNING';
    setPhase('RUNNING');
  }, []);

  const resetToIdle = useCallback((e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    audioEngine.stopEngine();
    phaseRef.current = 'IDLE';
    setPhase('IDLE');
    setGear(1);
    setRpm(0);
    setScore(0);
    setHistory([]);
    setLastFeedback(null);
  }, []);

  const performShift = useCallback(
    (clientX?: number, clientY?: number) => {
      if (modalOpen) return;
      if (phaseRef.current !== 'RUNNING') {
        startRun();
        return;
      }

      const currentGear = gearRef.current;
      const currentRpm = rpmRef.current;
      const spot = getSweetSpot(currentGear);
      const deltaPct = (currentRpm - spot.center) * 100;
      const absFromSpotEdge = Math.max(spot.start - currentRpm, currentRpm - spot.end, 0);

      let quality: ShiftQuality;
      let points: number;
      let label: string;
      let color: string;

      if (currentRpm >= spot.start && currentRpm <= spot.end) {
        quality = 'perfect';
        points = 1000 + Math.round((1 - Math.abs(deltaPct) / 10) * 100);
        label = 'PERFECT SHIFT';
        color = '#FFD700';
      } else if (absFromSpotEdge <= 0.095) {
        quality = 'good';
        points = 620;
        label = deltaPct < 0 ? 'SLIGHTLY EARLY' : 'SLIGHTLY LATE';
        color = '#00F0FF';
      } else if (currentRpm < spot.start) {
        quality = 'early';
        points = 180;
        label = 'SHORT SHIFT';
        color = '#FF8C42';
      } else {
        quality = 'late';
        points = 120;
        label = 'OVER-REV';
        color = '#FF1E3C';
      }

      const nextGear = currentGear + 1;
      const rec: ShiftRecord = {
        fromGear: currentGear,
        toGear: nextGear,
        quality,
        deltaPct,
        points,
      };
      const nextHistory = [...historyRef.current, rec];
      const nextScore = scoreRef.current + points;

      historyRef.current = nextHistory;
      scoreRef.current = nextScore;
      setHistory(nextHistory);
      setScore(nextScore);
      setLastFeedback({ label: `${label} (${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)}%)`, quality });

      audioEngine.playUpshift(quality, nextGear);
      const rect = barRef.current?.getBoundingClientRect();
      const bx = clientX ?? (rect ? rect.left + rect.width * spot.center : window.innerWidth / 2);
      const by = clientY ?? (rect ? rect.top + rect.height / 2 : window.innerHeight * 0.48);

      onBurst({
        x: bx,
        y: by,
        color,
        count: quality === 'perfect' ? 28 : 14,
        speed: quality === 'perfect' ? 340 : 210,
        ring: true,
        text: `+${points}`,
      });
      if (quality === 'perfect') onShake('light');
      if (quality === 'late') onShake('heavy');

      if (nextGear >= MAX_GEAR) {
        gearRef.current = MAX_GEAR;
        setGear(MAX_GEAR);
        setRpm(0.28);
        finishShiftRun(nextHistory, nextScore);
      } else {
        gearRef.current = nextGear;
        setGear(nextGear);
        rpmRef.current = 0.04;
        directionRef.current = 1;
        setRpm(0.04);
      }
    },
    [finishShiftRun, modalOpen, onBurst, onShake, startRun]
  );

  // Smooth sweeping RPM loop
  useEffect(() => {
    if (phase !== 'RUNNING') return;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      if (phaseRef.current !== 'RUNNING') return;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      // Speed escalates dramatically from Gear 1 → Gear 7
      const speed = 0.68 + (gearRef.current - 1) * 0.145;
      let nextRpm = rpmRef.current + directionRef.current * speed * dt;

      if (nextRpm >= 1) {
        nextRpm = 1;
        directionRef.current = -1;
      } else if (nextRpm <= 0) {
        nextRpm = 0;
        directionRef.current = 1;
      }

      rpmRef.current = nextRpm;
      setRpm(nextRpm);
      audioEngine.updateEngine(nextRpm, gearRef.current);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioEngine.stopEngine();
    };
  }, [phase]);

  // Spacebar support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !modalOpen) {
        e.preventDefault();
        performShift();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, performShift]);

  const spot = getSweetSpot(Math.min(gear, MAX_GEAR - 1));
  const displayRpmVal = Math.round(6200 + rpm * 8800);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Shift Master paddle area"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button[data-stop-tap="true"]')) return;
        performShift(e.clientX, e.clientY);
      }}
      className="relative flex flex-col items-center justify-between w-full h-full px-4 sm:px-6 pt-3 pb-4 select-none cursor-pointer focus:outline-none"
    >
      {/* Top status bar */}
      <div className="w-full max-w-3xl flex items-center justify-between text-xs font-mono-tabular text-[#9CA3B5]">
        <div className="flex items-center gap-3">
          <span>
            Score <strong className="text-[#00F0FF]">{score.toLocaleString()}</strong>
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span>Target Gear {MAX_GEAR}</span>
        </div>
        {phase !== 'IDLE' && (
          <button
            type="button"
            data-stop-tap="true"
            onClick={resetToIdle}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-2 text-xs text-[#9CA3B5] hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        )}
      </div>

      {/* Centerpiece: Digital gear cluster + sweeping 28-LED rev-limiter bar */}
      <div className="w-full max-w-3xl my-auto flex flex-col items-center gap-6 sm:gap-8">
        <div className="flex flex-col items-center text-center">
          <span className="text-xs font-medium text-[#9CA3B5] tracking-wider">CURRENT GEAR</span>
          <div className="flex items-baseline gap-2.5 mt-1">
            <span
              className={`font-mono-tabular font-bold leading-none text-[clamp(4.5rem,14vw,7rem)] transition-colors duration-100 ${
                rpm >= spot.start && rpm <= spot.end && phase === 'RUNNING'
                  ? 'text-[#FFD700] drop-shadow-[0_0_24px_rgba(255,215,0,0.55)]'
                  : 'text-white'
              }`}
            >
              {gear}
            </span>
            <span className="font-mono-tabular text-sm sm:text-base text-[#9CA3B5]">
              / {MAX_GEAR}
            </span>
          </div>
          <div className="font-mono-tabular text-xs sm:text-sm text-[#9CA3B5] mt-1">
            {phase === 'RUNNING' ? `${displayRpmVal.toLocaleString()} RPM` : 'Tap or press Space to launch'}
          </div>
        </div>

        {/* Physical LED rev-limiter housing */}
        <div className="w-full gantry-housing rounded-2xl p-4 sm:p-6">
          <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#9CA3B5] mb-2">
            <span>6k</span>
            <span className="text-[#FFD700] font-semibold">SWEET SPOT</span>
            <span>15k RPM</span>
          </div>

          <div ref={barRef} className="relative h-14 sm:h-16 w-full flex items-center gap-1 sm:gap-1.5">
            {/* Glowing sweet spot target overlay window */}
            <div
              aria-hidden="true"
              style={{
                left: `${spot.start * 100}%`,
                width: `${(spot.end - spot.start) * 100}%`,
              }}
              className="pointer-events-none absolute -top-2 -bottom-2 rounded-lg border-2 border-[#FFD700] bg-[#FFD700]/10 shadow-[0_0_24px_rgba(255,215,0,0.35)] z-10 transition-[left,width] duration-150"
            />

            {/* 28 physical LED segments: emerald -> amber -> racing crimson */}
            {Array.from({ length: TOTAL_LEDS }).map((_, idx) => {
              const frac = (idx + 0.5) / TOTAL_LEDS;
              const isLit = phase === 'RUNNING' ? frac <= rpm : false;
              const color =
                frac < 0.52 ? '#00E88F' : frac < 0.74 ? '#FFB800' : '#FF1E3C';
              return (
                <div
                  key={idx}
                  className="flex-1 h-full rounded-[3px] transition-[background-color,box-shadow,opacity] duration-75"
                  style={{
                    backgroundColor: isLit ? color : 'rgba(255,255,255,0.06)',
                    boxShadow: isLit ? `0 0 12px ${color}` : 'inset 0 1px 2px rgba(0,0,0,0.8)',
                    opacity: isLit ? 1 : 0.65,
                  }}
                />
              );
            })}

            {/* Razor-thin sweeping indicator needle */}
            {phase === 'RUNNING' && (
              <div
                aria-hidden="true"
                style={{ left: `${rpm * 100}%` }}
                className="pointer-events-none absolute -top-3 -bottom-3 w-[3px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_14px_#FFFFFF] z-20"
              />
            )}
          </div>

          <div className="mt-4 min-h-[24px] text-center font-mono-tabular text-xs sm:text-sm font-semibold">
            {lastFeedback ? (
              <span
                className={
                  lastFeedback.quality === 'perfect'
                    ? 'text-[#FFD700]'
                    : lastFeedback.quality === 'good'
                      ? 'text-[#00F0FF]'
                      : lastFeedback.quality === 'early'
                        ? 'text-[#FF8C42]'
                        : 'text-[#FF1E3C]'
                }
              >
                {lastFeedback.label}
              </span>
            ) : (
              <span className="text-[#9CA3B5]">
                Hit inside the gold window to upshift cleanly
              </span>
            )}
          </div>
        </div>

        {/* Tactile primary shift trigger */}
        <button
          type="button"
          data-stop-tap="true"
          onPointerDown={(e) => {
            e.stopPropagation();
            performShift(e.clientX, e.clientY);
          }}
          className={`min-h-[52px] min-w-[210px] px-8 rounded-full font-bold text-sm tracking-wide transition-all active:scale-[0.96] cursor-pointer ${
            phase === 'RUNNING'
              ? 'bg-[#FF1E3C] text-white shadow-[0_0_32px_rgba(255,30,60,0.45)] hover:bg-[#FF3652]'
              : 'bg-[#FFD700] text-[#08090C] shadow-[0_0_28px_rgba(255,215,0,0.38)] hover:bg-[#FFE042]'
          }`}
        >
          {phase === 'RUNNING' ? `Upshift → Gear ${Math.min(gear + 1, MAX_GEAR)}` : phase === 'FINISHED' ? 'Shift Again' : 'Launch Run'}
        </button>
      </div>

      {/* Compact gear-by-gear shift quality strip */}
      <div className="w-full max-w-2xl grid grid-cols-7 gap-1.5 sm:gap-2 font-mono-tabular">
        {Array.from({ length: 7 }).map((_, i) => {
          const rec = history[i];
          const colorClass = !rec
            ? 'border-white/[0.08] bg-[#0D1016]/70 text-[#9CA3B5]'
            : rec.quality === 'perfect'
              ? 'border-[#FFD700]/60 bg-[#FFD700]/15 text-[#FFD700]'
              : rec.quality === 'good'
                ? 'border-[#00F0FF]/50 bg-[#00F0FF]/12 text-[#00F0FF]'
                : 'border-[#FF1E3C]/50 bg-[#FF1E3C]/12 text-[#FF7285]';
          return (
            <div
              key={i}
              className={`rounded-lg border px-1.5 py-2 text-center transition-colors ${colorClass}`}
            >
              <div className="text-[10px] opacity-80">
                {i + 1}→{i + 2}
              </div>
              <div className="text-xs font-bold mt-0.5">
                {rec ? (rec.quality === 'perfect' ? 'PERF' : rec.quality === 'good' ? 'GOOD' : rec.quality === 'early' ? 'ERLY' : 'LATE') : '—'}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
