import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, logOutFirebase, signInWithGoogle } from '../lib/firebase';
import {
  clearAllLocalTracks,
  deleteLocalTrack,
  getAllLocalTracks,
  importLocalAudioFiles,
  toUnifiedLocalTrack,
} from '../lib/localDb';
import {
  addTrackToUserPlaylist,
  clearListeningHistoryDocs,
  createUserPlaylist,
  DEFAULT_PREFERENCES,
  deleteUserPlaylist,
  loadFavouriteArtists,
  loadLibraryItems,
  loadListeningHistory,
  loadSavedAlbums,
  loadUserPlaylists,
  loadUserPreferences,
  recordListeningHistoryItem,
  removeTrackFromUserPlaylist,
  saveUserPreferences,
  syncUserProfile,
  toggleFavouriteArtistDoc,
  toggleSavedAlbumDoc,
  updateUserDisplayName,
  updateUserPlaylist,
  upsertLibraryTrack,
} from '../lib/firestoreService';
import type {
  FavouriteArtistEntry,
  LibraryEntry,
  ListeningHistoryEntry,
  NavSection,
  ProviderStatusMap,
  SavedAlbumEntry,
  UnifiedAlbum,
  UnifiedArtist,
  UnifiedTrack,
  UserPlaylist,
  UserPlaylistItem,
  UserPreferences,
} from '../types/music';

interface GuestState {
  library: LibraryEntry[];
  favouriteArtists: FavouriteArtistEntry[];
  savedAlbums: SavedAlbumEntry[];
  playlists: UserPlaylist[];
  history: ListeningHistoryEntry[];
  preferences: UserPreferences;
  searchHistory: string[];
}

const GUEST_STORAGE_KEY = 'aura_guest_state_v1';

function loadGuestState(): GuestState {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) {
      return {
        library: [],
        favouriteArtists: [],
        savedAlbums: [],
        playlists: [],
        history: [],
        preferences: DEFAULT_PREFERENCES,
        searchHistory: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<GuestState>;
    return {
      library: Array.isArray(parsed.library) ? parsed.library : [],
      favouriteArtists: Array.isArray(parsed.favouriteArtists) ? parsed.favouriteArtists : [],
      savedAlbums: Array.isArray(parsed.savedAlbums) ? parsed.savedAlbums : [],
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      preferences: parsed.preferences ? { ...DEFAULT_PREFERENCES, ...parsed.preferences } : DEFAULT_PREFERENCES,
      searchHistory: Array.isArray(parsed.searchHistory) ? parsed.searchHistory : [],
    };
  } catch {
    return {
      library: [],
      favouriteArtists: [],
      savedAlbums: [],
      playlists: [],
      history: [],
      preferences: DEFAULT_PREFERENCES,
      searchHistory: [],
    };
  }
}

const INITIAL_PROVIDERS: ProviderStatusMap = {
  audius: { connected: true, configured: true, displayHandle: 'Public Network' },
  internet_archive: { connected: true, configured: true, displayHandle: 'Public Domain Audio' },
  jamendo: { connected: false, configured: false },
  local: { connected: true, configured: true, displayHandle: 'Browser Storage' },
  spotify: { connected: false, configured: false },
  apple_music: { connected: false, configured: false },
  soundcloud: { connected: false, configured: false },
  jiosaavn: { connected: false, configured: false },
  youtube_music: { connected: false, configured: false },
};

interface AuraContextValue {
  authReady: boolean;
  user: User | null;
  displayName: string;
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  selectedPlaylistId: string | null;
  setSelectedPlaylistId: (id: string | null) => void;
  localTracks: UnifiedTrack[];
  localStorageBytes: number;
  library: LibraryEntry[];
  favouriteArtists: FavouriteArtistEntry[];
  savedAlbums: SavedAlbumEntry[];
  playlists: UserPlaylist[];
  history: ListeningHistoryEntry[];
  preferences: UserPreferences;
  providers: ProviderStatusMap;
  redirectUri: string;
  searchHistory: string[];
  toastMessage: string | null;
  showToast: (msg: string) => void;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  updateProfileName: (name: string) => Promise<void>;
  updatePreferences: (next: Partial<UserPreferences>) => Promise<void>;
  refreshProviders: () => Promise<void>;
  setAppleMusicConnected: (connected: boolean, handle?: string) => void;
  importLocalFiles: (files: FileList | File[]) => Promise<void>;
  removeLocalTrack: (providerTrackId: string) => Promise<void>;
  clearLocalLibrary: () => Promise<void>;
  isSaved: (trackId: string) => boolean;
  isFavourite: (trackId: string) => boolean;
  toggleSaveTrack: (track: UnifiedTrack) => Promise<void>;
  toggleFavouriteTrack: (track: UnifiedTrack) => Promise<void>;
  isArtistFavourited: (artistKey: string) => boolean;
  toggleFavouriteArtist: (artist: UnifiedArtist) => Promise<void>;
  isAlbumSaved: (albumKey: string) => boolean;
  toggleSaveAlbum: (album: UnifiedAlbum) => Promise<void>;
  createPlaylist: (title: string, description: string) => Promise<string>;
  editPlaylist: (id: string, title: string, description: string) => Promise<void>;
  removePlaylist: (id: string) => Promise<void>;
  addTrackToPlaylist: (playlistId: string, track: UnifiedTrack) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, itemId: string) => Promise<void>;
  recordPlay: (track: UnifiedTrack) => Promise<void>;
  clearHistory: () => Promise<void>;
  addSearchQueryToHistory: (q: string) => void;
  clearSearchHistory: () => void;
  playlistModalTrack: UnifiedTrack | null;
  setPlaylistModalTrack: (track: UnifiedTrack | null) => void;
}

export const AuraContext = createContext<AuraContextValue | null>(null);

export function AuraProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [displayName, setDisplayName] = useState('Listener');
  const [activeNav, setActiveNav] = useState<NavSection>('home');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [localTracks, setLocalTracks] = useState<UnifiedTrack[]>([]);
  const [localStorageBytes, setLocalStorageBytes] = useState(0);

  const initialGuest = useMemo(() => loadGuestState(), []);
  const [library, setLibrary] = useState<LibraryEntry[]>(initialGuest.library);
  const [favouriteArtists, setFavouriteArtists] = useState<FavouriteArtistEntry[]>(
    initialGuest.favouriteArtists,
  );
  const [savedAlbums, setSavedAlbums] = useState<SavedAlbumEntry[]>(initialGuest.savedAlbums);
  const [playlists, setPlaylists] = useState<UserPlaylist[]>(initialGuest.playlists);
  const [history, setHistory] = useState<ListeningHistoryEntry[]>(initialGuest.history);
  const [preferences, setPreferences] = useState<UserPreferences>(initialGuest.preferences);
  const [searchHistory, setSearchHistory] = useState<string[]>(initialGuest.searchHistory);

  const [providers, setProviders] = useState<ProviderStatusMap>(INITIAL_PROVIDERS);
  const [redirectUri, setRedirectUri] = useState(`${window.location.origin}/auth/callback`);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [playlistModalTrack, setPlaylistModalTrack] = useState<UnifiedTrack | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const reloadLocalMusic = useCallback(async () => {
    try {
      const rows = await getAllLocalTracks();
      setLocalTracks(rows.map(toUnifiedLocalTrack));
      setLocalStorageBytes(rows.reduce((sum, r) => sum + (r.fileSize || 0), 0));
    } catch {
      // Ignore IndexedDB error on unsupported environments
    }
  }, []);

  const refreshProviders = useCallback(async () => {
    try {
      const [statusRes, cfgRes] = await Promise.all([
        fetch('/api/providers/status', { credentials: 'include' }),
        fetch('/api/providers/config'),
      ]);
      if (cfgRes.ok) {
        const cfg = (await cfgRes.json()) as { redirectUri?: string };
        if (cfg.redirectUri) setRedirectUri(cfg.redirectUri);
      }
      if (statusRes.ok) {
        const data = (await statusRes.json()) as Partial<ProviderStatusMap>;
        setProviders((prev) => ({
          ...prev,
          ...data,
          apple_music: prev.apple_music.connected ? prev.apple_music : (data.apple_music ?? prev.apple_music),
        }));
      }
    } catch {
      // Keep defaults on transient network error
    }
  }, []);

  useEffect(() => {
    reloadLocalMusic();
    refreshProviders();
  }, [reloadLocalMusic, refreshProviders]);

  useEffect(() => {
    if (user) return;
    try {
      const payload: GuestState = {
        library,
        favouriteArtists,
        savedAlbums,
        playlists,
        history,
        preferences,
        searchHistory,
      };
      localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [user, library, favouriteArtists, savedAlbums, playlists, history, preferences, searchHistory]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        const g = loadGuestState();
        setLibrary(g.library);
        setFavouriteArtists(g.favouriteArtists);
        setSavedAlbums(g.savedAlbums);
        setPlaylists(g.playlists);
        setHistory(g.history);
        setPreferences(g.preferences);
        setDisplayName('Listener');
        return;
      }

      try {
        const profile = await syncUserProfile(
          nextUser.uid,
          nextUser.displayName || nextUser.email?.split('@')[0] || 'AURA Listener',
          nextUser.photoURL,
        );
        setDisplayName(profile.displayName);

        const [lib, favArt, albums, pls, hist, prefs] = await Promise.all([
          loadLibraryItems(nextUser.uid),
          loadFavouriteArtists(nextUser.uid),
          loadSavedAlbums(nextUser.uid),
          loadUserPlaylists(nextUser.uid),
          loadListeningHistory(nextUser.uid),
          loadUserPreferences(nextUser.uid),
        ]);
        setLibrary(lib);
        setFavouriteArtists(favArt);
        setSavedAlbums(albums);
        setPlaylists(pls);
        setHistory(hist);
        setPreferences(prefs);
      } catch (err) {
        console.error('Failed to sync user data:', err);
      }
    });
    return unsub;
  }, []);

  const signIn = useCallback(async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in to AURA');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in cancelled');
    }
  }, [showToast]);

  const signOut = useCallback(async () => {
    await logOutFirebase();
    showToast('Signed out');
  }, [showToast]);

  const updateProfileName = useCallback(
    async (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      setDisplayName(clean);
      if (user) {
        await updateUserDisplayName(user.uid, clean);
      }
      showToast('Profile updated');
    },
    [user, showToast],
  );

  const updatePreferences = useCallback(
    async (next: Partial<UserPreferences>) => {
      const merged = { ...preferences, ...next };
      setPreferences(merged);
      if (user) {
        await saveUserPreferences(user.uid, merged);
      }
    },
    [preferences, user],
  );

  const setAppleMusicConnected = useCallback((connected: boolean, handle?: string) => {
    setProviders((prev) => ({
      ...prev,
      apple_music: {
        ...prev.apple_music,
        configured: true,
        connected,
        displayHandle: handle,
      },
    }));
  }, []);

  const importLocalFiles = useCallback(
    async (files: FileList | File[]) => {
      const imported = await importLocalAudioFiles(files);
      await reloadLocalMusic();
      showToast(`Imported ${imported.length} local track${imported.length === 1 ? '' : 's'}`);
    },
    [reloadLocalMusic, showToast],
  );

  const removeLocalTrack = useCallback(
    async (providerTrackId: string) => {
      await deleteLocalTrack(providerTrackId);
      await reloadLocalMusic();
      showToast('Removed local track');
    },
    [reloadLocalMusic, showToast],
  );

  const clearLocalLibrary = useCallback(async () => {
    await clearAllLocalTracks();
    await reloadLocalMusic();
    showToast('Cleared local audio library');
  }, [reloadLocalMusic, showToast]);

  const isSaved = useCallback(
    (trackId: string) => library.some((item) => item.trackKey === trackId && item.isSaved),
    [library],
  );

  const isFavourite = useCallback(
    (trackId: string) => library.some((item) => item.trackKey === trackId && item.isFavourite),
    [library],
  );

  const toggleSaveTrack = useCallback(
    async (track: UnifiedTrack) => {
      const existing = library.find((i) => i.trackKey === track.internalId);
      const nextSaved = !(existing?.isSaved ?? false);
      const nextFav = existing?.isFavourite ?? false;
      const now = new Date().toISOString();

      setLibrary((prev) => {
        if (!nextSaved && !nextFav) {
          return prev.filter((i) => i.trackKey !== track.internalId);
        }
        if (existing) {
          return prev.map((i) =>
            i.trackKey === track.internalId
              ? { ...i, isSaved: nextSaved, updatedAt: now }
              : i,
          );
        }
        return [
          {
            id: track.internalId,
            trackKey: track.internalId,
            track,
            isSaved: nextSaved,
            isFavourite: nextFav,
            savedAt: now,
            updatedAt: now,
          },
          ...prev,
        ];
      });

      if (user) {
        await upsertLibraryTrack(user.uid, track, {
          isSaved: nextSaved,
          isFavourite: nextFav,
        });
      }
      showToast(nextSaved ? 'Saved to Your Library' : 'Removed from Your Library');
    },
    [library, user, showToast],
  );

  const toggleFavouriteTrack = useCallback(
    async (track: UnifiedTrack) => {
      const existing = library.find((i) => i.trackKey === track.internalId);
      const nextFav = !(existing?.isFavourite ?? false);
      const nextSaved = existing?.isSaved ?? nextFav;
      const now = new Date().toISOString();

      setLibrary((prev) => {
        if (!nextSaved && !nextFav) {
          return prev.filter((i) => i.trackKey !== track.internalId);
        }
        if (existing) {
          return prev.map((i) =>
            i.trackKey === track.internalId
              ? { ...i, isFavourite: nextFav, isSaved: nextSaved, updatedAt: now }
              : i,
          );
        }
        return [
          {
            id: track.internalId,
            trackKey: track.internalId,
            track,
            isSaved: nextSaved,
            isFavourite: nextFav,
            savedAt: now,
            updatedAt: now,
          },
          ...prev,
        ];
      });

      if (user) {
        await upsertLibraryTrack(user.uid, track, {
          isSaved: nextSaved,
          isFavourite: nextFav,
        });
      }
      showToast(nextFav ? 'Added to Favourites' : 'Removed from Favourites');
    },
    [library, user, showToast],
  );

  const isArtistFavourited = useCallback(
    (artistKey: string) => favouriteArtists.some((a) => a.artistKey === artistKey),
    [favouriteArtists],
  );

  const toggleFavouriteArtist = useCallback(
    async (artist: UnifiedArtist) => {
      const exists = favouriteArtists.some((a) => a.artistKey === artist.internalId);
      const nextFollow = !exists;
      const now = new Date().toISOString();

      setFavouriteArtists((prev) =>
        nextFollow
          ? [{ id: artist.internalId, artistKey: artist.internalId, artist, followedAt: now }, ...prev]
          : prev.filter((a) => a.artistKey !== artist.internalId),
      );

      if (user) {
        await toggleFavouriteArtistDoc(user.uid, artist, nextFollow);
      }
      showToast(nextFollow ? `Following ${artist.name}` : `Unfollowed ${artist.name}`);
    },
    [favouriteArtists, user, showToast],
  );

  const isAlbumSaved = useCallback(
    (albumKey: string) => savedAlbums.some((a) => a.albumKey === albumKey),
    [savedAlbums],
  );

  const toggleSaveAlbum = useCallback(
    async (album: UnifiedAlbum) => {
      const exists = savedAlbums.some((a) => a.albumKey === album.internalId);
      const nextSave = !exists;
      const now = new Date().toISOString();

      setSavedAlbums((prev) =>
        nextSave
          ? [{ id: album.internalId, albumKey: album.internalId, album, savedAt: now }, ...prev]
          : prev.filter((a) => a.albumKey !== album.internalId),
      );

      if (user) {
        await toggleSavedAlbumDoc(user.uid, album, nextSave);
      }
      showToast(nextSave ? `Saved "${album.title}"` : `Removed "${album.title}"`);
    },
    [savedAlbums, user, showToast],
  );

  const createPlaylist = useCallback(
    async (title: string, description: string): Promise<string> => {
      const cleanTitle = title.trim() || 'Untitled Playlist';
      const now = new Date().toISOString();
      const id = user
        ? await createUserPlaylist(user.uid, cleanTitle, description)
        : `pl_local_${Date.now()}`;

      setPlaylists((prev) => [
        {
          id,
          title: cleanTitle,
          description: description.trim(),
          trackCount: 0,
          items: [],
          createdAt: now,
          updatedAt: now,
        },
        ...prev,
      ]);
      showToast(`Created "${cleanTitle}"`);
      return id;
    },
    [user, showToast],
  );

  const editPlaylist = useCallback(
    async (id: string, title: string, description: string) => {
      const target = playlists.find((p) => p.id === id);
      if (!target) return;
      const cleanTitle = title.trim() || target.title;
      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === id
            ? { ...p, title: cleanTitle, description: description.trim(), updatedAt: new Date().toISOString() }
            : p,
        ),
      );
      if (user) {
        await updateUserPlaylist(user.uid, id, {
          title: cleanTitle,
          description: description.trim(),
          artworkUrl: target.artworkUrl,
          trackCount: target.items.length,
        });
      }
      showToast('Playlist updated');
    },
    [playlists, user, showToast],
  );

  const removePlaylist = useCallback(
    async (id: string) => {
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
      if (selectedPlaylistId === id) setSelectedPlaylistId(null);
      if (user) {
        await deleteUserPlaylist(user.uid, id);
      }
      showToast('Playlist deleted');
    },
    [selectedPlaylistId, user, showToast],
  );

  const addTrackToPlaylist = useCallback(
    async (playlistId: string, track: UnifiedTrack) => {
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;
      if (target.items.some((i) => i.track.internalId === track.internalId)) {
        showToast('Track is already in this playlist');
        return;
      }

      const pos = target.items.length;
      const itemId = user
        ? await addTrackToUserPlaylist(
            user.uid,
            playlistId,
            track,
            pos,
            target.title,
            target.description,
          )
        : `pli_${Date.now()}`;

      const newItem: UserPlaylistItem = {
        id: itemId,
        playlistId,
        position: pos,
        track,
        addedAt: new Date().toISOString(),
      };

      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId
            ? {
                ...p,
                items: [...p.items, newItem],
                trackCount: p.items.length + 1,
                artworkUrl: p.artworkUrl || track.artworkUrl,
                updatedAt: new Date().toISOString(),
              }
            : p,
        ),
      );
      showToast(`Added to "${target.title}"`);
    },
    [playlists, user, showToast],
  );

  const removeTrackFromPlaylist = useCallback(
    async (playlistId: string, itemId: string) => {
      const target = playlists.find((p) => p.id === playlistId);
      if (!target) return;
      const nextCount = Math.max(0, target.items.length - 1);

      setPlaylists((prev) =>
        prev.map((p) =>
          p.id === playlistId
            ? {
                ...p,
                items: p.items.filter((i) => i.id !== itemId),
                trackCount: nextCount,
                updatedAt: new Date().toISOString(),
              }
            : p,
        ),
      );
      if (user) {
        await removeTrackFromUserPlaylist(
          user.uid,
          playlistId,
          itemId,
          target.title,
          target.description,
          nextCount,
        );
      }
      showToast('Removed from playlist');
    },
    [playlists, user, showToast],
  );

  const recordPlay = useCallback(
    async (track: UnifiedTrack) => {
      const now = new Date().toISOString();
      const id = user
        ? await recordListeningHistoryItem(user.uid, track).catch(() => `hist_${Date.now()}`)
        : `hist_${Date.now()}`;

      setHistory((prev) => {
        const filtered = prev.filter((h) => h.track.internalId !== track.internalId);
        return [{ id, track, playedAt: now }, ...filtered].slice(0, 60);
      });
    },
    [user],
  );

  const clearHistory = useCallback(async () => {
    setHistory([]);
    if (user) {
      await clearListeningHistoryDocs(user.uid);
    }
    showToast('Listening history cleared');
  }, [user, showToast]);

  const addSearchQueryToHistory = useCallback((q: string) => {
    const clean = q.trim();
    if (!clean) return;
    setSearchHistory((prev) => [clean, ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 8));
  }, []);

  const clearSearchHistory = useCallback(() => {
    setSearchHistory([]);
  }, []);

  const value: AuraContextValue = {
    authReady,
    user,
    displayName,
    activeNav,
    setActiveNav,
    selectedPlaylistId,
    setSelectedPlaylistId,
    localTracks,
    localStorageBytes,
    library,
    favouriteArtists,
    savedAlbums,
    playlists,
    history,
    preferences,
    providers,
    redirectUri,
    searchHistory,
    toastMessage,
    showToast,
    signIn,
    signOut,
    updateProfileName,
    updatePreferences,
    refreshProviders,
    setAppleMusicConnected,
    importLocalFiles,
    removeLocalTrack,
    clearLocalLibrary,
    isSaved,
    isFavourite,
    toggleSaveTrack,
    toggleFavouriteTrack,
    isArtistFavourited,
    toggleFavouriteArtist,
    isAlbumSaved,
    toggleSaveAlbum,
    createPlaylist,
    editPlaylist,
    removePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    recordPlay,
    clearHistory,
    addSearchQueryToHistory,
    clearSearchHistory,
    playlistModalTrack,
    setPlaylistModalTrack,
  };

  return <AuraContext.Provider value={value}>{children}</AuraContext.Provider>;
}

export function useAura() {
  const ctx = useContext(AuraContext);
  if (!ctx) throw new Error('useAura must be used inside AuraProvider');
  return ctx;
}
