import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { closeDatabaseConnection, DB_NAME } from './database/db';
import { YOUGLISH_SCRIPT_SELECTOR } from './services/youglish';
import { AppDataProvider } from './shared/context/AppDataContext';

const EXAMPLE_TEXT_1 = JSON.stringify({
  titulo: 'My experience in Australia',
  oraciones: [
    {
      en: 'I used to work as a painter.',
      es: 'Solía trabajar como pintor.',
      parrafo: 1,
    },
    {
      en: 'It took me months to get over my homesickness.',
      es: 'Me llevó meses superar mi nostalgia.',
      parrafo: 1,
    },
    {
      en: 'Now I have a good grasp of English.',
      es: 'Ahora tengo un buen dominio del inglés.',
      parrafo: 2,
    },
  ],
  verbos: [
    {
      verbo: 'Used to',
      es: 'Solía',
      nivel: 'A2',
      tipo: 'expresion',
    },
    {
      verbo: 'Get',
      es: 'Obtener',
      nivel: 'A1',
      tipo: 'verb',
    },
    {
      verbo: 'Get over',
      es: 'Superar',
      nivel: 'B1',
      tipo: 'phrasal',
      ipa: '/ɡet ˈoʊvər/',
      explicacion: 'Se utiliza para expresar que alguien supera una dificultad.',
      ejemplos: [
        'It took me months to get over the breakup.',
        'She finally got over her fear.',
      ],
    },
    {
      verbo: 'grasp',
      es: 'comprensión',
      nivel: 'B2',
      tipo: 'verb',
    },
    {
      verbo: 'a good grasp of',
      es: 'un buen dominio de',
      nivel: 'B2',
      tipo: 'expresion',
    },
  ],
});

const EXAMPLE_TEXT_2 = JSON.stringify({
  titulo: 'Working remotely',
  oraciones: [
    {
      en: 'We need to find out how to improve.',
      es: 'Necesitamos descubrir cómo mejorar.',
      parrafo: 1,
    },
  ],
  verbos: [
    {
      verbo: 'Find out',
      es: 'Descubrir',
      nivel: 'B1',
      tipo: 'phrasal',
    },
  ],
});

async function resetIndexedDb(): Promise<void> {
  closeDatabaseConnection();
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => resolve();
  });
}

function renderApp() {
  return render(
    <AppDataProvider>
      <App />
    </AppDataProvider>
  );
}

describe('App — criterios de aceptación e integración completa', () => {
  beforeEach(async () => {
    await resetIndexedDb();
    window.localStorage.clear();
    document.querySelectorAll(YOUGLISH_SCRIPT_SELECTOR).forEach((el) => el.remove());
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [
        {
          voiceURI: 'en-us-test',
          name: 'Test US English',
          lang: 'en-US',
          localService: true,
          default: true,
        },
      ],
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      cancel: vi.fn(),
      speak: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      speaking: false,
      paused: false,
      pending: false,
    });
  });

  afterEach(() => {
    cleanup();
    closeDatabaseConnection();
  });

  it('cubre el flujo completo: importar, leer, traducciones, expresiones largas, Escape, desconocidas, difíciles sobrevivientes y YouGlish bajo demanda', async () => {
    renderApp();

    // 1. Estado vacío en Lectura con botón importar JSON
    const emptyImportBtn = await screen.findByRole(
      'button',
      { name: /Importar JSON/i },
      { timeout: 4000 }
    );
    expect(screen.getByText(/Todavía no has importado ningún texto/i)).toBeInTheDocument();

    // YouGlish NO debe cargarse al iniciar la app
    expect(document.querySelectorAll(YOUGLISH_SCRIPT_SELECTOR)).toHaveLength(0);

    // 2. Importar JSON de ejemplo sin errores
    fireEvent.click(emptyImportBtn);
    const textarea = screen.getByLabelText(/Contenido JSON/i);
    fireEvent.change(textarea, { target: { value: EXAMPLE_TEXT_1 } });
    fireEvent.click(screen.getByRole('button', { name: /Importar texto/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'My experience in Australia' })).toBeInTheDocument();
    });
    expect(screen.getByText('Solía trabajar como pintor.')).toBeInTheDocument();

    // 3. Ocultar y mostrar traducciones
    fireEvent.click(screen.getByRole('button', { name: /Ocultar traducciones/i }));
    await waitFor(() => {
      expect(screen.queryByText('Solía trabajar como pintor.')).not.toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Mostrar traducciones/i }));
    await waitFor(() => {
      expect(screen.getByText('Solía trabajar como pintor.')).toBeInTheDocument();
    });

    // 4. Pulsar "used to" abre su consulta contextual y muestra "No disponible" para IPA sin inventarlo
    fireEvent.click(screen.getByRole('button', { name: /Consultar expresión "Used to"/i }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Used to' })).toBeInTheDocument();
    expect(within(dialog).getByText('Solía')).toBeInTheDocument();
    expect(within(dialog).getByText('No disponible')).toBeInTheDocument();
    expect(within(dialog).queryByText('Explicación contextual')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('Ejemplos de uso')).not.toBeInTheDocument();

    // Cerrar con tecla Escape
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // 5. Pulsar "get over" muestra "Superar" (NO "Obtener"), IPA, explicación y ejemplos
    fireEvent.click(screen.getByRole('button', { name: /Consultar expresión "Get over"/i }));
    const getOverDialog = screen.getByRole('dialog');
    expect(within(getOverDialog).getByText('Superar')).toBeInTheDocument();
    expect(within(getOverDialog).queryByText('Obtener')).not.toBeInTheDocument();
    expect(within(getOverDialog).getByText('/ɡet ˈoʊvər/')).toBeInTheDocument();
    expect(
      within(getOverDialog).getByText(/alguien supera una dificultad/i)
    ).toBeInTheDocument();

    // Guardar "Get over" en palabras difíciles
    fireEvent.click(within(getOverDialog).getByRole('button', { name: /Guardar en difíciles/i }));
    await waitFor(() => {
      expect(
        within(getOverDialog).getByRole('button', { name: /Quitar de difíciles/i })
      ).toBeInTheDocument();
    });
    fireEvent.keyDown(window, { key: 'Escape' });

    // 6. Al pulsar exactamente la palabra "good" dentro de "a good grasp of", se abre la expresión completa
    fireEvent.click(screen.getByText('good'));
    const graspDialog = screen.getByRole('dialog');
    expect(within(graspDialog).getByRole('heading', { name: 'a good grasp of' })).toBeInTheDocument();
    expect(within(graspDialog).getByText('un buen dominio de')).toBeInTheDocument();
    expect(document.querySelectorAll(YOUGLISH_SCRIPT_SELECTOR)).toHaveLength(0);
    fireEvent.keyDown(window, { key: 'Escape' });

    // 7. Palabra no importada ("painter") muestra panel básico sin inventar traducción ni nivel
    fireEvent.click(screen.getByRole('button', { name: /Consultar palabra "painter"/i }));
    const unknownDialog = screen.getByRole('dialog');
    expect(
      within(unknownDialog).getByText(/No existe una traducción importada/i)
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // 8. Importar segundo texto y verificar selector múltiple
    fireEvent.click(screen.getByRole('button', { name: /Importar JSON/i }));
    fireEvent.change(screen.getByLabelText(/Contenido JSON/i), {
      target: { value: EXAMPLE_TEXT_2 },
    });
    fireEvent.click(screen.getByRole('button', { name: /Importar texto/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Working remotely' })).toBeInTheDocument();
    });
    const selector = screen.getByLabelText(/Texto seleccionado/i) as HTMLSelectElement;
    expect(selector.options).toHaveLength(2);

    // Volver al texto 1 y eliminarlo; verificar que la palabra difícil "Get over" sobrevive
    fireEvent.change(selector, { target: { value: selector.options[1]!.value } });
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'My experience in Australia' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Eliminar el texto My experience in Australia/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar texto' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Working remotely' })).toBeInTheDocument();
    });

    // Ir a Palabras difíciles y verificar supervivencia + etiqueta de texto eliminado
    const desktopNav = screen.getByRole('navigation', { name: 'Navegación principal' });
    fireEvent.click(within(desktopNav).getByRole('button', { name: /Palabras difíciles/i }));

    await waitFor(() => {
      expect(screen.getByText('Get over')).toBeInTheDocument();
      expect(screen.getByText('Superar')).toBeInTheDocument();
      expect(screen.getByText(/Procedente de un texto eliminado/i)).toBeInTheDocument();
    });

    // Confirmar que YouGlish NUNCA se cargó sin clic del usuario
    expect(document.querySelectorAll(YOUGLISH_SCRIPT_SELECTOR)).toHaveLength(0);
  }, 15000);
});
