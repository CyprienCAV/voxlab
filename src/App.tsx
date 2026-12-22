import { useEffect } from 'react';
import { AnimatedBackground } from './components/AnimatedBackground';
import { LiveHearBadge } from './components/LiveHearBadge';
import { Sidebar } from './components/Sidebar';
import { StatusBar } from './components/StatusBar';
import { VbCableOnboardingModal } from './components/VbCableOnboardingModal';
import { WebPreviewBanner } from './components/WebPreviewBanner';
import { CatalogPage } from './pages/CatalogPage';
import { CompactWindow } from './pages/CompactWindow';
import { FeedbackPage } from './pages/FeedbackPage';
import { SettingsPage } from './pages/SettingsPage';
import { SoundboardPage } from './pages/SoundboardPage';
import { StudioPage } from './pages/StudioPage';
import { VoicesPage } from './pages/VoicesPage';
import { useAppStore } from './stores/useAppStore';

export function App() {
  const activePage = useAppStore((s) => s.activePage);
  const initialize = useAppStore((s) => s.initialize);

  const isCompactMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('compact') === '1';

  useEffect(() => {
    void initialize();
  }, [initialize]);

  if (isCompactMode) {
    return <CompactWindow />;
  }

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      <AnimatedBackground />
      <WebPreviewBanner />

      <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <LiveHearBadge />

          <main className="flex-1 overflow-y-auto px-6 py-5 md:px-8">
            {activePage === 'voices' && <VoicesPage />}
            {activePage === 'studio' && <StudioPage />}
            {activePage === 'soundboard' && <SoundboardPage />}
            {activePage === 'catalog' && <CatalogPage />}
            {activePage === 'settings' && <SettingsPage />}
            {activePage === 'feedback' && <FeedbackPage />}
          </main>
        </div>
      </div>

      <StatusBar />
      <VbCableOnboardingModal />
    </div>
  );
}

export default App;
