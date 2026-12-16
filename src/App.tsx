import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SoundProvider } from './audio/SoundContext';
import { BackgroundOrbs } from './components/layout/BackgroundOrbs';
import { I18nProvider } from './i18n/I18nContext';
import type { Language } from './i18n/translations';
import { HomePage } from './pages/HomePage';
import { RoomPage } from './pages/RoomPage';
import { getRoomRepository } from './repositories';
import type { RoomRepository } from './repositories/RoomRepository';

export interface AppRoutesProps {
  repository: RoomRepository;
}

export function AppRoutes({ repository }: AppRoutesProps) {
  return (
    <>
      <BackgroundOrbs />
      <Routes>
        <Route path="/" element={<HomePage repository={repository} />} />
        <Route path="/room/:roomId" element={<RoomPage repository={repository} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}

export interface AppProps {
  repository?: RoomRepository;
  initialLang?: Language;
}

export function App({ repository, initialLang }: AppProps = {}) {
  const repo = repository ?? getRoomRepository();

  return (
    <I18nProvider initialLang={initialLang}>
      <SoundProvider>
        <HashRouter>
          <AppRoutes repository={repo} />
        </HashRouter>
      </SoundProvider>
    </I18nProvider>
  );
}

export default App;
