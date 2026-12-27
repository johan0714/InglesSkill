import type { YouGlishAccent } from './domain';

export interface YouGlishFetchDoneEvent {
  query: string;
  lang: string;
  accent: string;
  totalResult: number;
}

export interface YouGlishVideoChangeEvent {
  video: string;
  trackNumber: number;
}

export interface YouGlishCaptionChangeEvent {
  caption: string;
  id: number;
}

export interface YouGlishCaptionConsumedEvent {
  id: number;
}

export interface YouGlishPlayerStateChangeEvent {
  state: number;
}

export interface YouGlishSpeedChangeEvent {
  speed: number;
}

export interface YouGlishErrorEvent {
  code: number;
}

export interface YouGlishWidgetEvents {
  onFetchDone?: (event: YouGlishFetchDoneEvent) => void;
  onVideoChange?: (event: YouGlishVideoChangeEvent) => void;
  onCaptionChange?: (event: YouGlishCaptionChangeEvent) => void;
  onCaptionConsumed?: (event: YouGlishCaptionConsumedEvent) => void;
  onPlayerReady?: (event: Record<string, unknown>) => void;
  onPlayerStateChange?: (event: YouGlishPlayerStateChangeEvent) => void;
  onSpeedChange?: (event: YouGlishSpeedChangeEvent) => void;
  onError?: (event: YouGlishErrorEvent) => void;
}

export interface YouGlishWidgetOptions {
  width?: number;
  height?: number;
  autoStart?: 0 | 1;
  components?: number;
  backgroundColor?: string;
  linkColor?: string;
  titleColor?: string;
  captionColor?: string;
  markerColor?: string;
  queryColor?: string;
  panelsBackgroundColor?: string;
  textColor?: string;
  keywordColor?: string;
  captionSize?: number;
  restrictionMode?: 0 | 1;
  videoQuality?: 'default' | 'small' | 'medium' | 'highres';
  events?: YouGlishWidgetEvents;
}

export interface YouGlishWidgetInstance {
  fetch(query: string, lang: string, accent?: YouGlishAccent): void;
  play(): void;
  pause(): void;
  replay(): void;
  next(): void;
  previous(): void;
  move(seconds: number): void;
  getSpeed(): number;
  setSpeed(suggestedRate: number): void;
  close(): void;
  addEventListener(event: keyof YouGlishWidgetEvents, listener: (e: unknown) => void): void;
  removeEventListener(event: keyof YouGlishWidgetEvents, listener: (e: unknown) => void): void;
}

export interface YouGlishNamespace {
  Widget: new (elementOrId: string | HTMLElement, options?: YouGlishWidgetOptions) => YouGlishWidgetInstance;
  PlayerState: {
    UNSTARTED: -1;
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
  Error: {
    PLAYER: 1;
    OUTDATED_BROWSER: 2;
    TIMEOUT: 3;
  };
  getWidget?: (id: string) => YouGlishWidgetInstance | undefined;
}

declare global {
  interface Window {
    YG?: YouGlishNamespace;
    onYouglishAPIReady?: () => void;
  }
}
