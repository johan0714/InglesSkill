import { useCallback, useState } from 'react';
import type { NavigationSection, TextRecord } from './types/domain';
import { AppLayout } from './shared/components/AppLayout';
import { YouGlishEmbed } from './shared/components/YouGlishEmbed';
import { useAppData } from './shared/context/AppDataContext';
import { useSpeech } from './shared/hooks/useSpeech';
import { DifficultView } from './modules/difficult/DifficultView';
import { ImportModal } from './modules/import/ImportModal';
import { ReadingView } from './modules/reading/ReadingView';
import { SettingsView } from './modules/settings/SettingsView';
import { VocabularyView } from './modules/vocabulary/VocabularyView';

interface AppProps {
  updateAvailable?: boolean;
  onApplyUpdate?: () => void;
}

export default function App({ updateAvailable = false, onApplyUpdate }: AppProps) {
  const { settings } = useAppData();
  const [activeSection, setActiveSection] = useState<NavigationSection>('lectura');
  const [importOpen, setImportOpen] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState<TextRecord | null>(null);

  const speech = useSpeech(settings.vozSeleccionada, settings.velocidadVoz);

  const handleOpenImport = useCallback((target: TextRecord | null = null) => {
    setReplaceTarget(target);
    setImportOpen(true);
  }, []);

  const renderYouGlish = useCallback(
    (query: string) => (
      <YouGlishEmbed initialQuery={query} defaultAccent={settings.acentoYouGlish} />
    ),
    [settings.acentoYouGlish]
  );

  return (
    <AppLayout
      activeSection={activeSection}
      onNavigate={(section) => {
        speech.stop();
        setActiveSection(section);
      }}
      updateAvailable={updateAvailable}
      onApplyUpdate={onApplyUpdate}
    >
      {activeSection === 'lectura' ? (
        <ReadingView
          onOpenImport={handleOpenImport}
          speech={speech}
          renderYouGlish={renderYouGlish}
        />
      ) : null}

      {activeSection === 'vocabulario' ? (
        <VocabularyView
          onOpenImport={() => handleOpenImport(null)}
          speech={speech}
          renderYouGlish={renderYouGlish}
        />
      ) : null}

      {activeSection === 'dificiles' ? (
        <DifficultView speech={speech} renderYouGlish={renderYouGlish} />
      ) : null}

      {activeSection === 'configuracion' ? <SettingsView speech={speech} /> : null}

      <ImportModal
        open={importOpen}
        replaceTarget={replaceTarget}
        onClose={() => {
          setImportOpen(false);
          setReplaceTarget(null);
        }}
        onImported={() => setActiveSection('lectura')}
      />
    </AppLayout>
  );
}
