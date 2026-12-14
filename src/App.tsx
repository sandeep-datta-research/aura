import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MobileBottomNav, MobileTopBar } from './components/MobileNav';
import { NowPlayingSheet } from './components/NowPlayingSheet';
import { PlayerBar } from './components/PlayerBar';
import { PlaylistModal } from './components/PlaylistModal';
import { QueueDrawer } from './components/QueueDrawer';
import { Sidebar } from './components/Sidebar';
import { AuraProvider, useAura } from './context/AuraContext';
import { PlayerProvider, usePlayer } from './context/PlayerContext';
import { ExploreView } from './views/ExploreView';
import { ArtistsView } from './views/ArtistsView';
import { FavouritesView } from './views/FavouritesView';
import { HomeView } from './views/HomeView';
import { LibraryView } from './views/LibraryView';
import { PlaylistsView } from './views/PlaylistsView';
import { RecentlyPlayedView } from './views/RecentlyPlayedView';
import { SearchView } from './views/SearchView';
import { SettingsView } from './views/SettingsView';

function AuraShell() {
  const { activeNav, toastMessage, preferences } = useAura();
  const { togglePlay, nextTrack, prevTrack, currentTrack } = usePlayer();

  // Global keyboard shortcuts (Space play/pause, Shift+Left/Right prev/next)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space' && currentTrack) {
        e.preventDefault();
        togglePlay();
      } else if (e.shiftKey && e.code === 'ArrowRight' && currentTrack) {
        e.preventDefault();
        nextTrack();
      } else if (e.shiftKey && e.code === 'ArrowLeft' && currentTrack) {
        e.preventDefault();
        prevTrack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTrack, togglePlay, nextTrack, prevTrack]);

  const renderView = () => {
    switch (activeNav) {
      case 'home':
        return <HomeView />;
      case 'explore':
        return <ExploreView />;
      case 'search':
        return <SearchView />;
      case 'library':
        return <LibraryView />;
      case 'playlists':
        return <PlaylistsView />;
      case 'artists':
        return <ArtistsView />;
      case 'favourites':
        return <FavouritesView />;
      case 'recent':
        return <RecentlyPlayedView />;
      case 'settings':
        return <SettingsView />;
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#070709] text-[#F4F4F6] flex flex-col">
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <Sidebar />

        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <MobileTopBar />

          <main className="flex-1 overflow-y-auto aura-scrollbar px-4 sm:px-8 py-6 pb-32 lg:pb-10">
            <div className="max-w-7xl mx-auto">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeNav}
                  initial={preferences.reducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={preferences.reducedMotion ? undefined : { opacity: 0 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  {renderView()}
                </motion.div>
              </AnimatePresence>
            </div>
          </main>
        </div>
      </div>

      <PlayerBar />
      <MobileBottomNav />
      <QueueDrawer />
      <NowPlayingSheet />
      <PlaylistModal />

      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.16 }}
            role="status"
            className="fixed bottom-28 lg:bottom-24 right-6 z-50 px-4 py-2.5 rounded-lg bg-[#18181D] border border-white/[0.12] text-xs font-medium text-[#F4F4F6] shadow-xl"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuraProvider>
        <PlayerProvider>
          <AuraShell />
        </PlayerProvider>
      </AuraProvider>
    </ErrorBoundary>
  );
}
