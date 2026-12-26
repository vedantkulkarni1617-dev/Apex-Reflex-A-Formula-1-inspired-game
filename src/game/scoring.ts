import type { PersonalBests, RankTier } from './types';

const STORAGE_KEY = 'apex_reflex_pbs_v1';

export function loadPersonalBests(): PersonalBests {
  if (typeof window === 'undefined') {
    return {
      lightsBestMs: null,
      lightsBestAvgMs: null,
      reflexBestScore: null,
      shiftBestScore: null,
    };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        lightsBestMs: null,
        lightsBestAvgMs: null,
        reflexBestScore: null,
        shiftBestScore: null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersonalBests>;
    return {
      lightsBestMs: typeof parsed.lightsBestMs === 'number' ? parsed.lightsBestMs : null,
      lightsBestAvgMs: typeof parsed.lightsBestAvgMs === 'number' ? parsed.lightsBestAvgMs : null,
      reflexBestScore: typeof parsed.reflexBestScore === 'number' ? parsed.reflexBestScore : null,
      shiftBestScore: typeof parsed.shiftBestScore === 'number' ? parsed.shiftBestScore : null,
    };
  } catch {
    return {
      lightsBestMs: null,
      lightsBestAvgMs: null,
      reflexBestScore: null,
      shiftBestScore: null,
    };
  }
}

export function savePersonalBests(pbs: PersonalBests): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pbs));
  } catch {
    // Ignore storage errors
  }
}

export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(3)}s`;
}

// Lights Out tier & percentile (normal-ish human F1 start curve, lower is better)
export function getLightsTierLabel(ms: number): string {
  if (ms < 185) return 'F1 WORLD CHAMPION TIER';
  if (ms < 215) return 'PRO DRIVER TIER';
  if (ms < 255) return 'GT3 QUALIFYING TIER';
  if (ms < 310) return 'CLUB RACER TIER';
  return 'ROOKIE TESTER TIER';
}

export function evaluateLightsRun(avgMs: number): { tier: RankTier; percentile: number } {
  if (avgMs <= 195) {
    const pct = Math.min(99.6, 94 + ((195 - avgMs) / 60) * 5.6);
    return { tier: 'F1 World Champion', percentile: Number(pct.toFixed(1)) };
  }
  if (avgMs <= 230) {
    const pct = 78 + ((230 - avgMs) / 35) * 16;
    return { tier: 'F2', percentile: Number(pct.toFixed(1)) };
  }
  if (avgMs <= 275) {
    const pct = 46 + ((275 - avgMs) / 45) * 32;
    return { tier: 'GT3', percentile: Number(pct.toFixed(1)) };
  }
  const pct = Math.max(8, 46 - ((avgMs - 275) / 140) * 38);
  return { tier: 'Rookie', percentile: Number(pct.toFixed(1)) };
}

// Track Reflex tier & percentile (higher score is better)
export function evaluateReflexRun(score: number): { tier: RankTier; percentile: number } {
  if (score >= 9500) {
    const pct = Math.min(99.5, 93 + ((score - 9500) / 5500) * 6.5);
    return { tier: 'F1 World Champion', percentile: Number(pct.toFixed(1)) };
  }
  if (score >= 5800) {
    const pct = 74 + ((score - 5800) / 3700) * 19;
    return { tier: 'F2', percentile: Number(pct.toFixed(1)) };
  }
  if (score >= 2800) {
    const pct = 42 + ((score - 2800) / 3000) * 32;
    return { tier: 'GT3', percentile: Number(pct.toFixed(1)) };
  }
  const pct = Math.max(6, (score / 2800) * 42);
  return { tier: 'Rookie', percentile: Number(pct.toFixed(1)) };
}

// Shift Master tier & percentile (max 7000 + speed/perfect bonus)
export function evaluateShiftRun(score: number): { tier: RankTier; percentile: number } {
  if (score >= 6200) {
    const pct = Math.min(99.7, 92 + ((score - 6200) / 1400) * 7.7);
    return { tier: 'F1 World Champion', percentile: Number(pct.toFixed(1)) };
  }
  if (score >= 4900) {
    const pct = 72 + ((score - 4900) / 1300) * 20;
    return { tier: 'F2', percentile: Number(pct.toFixed(1)) };
  }
  if (score >= 3400) {
    const pct = 40 + ((score - 3400) / 1500) * 32;
    return { tier: 'GT3', percentile: Number(pct.toFixed(1)) };
  }
  const pct = Math.max(5, (score / 3400) * 40);
  return { tier: 'Rookie', percentile: Number(pct.toFixed(1)) };
}
