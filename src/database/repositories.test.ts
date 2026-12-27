import { beforeEach, describe, expect, it } from 'vitest';
import { createDifficultWordsExportPayload, createFullBackupPayload } from './backup';
import { closeDatabaseConnection, DB_NAME } from './db';
import {
  addText,
  clearAllData,
  deleteText,
  loadAllData,
  mergeImportedDifficultWords,
  replaceText,
  restoreFullBackup,
  saveDifficultWord,
  saveSettings,
  updateDifficultWordNote,
  updateTextYouTubeUrl,
} from './repositories';
import {
  parseAndValidateDifficultWordsJson,
  parseAndValidateFullBackupJson,
} from '../utils/json-validator';

async function resetDb(): Promise<void> {
  closeDatabaseConnection();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

describe('IndexedDB repositories & integrity', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('persiste múltiples textos y recarga estado completo desde IndexedDB', async () => {
    await addText({
      titulo: 'My experience in Australia',
      oraciones: [{ en: 'I used to work as a painter.', es: 'Solía trabajar como pintor.', parrafo: 1 }],
      verbos: [{ verbo: 'Used to', es: 'Solía', nivel: 'A2', tipo: 'expresion' }],
    });
    await addText({
      titulo: 'Daily routine',
      oraciones: [{ en: 'I wake up early.', es: 'Me despierto temprano.', parrafo: 1 }],
      verbos: [{ verbo: 'Wake up', es: 'Despertarse', nivel: 'A2', tipo: 'phrasal' }],
    });

    // Simulate reload by closing and reopening IndexedDB connection
    closeDatabaseConnection();
    const snapshot = await loadAllData();
    expect(snapshot.texts).toHaveLength(2);
    expect(snapshot.sentences).toHaveLength(2);
    expect(snapshot.verbs).toHaveLength(2);
  });

  it('conserva las palabras difíciles intactas al eliminar un texto marcándolas como origen eliminado', async () => {
    const imported = await addText({
      titulo: 'Text to delete',
      oraciones: [{ en: 'She finally got over her fear.', es: 'Por fin superó su miedo.', parrafo: 1 }],
      verbos: [
        {
          verbo: 'Get over',
          es: 'Superar',
          nivel: 'B1',
          tipo: 'phrasal',
          ipa: '/ɡet ˈoʊvər/',
        },
      ],
    });

    const saved = await saveDifficultWord({
      textoId: imported.text.id,
      oracionId: imported.sentences[0]!.id,
      palabra: 'Get over',
      oracionOriginal: imported.sentences[0]!.en,
      traduccion: 'Superar',
      tipo: 'phrasal',
      nivel: 'B1',
      ipa: '/ɡet ˈoʊvər/',
      nota: 'No confundir con obtener',
    });
    expect(saved.created).toBe(true);

    const delResult = await deleteText(imported.text.id);
    expect(delResult.preservedDifficultCount).toBe(1);

    closeDatabaseConnection();
    const after = await loadAllData();
    expect(after.texts).toHaveLength(0);
    expect(after.sentences).toHaveLength(0);
    expect(after.verbs).toHaveLength(0);
    expect(after.difficultWords).toHaveLength(1);
    const preserved = after.difficultWords[0]!;
    expect(preserved.textoId).toBeNull();
    expect(preserved.oracionId).toBeNull();
    expect(preserved.origenEliminado).toBe(true);
    expect(preserved.palabra).toBe('Get over');
    expect(preserved.traduccion).toBe('Superar');
    expect(preserved.ipa).toBe('/ɡet ˈoʊvər/');
    expect(preserved.nota).toBe('No confundir con obtener');
    expect(preserved.oracionOriginal).toBe('She finally got over her fear.');
  });

  it('conserva las palabras difíciles intactas al reemplazar un texto', async () => {
    const original = await addText({
      titulo: 'Original title',
      oraciones: [{ en: 'We need to find out.', es: 'Necesitamos descubrirlo.', parrafo: 1 }],
      verbos: [{ verbo: 'Find out', es: 'Descubrir', nivel: 'B1', tipo: 'phrasal' }],
    });

    await saveDifficultWord({
      textoId: original.text.id,
      oracionId: original.sentences[0]!.id,
      palabra: 'Find out',
      oracionOriginal: original.sentences[0]!.en,
      traduccion: 'Descubrir',
      tipo: 'phrasal',
      nivel: 'B1',
    });

    const replaced = await replaceText(original.text.id, {
      titulo: 'Original title',
      oraciones: [{ en: 'Brand new sentence.', es: 'Oración totalmente nueva.', parrafo: 1 }],
      verbos: [{ verbo: 'Improve', es: 'Mejorar', nivel: 'A2', tipo: 'verb' }],
    });
    expect(replaced.preservedDifficultCount).toBe(1);

    const after = await loadAllData();
    expect(after.texts).toHaveLength(1);
    expect(after.sentences[0]?.en).toBe('Brand new sentence.');
    expect(after.verbs[0]?.verbo).toBe('Improve');
    expect(after.difficultWords).toHaveLength(1);
    expect(after.difficultWords[0]?.textoId).toBeNull();
    expect(after.difficultWords[0]?.oracionId).toBeNull();
    expect(after.difficultWords[0]?.origenEliminado).toBe(true);
    expect(after.difficultWords[0]?.palabra).toBe('Find out');
  });

  it('evita duplicados al guardar palabras difíciles y al importarlas desde JSON', async () => {
    const first = await saveDifficultWord({
      textoId: null,
      oracionId: null,
      palabra: 'Used to',
      oracionOriginal: 'I used to work as a painter.',
      traduccion: 'Solía',
      tipo: 'expresion',
      nivel: 'A2',
    });
    expect(first.created).toBe(true);

    const duplicate = await saveDifficultWord({
      textoId: null,
      oracionId: null,
      palabra: '  used   to ',
      oracionOriginal: 'I used to work as a painter.',
      traduccion: 'Solía',
      tipo: 'expresion',
      nivel: 'A2',
    });
    expect(duplicate.created).toBe(false);

    const exported = await createDifficultWordsExportPayload();
    const parsed = parseAndValidateDifficultWordsJson(JSON.stringify(exported));
    expect(parsed.ok).toBe(true);

    const merged = await mergeImportedDifficultWords(parsed.data!);
    expect(merged.added).toBe(0);
    expect(merged.skipped).toBe(1);
  });

  it('exporta y recupera un respaldo completo atómicamente incluyendo notas y configuración', async () => {
    const t = await addText({
      titulo: 'Backup test',
      oraciones: [{ en: 'I have a good grasp of English.', es: 'Tengo un buen dominio del inglés.', parrafo: 1 }],
      verbos: [{ verbo: 'a good grasp of', es: 'un buen dominio de', nivel: 'B2', tipo: 'expresion' }],
    });

    const saved = await saveDifficultWord({
      textoId: t.text.id,
      oracionId: t.sentences[0]!.id,
      palabra: 'a good grasp of',
      oracionOriginal: t.sentences[0]!.en,
      traduccion: 'un buen dominio de',
      tipo: 'expresion',
      nivel: 'B2',
    });
    await updateDifficultWordNote(saved.record.id, 'Expresión clave B2');
    await saveSettings({ ocultarTraducciones: true, velocidadVoz: 0.75, acentoYouGlish: 'uk' });

    const backup = await createFullBackupPayload();
    const backupText = JSON.stringify(backup);

    await clearAllData();
    const emptySnapshot = await loadAllData();
    expect(emptySnapshot.texts).toHaveLength(0);
    expect(emptySnapshot.difficultWords).toHaveLength(0);

    const validated = parseAndValidateFullBackupJson(backupText);
    expect(validated.ok).toBe(true);
    expect(validated.data?.summary.textsCount).toBe(1);
    expect(validated.data?.summary.difficultWordsCount).toBe(1);

    await restoreFullBackup(validated.data!.payload);
    closeDatabaseConnection();

    const restored = await loadAllData();
    expect(restored.texts).toHaveLength(1);
    expect(restored.sentences).toHaveLength(1);
    expect(restored.verbs).toHaveLength(1);
    expect(restored.difficultWords).toHaveLength(1);
    expect(restored.difficultWords[0]?.nota).toBe('Expresión clave B2');
    expect(restored.settings.ocultarTraducciones).toBe(true);
    expect(restored.settings.velocidadVoz).toBe(0.75);
    expect(restored.settings.acentoYouGlish).toBe('uk');
  });

  it('persiste youtubeUrl (vía actualización o JSON) e inicio por oración en IndexedDB y respaldos', async () => {
    const added = await addText({
      titulo: 'TED Talk Sync',
      oraciones: [
        { en: 'Hello everyone.', es: 'Hola a todos.', parrafo: 1, inicio: 14 },
      ],
      verbos: [],
    });

    await updateTextYouTubeUrl(added.text.id, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');

    closeDatabaseConnection();
    const loaded = await loadAllData();
    expect(loaded.texts[0]?.youtubeUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(loaded.sentences[0]?.inicio).toBe(14);

    const backup = await createFullBackupPayload();
    const validated = parseAndValidateFullBackupJson(JSON.stringify(backup));
    expect(validated.ok).toBe(true);
    expect(validated.data?.payload.texts[0]?.youtubeUrl).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
    expect(validated.data?.payload.sentences[0]?.inicio).toBe(14);
  });
});
