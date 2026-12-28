import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { closeDatabaseConnection, DB_NAME } from '../../database/db';
import { createFullBackupPayload } from '../../database/backup';
import { getStoredGeminiApiKey, saveStoredGeminiApiKey } from '../../services/gemini-enrichment';
import { AppDataProvider } from '../../shared/context/AppDataContext';

const SAMPLE_SRT_CONTENT = `1
00:00:00,200 --> 00:00:02,600
I used to figure out these puzzles on my own.

2
00:00:02,700 --> 00:00:10,500
[Applause]

3
00:00:10,600 --> 00:00:14,000
Everybody was cracking up during that bizarre audition.
`;

async function resetDb() {
  closeDatabaseConnection();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
  window.localStorage.clear();
}

describe('Automatic .srt import, CEFR extraction, Add-to-Vocabulary & local Gemini key', () => {
  beforeEach(async () => {
    await resetDb();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    cleanup();
    await resetDb();
  });

  it(
    'imports an .srt directly with exact timings, curated A2–C1 vocabulary, and lets the user add an unannotated word to Vocabulario',
    async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('mymemory.translated.net')) {
          const translatedText = url.includes('puzzles')
            ? 'Solía resolver estos acertijos por mi cuenta.'
            : 'Todos se morían de risa durante esa audición extraña.';
          return new Response(
            JSON.stringify({ responseStatus: 200, responseData: { translatedText } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      });

      render(
        <AppDataProvider>
          <App />
        </AppDataProvider>
      );

      const importBtn = await screen.findByRole('button', { name: /Importar JSON/i }, { timeout: 4000 });
      fireEvent.click(importBtn);

      const dialog = screen.getByRole('dialog');
      fireEvent.click(within(dialog).getByRole('tab', { name: /Desde subtítulos/i }));

      fireEvent.change(within(dialog).getByLabelText(/Título de la lectura/i), {
        target: { value: 'Audition Story Clip' },
      });
      fireEvent.change(within(dialog).getByLabelText(/Enlace de YouTube/i), {
        target: { value: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      });
      fireEvent.change(within(dialog).getByLabelText(/Contenido \.srt/i), {
        target: { value: SAMPLE_SRT_CONTENT },
      });

      // Live preview displays sentences, applause pause, and curated A2-C1 count
      expect(
        within(dialog).getByText(/Subtítulos listos con sincronización exacta para karaoke/i)
      ).toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole('button', { name: /Importar y organizar/i }));

      // Modal closes and ReadingView shows the newly imported text with translations
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      expect(await screen.findByRole('heading', { name: 'Audition Story Clip' })).toBeInTheDocument();
      expect(
        screen.getByText('Solía resolver estos acertijos por mi cuenta.')
      ).toBeInTheDocument();

      // Curated phrasal verb "cracking up" was extracted and underlined automatically
      expect(
        screen.getByRole('button', { name: /Consultar expresión "cracking up"/i })
      ).toBeInTheDocument();

      // Click an unannotated word ("bizarre") and add it to Vocabulario manually
      fireEvent.click(screen.getByText('bizarre'));

      const panel = await screen.findByRole('dialog');
      fireEvent.click(within(panel).getByRole('button', { name: /Añadir a Vocabulario/i }));

      fireEvent.change(within(panel).getByLabelText(/Traducción al español/i), {
        target: { value: 'extraño / insólito' },
      });
      fireEvent.change(within(panel).getByLabelText(/Nivel CEFR/i), {
        target: { value: 'B2' },
      });
      fireEvent.click(within(panel).getByRole('button', { name: /Guardar en Vocabulario/i }));

      expect(await within(panel).findByText(/Añadido a Vocabulario/i)).toBeInTheDocument();

      // Close ContextPanel and check Vocabulario section has both curated items and newly added "bizarre"
      fireEvent.click(within(panel).getByRole('button', { name: /Cerrar panel/i }));
      const mainNav = screen.getByRole('navigation', { name: 'Navegación principal' });
      fireEvent.click(within(mainNav).getByRole('button', { name: /^Vocabulario$/i }));

      expect(await screen.findByText('cracking up')).toBeInTheDocument();
      expect(screen.getByText('used to')).toBeInTheDocument();
      expect(screen.getByText('bizarre')).toBeInTheDocument();
      expect(screen.getByText('extraño / insólito')).toBeInTheDocument();
    },
    15000
  );

  it('saves optional Gemini API key in Settings locally and never exports it in backups', async () => {
    render(
      <AppDataProvider>
        <App />
      </AppDataProvider>
    );

    const mainNav = await screen.findByRole(
      'navigation',
      { name: 'Navegación principal' },
      { timeout: 4000 }
    );
    fireEvent.click(within(mainNav).getByRole('button', { name: /^Configuración$/i }));

    const keyInput = await screen.findByLabelText(/Clave personal de Gemini API/i);
    fireEvent.change(keyInput, { target: { value: 'AIzaSecretLocalKey999' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar clave/i }));

    expect(getStoredGeminiApiKey()).toBe('AIzaSecretLocalKey999');

    const backup = await createFullBackupPayload();
    const serialized = JSON.stringify(backup);
    expect(serialized).not.toContain('AIzaSecretLocalKey999');

    // Clean removal via Settings button
    fireEvent.click(screen.getByRole('button', { name: /^Quitar$/i }));
    expect(getStoredGeminiApiKey()).toBe('');
    saveStoredGeminiApiKey('');
  });

  it('extracts CEFR vocabulary in 1 click from Vocabulario for an existing text imported with empty verbos', async () => {
    render(
      <AppDataProvider>
        <App />
      </AppDataProvider>
    );

    const importBtn = await screen.findByRole('button', { name: /Importar JSON/i }, { timeout: 4000 });
    fireEvent.click(importBtn);

    const dialog = screen.getByRole('dialog');
    const jsonWithoutVerbs = JSON.stringify({
      titulo: 'Empty Verbs Interview',
      oraciones: [
        {
          en: 'Actually, I never expected to come across such a hilarious moment.',
          es: 'En realidad, nunca esperé toparme con un momento tan divertido.',
          parrafo: 1,
        },
        {
          en: 'At the end of the day, we had to figure out how to move on.',
          es: 'Al final del día, tuvimos que descubrir cómo seguir adelante.',
          parrafo: 1,
        },
      ],
      verbos: [],
    });

    fireEvent.change(within(dialog).getByLabelText(/Contenido JSON/i), {
      target: { value: jsonWithoutVerbs },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Importar texto/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // ReadingView shows the 1-click button because activeVerbs is 0
    expect(
      await screen.findByRole('button', { name: /Extraer vocabulario A2–C1/i })
    ).toBeInTheDocument();

    // Navigate to Vocabulario — sees existing text without vocabulary & offers 1-click extraction
    const mainNav = screen.getByRole('navigation', { name: 'Navegación principal' });
    fireEvent.click(within(mainNav).getByRole('button', { name: /^Vocabulario$/i }));

    const extractBtn = await screen.findByRole('button', {
      name: /Extraer vocabulario automáticamente/i,
    });
    fireEvent.click(extractBtn);

    // Extracted curated expressions immediately populate Vocabulario
    expect(await screen.findByText('come across')).toBeInTheDocument();
    expect(screen.getByText('at the end of the day')).toBeInTheDocument();
    expect(screen.getByText('figure out')).toBeInTheDocument();
    expect(screen.getByText('move on')).toBeInTheDocument();
  });
});
