import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Gauge, Crosshair, Zap } from 'lucide-react';
import { audioEngine } from './game/audio';
import { formatSeconds, loadPersonalBests, savePersonalBests } from './game/scoring';
import type {
  GameMode,
  ParticleBurstEvent,
  PersonalBests,
  RunResult,
  ShakeIntensity,
} from './game/types';
import { ParticleCanvas, type ParticleCanvasHandle } from './components/ParticleCanvas';
import { LightsOutMode } from './components/LightsOutMode';
import { TrackReflexMode } from './components/TrackReflexMode';
import { ShiftMasterMode } from './components/ShiftMasterMode';
import { TelemetryModal } from './components/TelemetryModal';

const MODE_TABS: Array<{ id: GameMode; label: string; shortLabel: string }> = [
  { id: 'lights', label: 'Lights Out', shortLabel: 'Lights' },
  { id: 'reflex', label: 'Track Reflex', shortLabel: 'Reflex' },
  { id: 'shift', label: 'Shift Master', shortLabel: 'Shift' },
];

export default function App() {
  const [mode, setMode] = useState<GameMode>('lights');
  const [muted, setMuted] = useState<boolean>(() => audioEngine.isMuted());
  const [personalBests, setPersonalBests] = useState<PersonalBests>(() => loadPersonalBests());
  const [result, setResult] = useState<RunResult | null>(null);
  const [shakeClass, setShakeClass] = useState<string>('');
  const [modeResetKey, setModeResetKey] = useState<number>(0);

  const particleRef = useRef<ParticleCanvasHandle | null>(null);
  const shakeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      audioEngine.stopEngine();
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    };
  }, []);

  const handleUpdatePB = useCallback((patch: Partial<PersonalBests>) => {
    setPersonalBests((prev) => {
      const next = { ...prev, ...patch };
      savePersonalBests(next);
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    audioEngine.unlock();
    const nextMuted = audioEngine.toggleMute();
    setMuted(nextMuted);
  }, []);

  const handleSwitchMode = useCallback((nextMode: GameMode) => {
    audioEngine.stopEngine();
    setResult(null);
    setMode(nextMode);
  }, []);

  const handleBurst = useCallback((event: ParticleBurstEvent) => {
    particleRef.current?.burst(event);
  }, []);

  const handleChampionshipShower = useCallback(() => {
    particleRef.current?.championshipShower();
  }, []);

  const handleShake = useCallback((intensity: ShakeIntensity) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    setShakeClass('');
    window.requestAnimationFrame(() => {
      setShakeClass(intensity === 'heavy' ? 'animate-heavy-shake' : 'animate-micro-shake');
      shakeTimerRef.current = window.setTimeout(() => {
        setShakeClass('');
      }, intensity === 'heavy' ? 250 : 180);
    });
  }, []);

  const handlePlayAgain = useCallback(() => {
    setResult(null);
    setModeResetKey((k) => k + 1);
  }, []);

  const pbDisplay = (() => {
    if (mode === 'lights') {
      return personalBests.lightsBestMs !== null
        ? `PB: ${formatSeconds(personalBests.lightsBestMs)}`
        : 'PB: —';
    }
    if (mode === 'reflex') {
      return personalBests.reflexBestScore !== null
        ? `PB: ${personalBests.reflexBestScore.toLocaleString()}`
        : 'PB: —';
    }
    return personalBests.shiftBestScore !== null
      ? `PB: ${personalBests.shiftBestScore.toLocaleString()}`
      : 'PB: —';
  })();

  return (
    <div className="carbon-bg relative flex flex-col w-full h-[100dvh] overflow-hidden text-[#F4F6FA]">
      {/* Full-viewport 60fps Canvas particle layer */}
      <ParticleCanvas ref={particleRef} />

      {/* Minimal top HUD bar */}
      <header className="relative z-40 shrink-0 w-full h-[56px] px-4 sm:px-6 pt-safe flex items-center justify-between gap-4 border-b border-white/[0.08] bg-[#08090C]/75 backdrop-blur-md">
        {/* Zone 1: Minimal wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            handleSwitchMode('lights');
          }}
          className="font-display font-bold tracking-tight text-base sm:text-lg text-white whitespace-nowrap shrink-0"
        >
          APEX <span className="text-[#FF1E3C]">REFLEX</span>
        </a>

        {/* Zone 2: Live personal best in tabular monospace */}
        <div className="font-mono-tabular text-xs sm:text-sm font-semibold text-[#FFD700] tracking-tight whitespace-nowrap shrink-0">
          {pbDisplay}
        </div>

        {/* Zone 3: Sound effects mute toggle */}
        <button
          type="button"
          onClick={handleToggleMute}
          aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
          title={muted ? 'Unmute audio' : 'Mute audio'}
          className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[#C5CBD8] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
        >
          {muted ? <VolumeX className="w-[18px] h-[18px]" /> : <Volume2 className="w-[18px] h-[18px]" />}
        </button>
      </header>

      {/* Active game viewport with screen micro-shake wrapper */}
      <main className={`relative z-10 flex-1 min-h-0 w-full overflow-hidden ${shakeClass}`}>
        {mode === 'lights' && (
          <LightsOutMode
            key={`lights-${modeResetKey}`}
            personalBests={personalBests}
            onUpdatePB={handleUpdatePB}
            onRunComplete={setResult}
            onBurst={handleBurst}
            onShake={handleShake}
            onChampionshipShower={handleChampionshipShower}
            modalOpen={result !== null}
          />
        )}
        {mode === 'reflex' && (
          <TrackReflexMode
            key={`reflex-${modeResetKey}`}
            personalBests={personalBests}
            onUpdatePB={handleUpdatePB}
            onRunComplete={setResult}
            onBurst={handleBurst}
            onShake={handleShake}
            onChampionshipShower={handleChampionshipShower}
            modalOpen={result !== null}
          />
        )}
        {mode === 'shift' && (
          <ShiftMasterMode
            key={`shift-${modeResetKey}`}
            personalBests={personalBests}
            onUpdatePB={handleUpdatePB}
            onRunComplete={setResult}
            onBurst={handleBurst}
            onShake={handleShake}
            onChampionshipShower={handleChampionshipShower}
            modalOpen={result !== null}
          />
        )}
      </main>

      {/* Sleek bottom pill mode switcher anchored in mobile thumb zone */}
      <nav
        aria-label="Game modes"
        className="relative z-40 shrink-0 w-full flex items-center justify-center px-4 pb-safe pt-2"
      >
        <div
          role="tablist"
          aria-label="Select game mode"
          className="inline-flex items-center gap-1 p-1 rounded-full border border-white/[0.1] bg-[#0C0E14]/90 backdrop-blur-md shadow-[0_10px_30px_rgba(0,0,0,0.65)]"
        >
          {MODE_TABS.map((tab) => {
            const active = mode === tab.id;
            const Icon = tab.id === 'lights' ? Zap : tab.id === 'reflex' ? Crosshair : Gauge;
            const activeAccent =
              tab.id === 'lights'
                ? 'bg-[#FF1E3C] text-white shadow-[0_0_20px_rgba(255,30,60,0.45)]'
                : tab.id === 'reflex'
                  ? 'bg-[#00F0FF] text-[#08090C] shadow-[0_0_20px_rgba(0,240,255,0.45)]'
                  : 'bg-[#FFD700] text-[#08090C] shadow-[0_0_20px_rgba(255,215,0,0.4)]';
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSwitchMode(tab.id)}
                className={`min-h-[42px] px-3.5 sm:px-5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                  active ? activeAccent : 'text-[#9CA3B5] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Glassmorphic Telemetry Result Card modal */}
      <TelemetryModal
        result={result}
        onClose={() => setResult(null)}
        onPlayAgain={handlePlayAgain}
      />
    </div>
  );
}
