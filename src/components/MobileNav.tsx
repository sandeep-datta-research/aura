import React, { useState } from 'react';
import {
  Compass,
  Home,
  Library,
  Menu,
  Mic2,
  Search,
  X,
} from 'lucide-react';
import { useAura } from '../context/AuraContext';
import { NAV_ITEMS } from './Sidebar';

export function MobileTopBar() {
  const { activeNav, setActiveNav, user, signIn } = useAura();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const currentLabel = NAV_ITEMS.find((i) => i.id === activeNav)?.label ?? 'AURA';

  return (
    <>
      <header className="lg:hidden sticky top-0 z-30 h-12 px-4 bg-[#070709]/95 backdrop-blur-md border-b border-white/[0.07] flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setActiveNav('home')}
          className="font-display text-base font-bold tracking-[0.14em] text-[#F4F4F6] whitespace-nowrap shrink-0"
        >
          AURA
        </button>
        <span className="text-xs font-medium text-[#A1A1AA] truncate">
          {currentLabel}
        </span>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation menu"
          className="min-h-[44px] min-w-[44px] flex items-center justify-end text-[#F4F4F6]"
        >
          <Menu className="w-5 h-5" />
        </button>
      </header>

      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end">
          <div className="w-72 max-w-[85vw] bg-[#111114] h-full border-l border-white/[0.08] p-4 flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.07]">
              <span className="font-display text-base font-bold tracking-[0.14em]">
                AURA
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#A1A1AA] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="py-3 space-y-1 flex-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setDrawerOpen(false);
                    }}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3 rounded-lg text-sm font-medium ${
                      active
                        ? 'bg-white/[0.08] text-[#F4F4F6]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#38BDF8]' : ''}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            {!user && (
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  signIn();
                }}
                className="w-full min-h-[44px] rounded-lg bg-[#F4F4F6] text-[#070709] text-sm font-medium"
              >
                Sign in with Google
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export function MobileBottomNav() {
  const { activeNav, setActiveNav, setSelectedPlaylistId } = useAura();

  const tabs = [
    { id: 'home' as const, label: 'Home', icon: Home },
    { id: 'explore' as const, label: 'Explore', icon: Compass },
    { id: 'search' as const, label: 'Search', icon: Search },
    { id: 'library' as const, label: 'Library', icon: Library },
    { id: 'artists' as const, label: 'Artists', icon: Mic2 },
  ];

  return (
    <nav
      aria-label="Mobile"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0B0B0E]/95 backdrop-blur-md border-t border-white/[0.08] pb-safe"
    >
      <div className="grid grid-cols-5 h-14 items-center">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeNav === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveNav(tab.id);
                setSelectedPlaylistId(null);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-[#38BDF8]' : 'text-[#71717A]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
