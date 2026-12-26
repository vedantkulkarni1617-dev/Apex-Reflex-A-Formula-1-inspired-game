export type GameMode = 'lights' | 'reflex' | 'shift';

export type RankTier = 'Rookie' | 'GT3' | 'F2' | 'F1 World Champion';

export interface PersonalBests {
  lightsBestMs: number | null;
  lightsBestAvgMs: number | null;
  reflexBestScore: number | null;
  shiftBestScore: number | null;
}

export interface TelemetrySplit {
  label: string;
  value: string;
  accent?: 'crimson' | 'cyan' | 'gold' | 'neutral';
}

export interface RunResult {
  mode: GameMode;
  headlineLabel: string;
  primaryMetric: string;
  numericValue: number;
  isNewBest: boolean;
  tier: RankTier;
  percentile: number;
  splits: TelemetrySplit[];
  shareText: string;
  rawMetrics: Record<string, string | number | boolean | number[]>;
}

export interface EngineerDebrief {
  radioCall: string;
  diagnosis: string;
  nextDrill: string;
  focusTag: string;
}

export interface ParticleBurstEvent {
  x: number;
  y: number;
  color: string;
  count?: number;
  speed?: number;
  ring?: boolean;
  text?: string;
}

export type ShakeIntensity = 'light' | 'heavy';
