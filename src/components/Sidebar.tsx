import React from 'react';
import {
  Clock,
  Compass,
  Heart,
  Home,
  Library,
  ListMusic,
  LogIn,
  LogOut,
  Mic2,
  Search,
  Settings,
  User as UserIcon,
} from 'lucide-react';
import { useAura } from '../context/AuraContext';
import type { NavSection } from '../types/music';

export const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'library', label: 'Your Library', icon: Library },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
  { id: 'artists', label: 'Artists', icon: Mic2 },
  { id: 'favourites', label: 'Favourites', icon: Heart },
  { id: 'recent', label: 'Recently Played', icon: Clock },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar() {
  const {
    activeNav,
    setActiveNav,
    playlists,
    selectedPlaylistId,
    setSelectedPlaylistId,
    user,
    displayName,
    signIn,
    signOut,
  } = useAura();

  return (
    <aside className="hidden lg:flex flex-col w-60 shrink-0 bg-[#0B0B0E] border-r border-white/[0.07] h-full select-none">
      <div className="px-6 pt-6 pb-5">
        <button
          type="button"
          onClick={() => {
            setActiveNav('home');
            setSelectedPlaylistId(null);
          }}
          className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/50 rounded flex items-baseline gap-2"
        >
          <span className="font-display text-xl font-bold tracking-[0.14em] text-[#F4F4F6] whitespace-nowrap">
            AURA
          </span>
          <span className="text-[10px] font-mono-tabular uppercase tracking-widest text-[#38BDF8]">
            OS
          </span>
        </button>
      </div>

      <nav aria-label="Primary" className="px-3 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeNav === item.id && (item.id !== 'playlists' || !selectedPlaylistId);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveNav(item.id);
                if (item.id !== 'playlists') setSelectedPlaylistId(null);
              }}
              className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                isActive
                  ? 'bg-white/[0.08] text-[#F4F4F6]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-white/[0.04]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-[#38BDF8]"
                />
              )}
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#38BDF8]' : ''}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="mt-6 px-6 pt-4 border-t border-white/[0.06] flex-1 min-h-0 flex flex-col">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-[#71717A] tracking-wide">
            Playlists
          </span>
          <button
            type="button"
            onClick={() => {
              setActiveNav('playlists');
              setSelectedPlaylistId(null);
            }}
            className="text-xs text-[#A1A1AA] hover:text-[#38BDF8] transition-colors"
          >
            All
          </button>
        </div>

        <div className="flex-1 overflow-y-auto aura-scrollbar space-y-0.5 -mx-3 px-3 pb-4">
          {playlists.length === 0 ? (
            <p className="text-xs text-[#52525B] py-2">No playlists yet</p>
          ) : (
            playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => {
                  setActiveNav('playlists');
                  setSelectedPlaylistId(pl.id);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs truncate transition-colors ${
                  activeNav === 'playlists' && selectedPlaylistId === pl.id
                    ? 'bg-white/[0.08] text-[#38BDF8] font-medium'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-white/[0.04]'
                }`}
              >
                {pl.title}
              </button>
            ))
          )}
        </div>
      </div>

      <div className="p-3 border-t border-white/[0.06]">
        {user ? (
          <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg">
            <div className="flex items-center gap-2.5 min-w-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover shrink-0 border border-white/10"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-[#18181D] flex items-center justify-center shrink-0">
                  <UserIcon className="w-3.5 h-3.5 text-[#A1A1AA]" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#F4F4F6] truncate">{displayName}</p>
                <p className="text-[11px] text-[#38BDF8]/80 truncate">Synced</p>
              </div>
            </div>
            <button
              type="button"
              onClick={signOut}
              aria-label="Sign out"
              title="Sign out"
              className="w-8 h-8 flex items-center justify-center rounded-md text-[#71717A] hover:text-[#F4F4F6] hover:bg-white/[0.06] transition-colors shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={signIn}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-[#F4F4F6] transition-colors whitespace-nowrap"
          >
            <LogIn className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Sign in with Google</span>
          </button>
        )}
      </div>
    </aside>
  );
}
