export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type CEFRLevel = (typeof CEFR_LEVELS)[number];

export const VOCAB_TYPES = ['verb', 'phrasal', 'expresion'] as const;
export type VocabType = (typeof VOCAB_TYPES)[number];

export const SPEECH_SPEEDS = [0.75, 0.9, 1.0, 1.1] as const;
export type SpeechSpeed = (typeof SPEECH_SPEEDS)[number];

export const YOUGLISH_ACCENTS = ['us', 'uk', 'aus'] as const;
export type YouGlishAccent = (typeof YOUGLISH_ACCENTS)[number];

export type NavigationSection = 'lectura' | 'vocabulario' | 'dificiles' | 'configuracion';

export interface TextRecord {
  id: string;
  titulo: string;
  tituloNormalizado: string;
  importadoEn: string;
  youtubeUrl?: string;
}

export interface SentenceRecord {
  id: string;
  textoId: string;
  en: string;
  es: string;
  parrafo: number;
  orden: number;
  inicio?: number;
  fin?: number;
}

export interface VerbRecord {
  id: string;
  textoId: string;
  verbo: string;
  verboNormalizado: string;
  es: string;
  nivel: CEFRLevel;
  tipo: VocabType;
  ipa?: string;
  explicacion?: string;
  ejemplos?: string[];
}

export interface DifficultWordRecord {
  id: string;
  textoId: string | null;
  oracionId: string | null;
  palabra: string;
  oracionOriginal: string;
  traduccion: string;
  tipo: VocabType | null;
  nivel: CEFRLevel | null;
  ipa?: string;
  nota?: string;
  guardadaEn: string;
  origenEliminado: boolean;
  dedupeKey: string;
}

export interface SettingsRecord {
  key: 'app';
  ocultarTraducciones: boolean;
  velocidadVoz: SpeechSpeed;
  vozSeleccionada: string | null;
  acentoYouGlish: YouGlishAccent;
}

export const DEFAULT_SETTINGS: SettingsRecord = {
  key: 'app',
  ocultarTraducciones: false,
  velocidadVoz: 0.9,
  vozSeleccionada: null,
  acentoYouGlish: 'us',
};

export const VOCAB_TYPE_LABELS: Record<VocabType, string> = {
  verb: 'Verbo',
  phrasal: 'Phrasal verb',
  expresion: 'Expresión',
};

export const YOUGLISH_ACCENT_LABELS: Record<YouGlishAccent, string> = {
  us: 'Estados Unidos (US)',
  uk: 'Reino Unido (UK)',
  aus: 'Australia (AU)',
};

export const YOUGLISH_ACCENT_SHORT: Record<YouGlishAccent, string> = {
  us: 'US',
  uk: 'UK',
  aus: 'AU',
};
