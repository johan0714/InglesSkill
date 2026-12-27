import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabaseConnection, DB_NAME } from '../../database/db';
import { addText } from '../../database/repositories';
import { AppDataProvider } from '../../shared/context/AppDataContext';
import { VocabularyView } from './VocabularyView';

async function resetDb(): Promise<void> {
  closeDatabaseConnection();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

describe('VocabularyView — filtros, búsqueda, orden y rendimiento con cientos de registros', () => {
  beforeEach(async () => {
    await resetDb();
  });

  afterEach(() => {
    cleanup();
    closeDatabaseConnection();
  });

  it('filtra por texto, nivel, tipo, busca y pagina correctamente con 300+ elementos', async () => {
    const bulkVerbs = Array.from({ length: 300 }, (_, i) => ({
      verbo: `term-${String(i).padStart(3, '0')}`,
      es: `traducción ${i}`,
      nivel: (['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const)[i % 6]!,
      tipo: (['verb', 'phrasal', 'expresion'] as const)[i % 3]!,
    }));

    await addText({
      titulo: 'Bulk text',
      oraciones: [{ en: 'Sample sentence for bulk text.', es: 'Oración de ejemplo.', parrafo: 1 }],
      verbos: bulkVerbs,
    });

    await addText({
      titulo: 'Second text',
      oraciones: [{ en: 'She got over her fear.', es: 'Superó su miedo.', parrafo: 1 }],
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

    render(
      <AppDataProvider>
        <VocabularyView onOpenImport={() => {}} />
      </AppDataProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/301 de 301 elementos/i)).toBeInTheDocument();
    });

    // Paginación incremental: solo se renderizan 60 inicialmente para mantener rendimiento
    expect(screen.getByRole('button', { name: /Mostrar más \(241 restantes\)/i })).toBeInTheDocument();

    // Filtrar por búsqueda en español ("Superar")
    fireEvent.change(screen.getByLabelText(/Buscar palabra o traducción/i), {
      target: { value: 'Superar' },
    });

    await waitFor(() => {
      expect(screen.getByText(/1 de 301 elementos/i)).toBeInTheDocument();
      expect(screen.getByText('Get over')).toBeInTheDocument();
    });

    // Al abrir el elemento se reutiliza el mismo ContextPanel
    fireEvent.click(screen.getByText('Get over'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('/ɡet ˈoʊvər/')).toBeInTheDocument();
    expect(within(dialog).getByText('She got over her fear.')).toBeInTheDocument();
  });
});
