export type GameState =
  | 'TITLE_MENU'
  | 'PLAYING'
  | 'PAUSED'
  | 'ROUND_SUMMARY'
  | 'GAME_OVER'
  | 'VICTORY';

export type MarbleColor = 'ruby' | 'turquoise' | 'amber' | 'emerald' | 'amethyst';

export type PowerUpType = 'bomb' | 'reverse' | 'slow' | 'accuracy';

export interface Vec2 {
  x: number;
  y: number;
}

export interface TrackSample {
  x: number;
  y: number;
  dist: number;
  angle: number;
}

export interface LevelConfig {
  id: number;
  name: string;
  subtitle: string;
  colors: MarbleColor[];
  targetMarbles: number;
  initialCount: number;
  baseSpeed: number;
  introSpeed: number;
  introDistance: number;
  shooter: Vec2;
  controlPoints: Vec2[];
}

export interface Marble {
  id: number;
  color: MarbleColor;
  dist: number;
  visualOffset: number; // smooth easing shift on insertion
  scale: number; // pop-in scale
  powerUp: PowerUpType | null;
  powerUpTimer: number;
  flash: number;
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: MarbleColor;
  trail: { x: number; y: number }[];
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  ring?: boolean;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface BonusCoin {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  pulse: number;
}

export interface ActiveEffects {
  reverse: number;
  slow: number;
  accuracy: number;
}

export interface HudSnapshot {
  state: GameState;
  score: number;
  highScore: number;
  levelIndex: number;
  levelCount: number;
  levelName: string;
  lives: number;
  maxLives: number;
  progress: number; // 0..1 towards stopping spawns
  spawningDone: boolean;
  chainRemaining: number;
  dangerRatio: number; // 0..1 how close lead marble is to sinkhole
  comboBest: number;
  levelScore: number;
  levelTimeSec: number;
  levelBonus: number;
  unlockedLevel: number;
  activeEffects: ActiveEffects;
  muted: boolean;
}

export interface MarblePalette {
  base: string;
  light: string;
  dark: string;
  rim: string;
  glyph: string;
  label: string;
}

export const VIRTUAL_WIDTH = 1200;
export const VIRTUAL_HEIGHT = 675;
export const MARBLE_RADIUS = 17.5;
export const MARBLE_SPACING = MARBLE_RADIUS * 2 - 0.5; // slight snug contact feel

export const MARBLE_PALETTES: Record<MarbleColor, MarblePalette> = {
  ruby: {
    base: '#d93843',
    light: '#ff8a8f',
    dark: '#6e1018',
    rim: '#ffb3b5',
    glyph: '#ffe4e6',
    label: 'Yoqut',
  },
  turquoise: {
    base: '#19a7b8',
    light: '#7ce8f5',
    dark: '#084852',
    rim: '#b6f6ff',
    glyph: '#e0fcff',
    label: 'Feruza',
  },
  amber: {
    base: '#e59a1a',
    light: '#ffdf78',
    dark: '#6f4200',
    rim: '#fff1b5',
    glyph: '#fff8db',
    label: 'Qahrabo',
  },
  emerald: {
    base: '#28a862',
    light: '#8af0b4',
    dark: '#0c4727',
    rim: '#c7ffe0',
    glyph: '#e6fff1',
    label: 'Zumrad',
  },
  amethyst: {
    base: '#8d55cf',
    light: '#d3b2ff',
    dark: '#38195e',
    rim: '#e9d8ff',
    glyph: '#f5edff',
    label: 'Binafsha',
  },
};

export const POWERUP_META: Record<PowerUpType, { color: string; label: string }> = {
  bomb: { color: '#ff6b35', label: 'Bomba' },
  reverse: { color: '#38bdf8', label: 'Orqaga' },
  slow: { color: '#a3e635', label: 'Sekin' },
  accuracy: { color: '#facc15', label: 'Nishon' },
};
