import { useEffect, useState } from 'react';
import { Check, Copy, Radio, RotateCcw, Trophy, X } from 'lucide-react';
import type { EngineerDebrief, RunResult } from '../game/types';

interface TelemetryModalProps {
  result: RunResult | null;
  onClose: () => void;
  onPlayAgain: () => void;
}

const TIER_STYLES: Record<RunResult['tier'], { text: string; bar: string; border: string }> = {
  'F1 World Champion': {
    text: 'text-[#FFD700]',
    bar: 'bg-[#FFD700]',
    border: 'border-[#FFD700]/40',
  },
  F2: {
    text: 'text-[#00F0FF]',
    bar: 'bg-[#00F0FF]',
    border: 'border-[#00F0FF]/35',
  },
  GT3: {
    text: 'text-[#00E88F]',
    bar: 'bg-[#00E88F]',
    border: 'border-[#00E88F]/30',
  },
  Rookie: {
    text: 'text-[#C5CBD8]',
    bar: 'bg-[#9CA3B5]',
    border: 'border-white/15',
  },
};

export function TelemetryModal({ result, onClose, onPlayAgain }: TelemetryModalProps) {
  const [copied, setCopied] = useState(false);
  const [debrief, setDebrief] = useState<EngineerDebrief | null>(null);
  const [debriefLoading, setDebriefLoading] = useState(false);
  const [debriefError, setDebriefError] = useState<string | null>(null);

  useEffect(() => {
    setCopied(false);
    setDebrief(null);
    setDebriefLoading(false);
    setDebriefError(null);
  }, [result]);

  useEffect(() => {
    if (!result) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, result]);

  if (!result) return null;

  const style = TIER_STYLES[result.tier];
  const topPercent = Math.max(1, Math.round(100 - result.percentile));

  const handleCopyShare = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(result.shareText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = result.shareText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const handleRequestDebrief = async () => {
    if (debriefLoading) return;
    setDebriefLoading(true);
    setDebriefError(null);
    try {
      const response = await fetch('/api/engineer-debrief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: result.mode,
          tier: result.tier,
          primaryMetric: result.primaryMetric,
          percentile: result.percentile,
          metrics: result.rawMetrics,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setDebriefError(typeof data?.error === 'string' ? data.error : 'Unable to reach pit wall radio.');
        return;
      }
      setDebrief(data as EngineerDebrief);
    } catch {
      setDebriefError('Network error reaching the race engineer service.');
    } finally {
      setDebriefLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Telemetry Result Card"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`telemetry-glass relative w-full max-w-[440px] max-h-[90dvh] overflow-y-auto rounded-2xl p-6 border ${style.border} animate-modal-in`}>
        {/* Subtle top accent hairline */}
        <div
          aria-hidden="true"
          className="absolute top-0 left-8 right-8 h-[2px] rounded-full opacity-80"
          style={{
            background:
              result.tier === 'F1 World Champion'
                ? 'linear-gradient(90deg, transparent, #FFD700, transparent)'
                : result.tier === 'F2'
                  ? 'linear-gradient(90deg, transparent, #00F0FF, transparent)'
                  : 'linear-gradient(90deg, transparent, #FF1E3C, transparent)',
          }}
        />

        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#9CA3B5]">
              {result.mode === 'lights'
                ? 'Lights Out'
                : result.mode === 'reflex'
                  ? 'Track Reflex'
                  : 'Shift Master'}{' '}
              · Telemetry Result
            </p>
            <div className="mt-1 flex items-center gap-2">
              {result.tier === 'F1 World Champion' && <Trophy className="w-5 h-5 text-[#FFD700] shrink-0" />}
              <h2 className={`text-xl font-bold tracking-tight ${style.text}`}>
                {result.tier}
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close telemetry card"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] -mt-1 -mr-2 flex items-center justify-center rounded-full text-[#9CA3B5] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Hero metric */}
        <div className="mt-5 pb-5 border-b border-white/[0.08] flex items-baseline justify-between gap-3">
          <div>
            <div className="text-xs text-[#9CA3B5]">{result.headlineLabel}</div>
            <div className="font-mono-tabular font-bold text-4xl sm:text-[42px] leading-none text-white mt-1.5 tracking-tight">
              {result.primaryMetric}
            </div>
          </div>
          {result.isNewBest && (
            <span className="font-mono-tabular text-xs font-bold text-[#FFD700] tracking-wide whitespace-nowrap">
              New personal best
            </span>
          )}
        </div>

        {/* Percentile bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs font-mono-tabular mb-1.5">
            <span className="text-[#9CA3B5]">Global Percentile</span>
            <span className="text-white font-semibold">
              Top {topPercent}% ({result.percentile.toFixed(1)}th)
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${style.bar}`}
              style={{ width: `${Math.max(4, Math.min(100, result.percentile))}%` }}
            />
          </div>
        </div>

        {/* Clean 2x2 splits */}
        <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 font-mono-tabular">
          {result.splits.map((s) => (
            <div key={s.label} className="flex items-baseline justify-between border-b border-white/[0.06] pb-2">
              <span className="text-xs text-[#9CA3B5] font-display">{s.label}</span>
              <span
                className={`text-sm font-semibold ${
                  s.accent === 'gold'
                    ? 'text-[#FFD700]'
                    : s.accent === 'cyan'
                      ? 'text-[#00F0FF]'
                      : s.accent === 'crimson'
                        ? 'text-[#FF1E3C]'
                        : 'text-[#F4F6FA]'
                }`}
              >
                {s.value}
              </span>
            </div>
          ))}
        </div>

        {/* AI Race Engineer Pit Wall Radio Debrief */}
        <div className="mt-5 pt-4 border-t border-white/[0.08]">
          {!debrief && !debriefLoading && !debriefError && (
            <button
              type="button"
              onClick={handleRequestDebrief}
              className="w-full min-h-[44px] px-4 rounded-xl border border-[#00F0FF]/35 bg-[#00F0FF]/[0.06] hover:bg-[#00F0FF]/[0.12] text-[#00F0FF] text-xs font-semibold tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Radio className="w-4 h-4 shrink-0" />
              Request Race Engineer Debrief
            </button>
          )}

          {debriefLoading && (
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-xs text-[#9CA3B5] flex items-center gap-2.5">
              <Radio className="w-4 h-4 text-[#00F0FF] animate-pulse shrink-0" />
              Analyzing telemetry splits on pit wall...
            </div>
          )}

          {debriefError && (
            <div className="rounded-xl border border-[#FF1E3C]/35 bg-[#FF1E3C]/[0.08] p-3.5 text-xs text-[#FF8A99]">
              <p>{debriefError}</p>
              <button
                type="button"
                onClick={handleRequestDebrief}
                className="mt-2 font-semibold text-white underline underline-offset-2 cursor-pointer"
              >
                Retry debrief
              </button>
            </div>
          )}

          {debrief && (
            <div className="rounded-xl border border-[#00F0FF]/25 bg-[#00F0FF]/[0.04] p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 text-[#00F0FF] font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 shrink-0" />
                  Pit Wall Radio
                </span>
                <span className="font-mono-tabular text-[11px] text-[#9CA3B5]">{debrief.focusTag}</span>
              </div>
              <p className="text-white font-medium text-[13px] leading-snug">“{debrief.radioCall}”</p>
              <p className="text-[#C5CBD8] leading-relaxed">{debrief.diagnosis}</p>
              <p className="text-[#9CA3B5] leading-relaxed">
                <span className="text-[#FFD700] font-semibold">Next run: </span>
                {debrief.nextDrill}
              </p>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="mt-5 flex items-center gap-3">
          <button
            type="button"
            onClick={handleCopyShare}
            className="flex-1 min-h-[46px] px-4 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.11] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#00E88F] shrink-0" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 shrink-0" />
                Copy Challenge Score
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="min-h-[46px] px-5 rounded-xl bg-[#FF1E3C] hover:bg-[#FF3652] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
            Run Again
          </button>
        </div>
      </div>
    </div>
  );
}
