import type {
  CEFRLevel,
  DifficultWordRecord,
  SentenceRecord,
  SettingsRecord,
  TextRecord,
  VerbRecord,
  VocabType,
} from './domain';

export interface ValidationErrorItem {
  campo: string;
  motivo: string;
}

export interface ImportedSentenceInput {
  en: string;
  es: string;
  parrafo: number;
  inicio?: number;
  fin?: number;
}

export interface ImportedVerbInput {
  verbo: string;
  es: string;
  nivel: CEFRLevel;
  tipo: VocabType;
  ipa?: string;
  explicacion?: string;
  ejemplos?: string[];
}

export interface ImportedContentPayload {
  titulo: string;
  youtubeUrl?: string;
  oraciones: ImportedSentenceInput[];
  verbos: ImportedVerbInput[];
}

export interface ValidationResult<T> {
  ok: boolean;
  data?: T;
  errors: ValidationErrorItem[];
  warnings: string[];
}

export interface DifficultWordsExportPayload {
  app: 'ingles-estudio-personal';
  type: 'difficult-words';
  schemaVersion: 1;
  exportedAt: string;
  difficultWords: Omit<DifficultWordRecord, 'dedupeKey'>[];
}

export interface FullBackupPayload {
  app: 'ingles-estudio-personal';
  type: 'full-backup';
  schemaVersion: 1;
  exportedAt: string;
  texts: TextRecord[];
  sentences: SentenceRecord[];
  verbs: VerbRecord[];
  difficultWords: DifficultWordRecord[];
  settings: SettingsRecord;
}

export interface FullBackupSummary {
  textsCount: number;
  sentencesCount: number;
  verbsCount: number;
  difficultWordsCount: number;
  exportedAt: string;
}
