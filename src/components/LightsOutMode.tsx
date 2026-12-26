import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { audioEngine } from '../game/audio';
import { evaluateLightsRun, formatSeconds, getLightsTierLabel } from '../game/scoring';
import type { ParticleBurstEvent, PersonalBests, RunResult, ShakeIntensity } from '../game/types';

type LightsPhase = 'IDLE' | 'ARMING' | 'HOLDING' | 'GO' | 'RESULT' | 'JUMP_START';

interface LightsOutModeProps {
  personalBests: PersonalBests;
  onUpdatePB: (patch: Partial<PersonalBests>) => void;
  onRunComplete: (result: RunResult) => void;
  onBurst: (event: ParticleBurstEvent) => void;
  onShake: (intensity: ShakeIntensity) => void;
  onChampionshipShower: () => void;
  modalOpen: boolean;
}

const TOTAL_ROUNDS = 5;

export function LightsOutMode({
  personalBests,
  onUpdatePB,
  onRunComplete,
  onBurst,
  onShake,
  onChampionshipShower,
  modalOpen,
}: LightsOutModeProps) {
  const [phase, setPhase] = useState<LightsPhase>('IDLE');
  const [activeLights, setActiveLights] = useState<number>(0);
  const [lastMs, setLastMs] = useState<number | null>(null);
  const [rounds, setRounds] = useState<number[]>([]);
  const [jumpStarts, setJumpStarts] = useState<number>(0);
  const [flashKey, setFlashKey] = useState<number>(0);
  const [isNewSinglePB, setIsNewSinglePB] = useState<boolean>(false);

  const timersRef = useRef<number[]>([]);
  const goTimestampRef = useRef<number>(0);
  const phaseRef = useRef<LightsPhase>('IDLE');
  const roundsRef = useRef<number[]>([]);
  const jumpStartsRef = useRef<number>(0);
  const gantryRef = useRef<HTMLDivElement | null>(null);

  phaseRef.current = phase;
  roundsRef.current = rounds;
  jumpStartsRef.current = jumpStarts;

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const finalizeFiveRounds = useCallback(
    (finalRounds: number[], totalJumpStarts: number) => {
      const avgMs = Math.round(finalRounds.reduce((a, b) => a + b, 0) / finalRounds.length);
      const bestMs = Math.min(...finalRounds);
      const worstMs = Math.max(...finalRounds);
      const spreadMs = worstMs - bestMs;
      const { tier, percentile } = evaluateLightsRun(avgMs);

      const isNewAvgPB =
        personalBests.lightsBestAvgMs === null || avgMs < personalBests.lightsBestAvgMs;
      if (isNewAvgPB) {
        onUpdatePB({ lightsBestAvgMs: avgMs });
      }
      if (personalBests.lightsBestMs === null || bestMs < personalBests.lightsBestMs) {
        onUpdatePB({ lightsBestMs: bestMs });
      }
      if (tier === 'F1 World Champion' || isNewAvgPB) {
        onChampionshipShower();
      }
      audioEngine.playFinish();

      onRunComplete({
        mode: 'lights',
        headlineLabel: '5-Round Average',
        primaryMetric: formatSeconds(avgMs),
        numericValue: avgMs,
        isNewBest: isNewAvgPB,
        tier,
        percentile,
        splits: [
          { label: 'Best Start', value: formatSeconds(bestMs), accent: 'cyan' },
          { label: 'Slowest', value: formatSeconds(worstMs), accent: 'neutral' },
          { label: 'Consistency', value: `${spreadMs}ms`, accent: spreadMs < 35 ? 'gold' : 'neutral' },
          { label: 'Jump Starts', value: `${totalJumpStarts}`, accent: totalJumpStarts > 0 ? 'crimson' : 'neutral' },
        ],
        shareText: `APEX REFLEX · Lights Out\n5-Round Avg: ${formatSeconds(avgMs)} (Best: ${formatSeconds(bestMs)})\nTier: ${tier} · Top ${Math.max(1, Math.round(100 - percentile))}%\nCan you beat my start off the line?`,
        rawMetrics: {
          averageMs: avgMs,
          bestMs,
          worstMs,
          spreadMs,
          jumpStarts: totalJumpStarts,
          splitsMs: finalRounds,
        },
      });
    },
    [onChampionshipShower, onRunComplete, onUpdatePB, personalBests.lightsBestAvgMs, personalBests.lightsBestMs]
  );

  const startSequence = useCallback(() => {
    clearTimers();
    audioEngine.unlock();
    setIsNewSinglePB(false);
    setActiveLights(0);
    setPhase('ARMING');

    for (let i = 0; i < 5; i++) {
      const id = window.setTimeout(() => {
        setActiveLights(i + 1);
        audioEngine.playGantryLight(i);
        if (i === 4) {
          setPhase('HOLDING');
          const randomHold = 1000 + Math.random() * 3500;
          const goId = window.setTimeout(() => {
            setActiveLights(0);
            goTimestampRef.current = performance.now();
            setPhase('GO');
            audioEngine.playLightsOut();
          }, randomHold);
          timersRef.current.push(goId);
        }
      }, 480 + i * 720);
      timersRef.current.push(id);
    }
  }, [clearTimers]);

  const handleResetSeries = useCallback(
    (e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      clearTimers();
      setRounds([]);
      setJumpStarts(0);
      setLastMs(null);
      setActiveLights(0);
      setIsNewSinglePB(false);
      setPhase('IDLE');
    },
    [clearTimers]
  );

  const handleTrigger = useCallback(
    (clientX?: number, clientY?: number) => {
      if (modalOpen) return;
      const currentPhase = phaseRef.current;

      const rect = gantryRef.current?.getBoundingClientRect();
      const bx = clientX ?? (rect ? rect.left + rect.width / 2 : window.innerWidth / 2);
      const by = clientY ?? (rect ? rect.top + rect.height / 2 : window.innerHeight * 0.42);

      if (currentPhase === 'IDLE') {
        startSequence();
        return;
      }

      if (currentPhase === 'RESULT' || currentPhase === 'JUMP_START') {
        if (roundsRef.current.length >= TOTAL_ROUNDS) {
          setRounds([]);
          setJumpStarts(0);
          setLastMs(null);
        }
        startSequence();
        return;
      }

      if (currentPhase === 'ARMING' || currentPhase === 'HOLDING') {
        clearTimers();
        setPhase('JUMP_START');
        setJumpStarts((prev) => prev + 1);
        setFlashKey((k) => k + 1);
        audioEngine.playJumpStart();
        onShake('heavy');
        onBurst({
          x: bx,
          y: by,
          color: '#FF1E3C',
          count: 22,
          speed: 310,
          ring: true,
          text: 'JUMP START',
        });
        return;
      }

      if (currentPhase === 'GO') {
        const ms = Math.max(80, Math.round(performance.now() - goTimestampRef.current));
        setLastMs(ms);
        setPhase('RESULT');
        audioEngine.playReactionConfirm(ms);

        const singleBest = personalBests.lightsBestMs === null || ms < personalBests.lightsBestMs;
        setIsNewSinglePB(singleBest);
        if (singleBest) {
          onUpdatePB({ lightsBestMs: ms });
        }

        const burstColor = ms < 195 ? '#FFD700' : ms < 245 ? '#00F0FF' : '#00E88F';
        onBurst({
          x: bx,
          y: by,
          color: burstColor,
          count: ms < 200 ? 30 : 18,
          speed: ms < 200 ? 350 : 250,
          ring: true,
          text: formatSeconds(ms),
        });
        if (ms < 200) onShake('light');

        const updatedRounds = [...roundsRef.current, ms];
        setRounds(updatedRounds);

        if (updatedRounds.length === TOTAL_ROUNDS) {
          const finishTimer = window.setTimeout(() => {
            finalizeFiveRounds(updatedRounds, jumpStartsRef.current);
          }, 560);
          timersRef.current.push(finishTimer);
        }
      }
    },
    [
      clearTimers,
      finalizeFiveRounds,
      modalOpen,
      onBurst,
      onShake,
      onUpdatePB,
      personalBests.lightsBestMs,
      startSequence,
    ]
  );

  // Spacebar support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat && !modalOpen) {
        e.preventDefault();
        handleTrigger();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTrigger, modalOpen]);

  const avgMs =
    rounds.length > 0 ? Math.round(rounds.reduce((sum, v) => sum + v, 0) / rounds.length) : null;
  const maxBarMs = Math.max(360, ...(rounds.length > 0 ? rounds : [0]));

  const statusHeading = (() => {
    switch (phase) {
      case 'IDLE':
        return 'Tap anywhere to start';
      case 'ARMING':
        return 'Lights illuminating...';
      case 'HOLDING':
        return 'Hold steady...';
      case 'GO':
        return 'GO! TAP NOW';
      case 'JUMP_START':
        return 'JUMP START';
      case 'RESULT':
        return lastMs !== null ? formatSeconds(lastMs) : '0.000s';
    }
  })();

  const statusSubline = (() => {
    switch (phase) {
      case 'IDLE':
        return 'Tap or press Space the instant all 5 red lights snap out';
      case 'ARMING':
      case 'HOLDING':
        return 'React only when the gantry drops dark';
      case 'GO':
        return 'Release now';
      case 'JUMP_START':
        return 'Penalty — tapped before lights out · Tap to retry';
      case 'RESULT':
        if (lastMs === null) return '';
        return rounds.length >= TOTAL_ROUNDS
          ? `${getLightsTierLabel(lastMs)} · Series complete`
          : `${getLightsTierLabel(lastMs)} · Tap for round ${rounds.length + 1} of ${TOTAL_ROUNDS}`;
    }
  })();

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Lights Out reaction area"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button[data-stop-tap="true"]')) return;
        handleTrigger(e.clientX, e.clientY);
      }}
      className="relative flex flex-col items-center justify-between w-full h-full px-4 sm:px-6 pt-3 pb-4 select-none cursor-pointer focus:outline-none"
    >
      {/* Jump Start crimson full-screen flash */}
      {phase === 'JUMP_START' && (
        <div
          key={flashKey}
          aria-hidden="true"
          className="fixed inset-0 z-20 pointer-events-none bg-[#FF1E3C]/35 animate-jump-flash"
        />
      )}

      {/* Subtle ambient crimson reflection overhead when lights illuminate */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[min(96vw,780px)] h-64 transition-opacity duration-150"
        style={{
          opacity: activeLights > 0 ? 0.25 + activeLights * 0.1 : 0,
          background:
            'radial-gradient(ellipse 65% 75% at 50% 25%, rgba(255, 30, 60, 0.42), transparent 72%)',
        }}
      />

      {/* Top series context strip */}
      <div className="relative z-10 w-full max-w-2xl flex items-center justify-between text-xs text-[#9CA3B5] font-mono-tabular">
        <div className="flex items-center gap-2">
          <span className="text-[#F4F6FA] font-semibold">
            Round {Math.min(rounds.length + (phase === 'RESULT' ? 0 : 1), TOTAL_ROUNDS)}/{TOTAL_ROUNDS}
          </span>
          <span aria-hidden="true" className="text-white/20">·</span>
          <span>
            {avgMs !== null ? `Avg ${formatSeconds(avgMs)}` : '5-start stint'}
          </span>
          {jumpStarts > 0 && (
            <>
              <span aria-hidden="true" className="text-white/20">·</span>
              <span className="text-[#FF1E3C]">{jumpStarts} false</span>
            </>
          )}
        </div>
        {(rounds.length > 0 || phase !== 'IDLE') && (
          <button
            type="button"
            data-stop-tap="true"
            onClick={handleResetSeries}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 text-xs font-medium text-[#9CA3B5] hover:text-white transition-colors rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        )}
      </div>

      {/* Centerpiece: Realistic 5-column double-lens F1 Starting Gantry */}
      <div className="relative z-10 flex flex-col items-center justify-center w-full max-w-3xl my-auto gap-5 sm:gap-7">
        <div ref={gantryRef} className="relative w-full max-w-[560px]">
          {/* Horizontal gantry support truss */}
          <div
            aria-hidden="true"
            className="absolute top-1/2 -translate-y-1/2 -left-2 -right-2 h-4 sm:h-5 rounded-sm bg-gradient-to-b from-[#1D2028] via-[#0E1016] to-[#08090C] border-y border-white/10"
          />
          <div className="relative grid grid-cols-5 gap-2.5 sm:gap-4 px-2 sm:px-3">
            {[0, 1, 2, 3, 4].map((col) => {
              const isLit = col < activeLights;
              const isGo = phase === 'GO';
              return (
                <div
                  key={col}
                  className="gantry-housing relative flex flex-col items-center gap-2.5 sm:gap-3.5 py-3 sm:py-4 px-2 sm:px-3 rounded-xl sm:rounded-2xl"
                >
                  {/* Upper & lower lens sockets per column */}
                  {[0, 1].map((row) => (
                    <div
                      key={row}
                      className="light-socket relative w-11 h-11 sm:w-[70px] sm:h-[70px] md:w-[78px] md:h-[78px] rounded-full p-1 sm:p-1.5 flex items-center justify-center"
                    >
                      <div
                        className={`w-full h-full rounded-full transition-[background,box-shadow] duration-75 ${
                          isLit ? 'bulb-on' : isGo ? 'bulb-go' : 'bulb-off'
                        }`}
                      />
                      {/* Glossy subtle lens reflection arc */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute top-[18%] left-[24%] w-[36%] h-[18%] rounded-full bg-white/20 blur-[1px] -rotate-12"
                      />
                    </div>
                  ))}
                  {/* Lower subtle floor reflection glow when column is active */}
                  {isLit && (
                    <div
                      aria-hidden="true"
                      className="bulb-reflection pointer-events-none absolute -bottom-8 left-1/2 -translate-x-1/2 w-12 sm:w-20 h-10 rounded-full"
                    />
                  )}
                </div>
              );
            })}
          </div>
          {/* Subtle mirrored gantry floor sheen */}
          <div
            aria-hidden="true"
            className="mx-auto mt-3 h-[1px] w-[90%] bg-gradient-to-r from-transparent via-white/15 to-transparent"
          />
        </div>

        {/* Instant telemetry readout */}
        <div className="flex flex-col items-center text-center min-h-[82px] justify-center">
          <div
            className={`font-mono-tabular font-bold tracking-tight leading-none transition-colors duration-100 ${
              phase === 'RESULT'
                ? 'text-[clamp(2.6rem,7vw,4.5rem)]'
                : 'text-[clamp(1.65rem,4.5vw,2.75rem)]'
            } ${
              phase === 'JUMP_START'
                ? 'text-[#FF1E3C]'
                : phase === 'GO'
                  ? 'text-[#00E88F]'
                  : phase === 'RESULT' && lastMs !== null && lastMs < 195
                    ? 'text-[#FFD700]'
                    : phase === 'RESULT' && lastMs !== null && lastMs < 245
                      ? 'text-[#00F0FF]'
                      : 'text-[#F4F6FA]'
            }`}
          >
            {statusHeading}
          </div>
          <p className="mt-2.5 text-xs sm:text-sm text-[#9CA3B5] tracking-wide max-w-md text-balance">
            {statusSubline}
            {phase === 'RESULT' && isNewSinglePB && (
              <span className="ml-2 text-[#FFD700] font-semibold">New PB</span>
            )}
          </p>
        </div>
      </div>

      {/* Bottom 5-round average chart — glowing inline SVG bars */}
      <div className="relative z-10 w-full max-w-xl rounded-xl border border-white/[0.08] bg-[#0D1016]/80 backdrop-blur-md px-4 py-3">
        <div className="flex items-baseline justify-between mb-2">
          <span className="text-xs font-medium text-[#C5CBD8]">5-round reaction trace</span>
          <span className="font-mono-tabular text-xs text-[#9CA3B5]">
            {avgMs !== null ? `Average: ${formatSeconds(avgMs)}` : 'No starts logged yet'}
          </span>
        </div>
        <svg
          viewBox="0 0 360 66"
          className="w-full h-[66px] overflow-visible"
          role="img"
          aria-label="Five round reaction time bar chart"
        >
          <defs>
            <linearGradient id="barCyan" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#00F0FF" stopOpacity="1" />
              <stop offset="100%" stopColor="#00F0FF" stopOpacity="0.22" />
            </linearGradient>
            <linearGradient id="barGold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFD700" stopOpacity="1" />
              <stop offset="100%" stopColor="#FFD700" stopOpacity="0.22" />
            </linearGradient>
            <linearGradient id="barCrimson" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FF1E3C" stopOpacity="1" />
              <stop offset="100%" stopColor="#FF1E3C" stopOpacity="0.22" />
            </linearGradient>
          </defs>

          {/* Reference 200ms F1 benchmark line */}
          <line
            x1="0"
            x2="360"
            y1={50 - (200 / maxBarMs) * 42}
            y2={50 - (200 / maxBarMs) * 42}
            stroke="rgba(255,215,0,0.28)"
            strokeWidth="1"
            strokeDasharray="3 4"
          />

          {[0, 1, 2, 3, 4].map((slot) => {
            const val = rounds[slot];
            const slotWidth = 56;
            const gap = 20;
            const x = slot * (slotWidth + gap);
            if (val === undefined) {
              return (
                <g key={slot}>
                  <rect
                    x={x}
                    y={44}
                    width={slotWidth}
                    height={6}
                    rx={2}
                    fill="rgba(255,255,255,0.06)"
                  />
                  <text
                    x={x + slotWidth / 2}
                    y={63}
                    textAnchor="middle"
                    fill="rgba(156,163,181,0.5)"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    R{slot + 1}
                  </text>
                </g>
              );
            }

            const barHeight = Math.max(10, Math.min(44, (val / maxBarMs) * 42));
            const y = 50 - barHeight;
            const fill =
              val < 195 ? 'url(#barGold)' : val < 260 ? 'url(#barCyan)' : 'url(#barCrimson)';
            const textColor = val < 195 ? '#FFD700' : val < 260 ? '#00F0FF' : '#FF7285';

            return (
              <g key={slot}>
                <rect
                  x={x}
                  y={y}
                  width={slotWidth}
                  height={barHeight}
                  rx={3}
                  fill={fill}
                  className="animate-bar-grow"
                />
                <text
                  x={x + slotWidth / 2}
                  y={Math.max(9, y - 4)}
                  textAnchor="middle"
                  fill={textColor}
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {val}ms
                </text>
                <text
                  x={x + slotWidth / 2}
                  y={63}
                  textAnchor="middle"
                  fill="#9CA3B5"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  R{slot + 1}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
