import type { DifficultWordsExportPayload, FullBackupPayload } from '../types/import';
import { loadAllData } from './repositories';

export async function createFullBackupPayload(): Promise<FullBackupPayload> {
  const snapshot = await loadAllData();
  return {
    app: 'ingles-estudio-personal',
    type: 'full-backup',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    texts: snapshot.texts,
    sentences: snapshot.sentences,
    verbs: snapshot.verbs,
    difficultWords: snapshot.difficultWords,
    settings: snapshot.settings,
  };
}

export async function createDifficultWordsExportPayload(): Promise<DifficultWordsExportPayload> {
  const snapshot = await loadAllData();
  return {
    app: 'ingles-estudio-personal',
    type: 'difficult-words',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    difficultWords: snapshot.difficultWords.map(({ dedupeKey: _ignored, ...rest }) => rest),
  };
}

export function downloadJsonFile(data: unknown, filename: string): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatBackupDateForFilename(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}
