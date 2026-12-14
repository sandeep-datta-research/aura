import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { sanitizeFirestoreId } from './format';
import type {
  FavouriteArtistEntry,
  LibraryEntry,
  ListeningHistoryEntry,
  PlayabilityStatus,
  ProviderId,
  SavedAlbumEntry,
  UnifiedAlbum,
  UnifiedArtist,
  UnifiedTrack,
  UserPlaylist,
  UserPlaylistItem,
  UserPreferences,
} from '../types/music';

export const DEFAULT_PREFERENCES: UserPreferences = {
  density: 'comfortable',
  reducedMotion: false,
  autoplay: true,
  defaultShuffle: false,
  defaultRepeat: 'off',
  normalizeVolume: false,
  eqEnabled: false,
  eqPreset: 'Flat',
  eqBands: [0, 0, 0, 0, 0],
};

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function buildTrackFields(track: UnifiedTrack) {
  const fields: Record<string, unknown> = {
    trackKey: track.internalId.slice(0, 180),
    provider: track.provider,
    providerTrackId: track.providerTrackId.slice(0, 140),
    title: (track.title || 'Untitled').slice(0, 240),
    artist: (track.artist || 'Unknown Artist').slice(0, 200),
    durationSeconds: Math.max(0, Math.min(86400, Number(track.durationSeconds) || 0)),
    playabilityStatus: track.playabilityStatus,
  };
  if (track.album) fields['album'] = track.album.slice(0, 200);
  if (track.artworkUrl && track.artworkUrl.startsWith('http')) {
    fields['artworkUrl'] = track.artworkUrl.slice(0, 1000);
  }
  if (track.externalUrl && track.externalUrl.startsWith('http')) {
    fields['externalUrl'] = track.externalUrl.slice(0, 1000);
  }
  return fields;
}

function reconstructStreamUrl(provider: ProviderId, providerTrackId: string, status: PlayabilityStatus): string | undefined {
  if (status !== 'playable') return undefined;
  if (provider === 'audius') {
    return `https://api.audius.co/v1/tracks/${encodeURIComponent(providerTrackId)}/stream?app_name=AURA`;
  }
  if (provider === 'internet_archive') {
    const slashIdx = providerTrackId.indexOf('/');
    if (slashIdx > 0) {
      const identifier = providerTrackId.slice(0, slashIdx);
      const filePath = providerTrackId.slice(slashIdx + 1);
      return `https://archive.org/download/${encodeURIComponent(identifier)}/${filePath
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/')}`;
    }
  }
  return undefined;
}

function hydrateTrack(data: Record<string, unknown>): UnifiedTrack {
  const provider = data['provider'] as ProviderId;
  const providerTrackId = String(data['providerTrackId'] ?? '');
  const status = (data['playabilityStatus'] as PlayabilityStatus) ?? 'unavailable';

  return {
    internalId: String(data['trackKey'] ?? `${provider}:${providerTrackId}`),
    provider,
    providerTrackId,
    title: String(data['title'] ?? 'Untitled'),
    artist: String(data['artist'] ?? 'Unknown Artist'),
    album: typeof data['album'] === 'string' ? data['album'] : undefined,
    artworkUrl: typeof data['artworkUrl'] === 'string' ? data['artworkUrl'] : undefined,
    durationSeconds: Number(data['durationSeconds'] ?? 0),
    playabilityStatus: status,
    externalUrl: typeof data['externalUrl'] === 'string' ? data['externalUrl'] : undefined,
    streamUrl: reconstructStreamUrl(provider, providerTrackId, status),
  };
}

export async function syncUserProfile(
  uid: string,
  displayName: string,
  photoURL?: string | null,
): Promise<{ displayName: string }> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    const cleanName = (displayName || 'AURA Listener').slice(0, 120);
    const cleanPhoto = photoURL && photoURL.length <= 512 ? photoURL : undefined;

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        displayName: cleanName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanPhoto) payload['photoURL'] = cleanPhoto;
      await setDoc(ref, payload);
      return { displayName: cleanName };
    }

    const existing = snap.data();
    return { displayName: String(existing['displayName'] || cleanName) };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserDisplayName(uid: string, displayName: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: displayName.trim().slice(0, 120) || 'AURA Listener',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadUserPreferences(uid: string): Promise<UserPreferences> {
  const path = `users/${uid}/preferences/settings`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'preferences', 'settings'));
    if (!snap.exists()) return DEFAULT_PREFERENCES;
    const d = snap.data();
    const bands = Array.isArray(d['eqBands']) && d['eqBands'].length === 5
      ? (d['eqBands'].map((n) => Math.max(-12, Math.min(12, Number(n) || 0))) as [
          number,
          number,
          number,
          number,
          number,
        ])
      : DEFAULT_PREFERENCES.eqBands;
    return {
      density: d['density'] === 'compact' ? 'compact' : 'comfortable',
      reducedMotion: Boolean(d['reducedMotion']),
      autoplay: d['autoplay'] !== false,
      defaultShuffle: Boolean(d['defaultShuffle']),
      defaultRepeat:
        d['defaultRepeat'] === 'all' || d['defaultRepeat'] === 'one'
          ? d['defaultRepeat']
          : 'off',
      normalizeVolume: Boolean(d['normalizeVolume']),
      eqEnabled: Boolean(d['eqEnabled']),
      eqPreset: typeof d['eqPreset'] === 'string' ? d['eqPreset'] : 'Flat',
      eqBands: bands,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferences(uid: string, prefs: UserPreferences): Promise<void> {
  const path = `users/${uid}/preferences/settings`;
  try {
    await setDoc(doc(db, 'users', uid, 'preferences', 'settings'), {
      userId: uid,
      density: prefs.density,
      reducedMotion: prefs.reducedMotion,
      autoplay: prefs.autoplay,
      defaultShuffle: prefs.defaultShuffle,
      defaultRepeat: prefs.defaultRepeat,
      normalizeVolume: prefs.normalizeVolume,
      eqEnabled: prefs.eqEnabled,
      eqPreset: prefs.eqPreset.slice(0, 40) || 'Flat',
      eqBands: prefs.eqBands.map((n) => Math.max(-12, Math.min(12, Number(n) || 0))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadLibraryItems(uid: string): Promise<LibraryEntry[]> {
  const path = `users/${uid}/library`;
  try {
    const q = query(
      collection(db, 'users', uid, 'library'),
      orderBy('savedAt', 'desc'),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        trackKey: String(data['trackKey'] ?? ''),
        track: hydrateTrack(data),
        isFavourite: Boolean(data['isFavourite']),
        isSaved: Boolean(data['isSaved']),
        savedAt: tsToIso(data['savedAt']),
        updatedAt: tsToIso(data['updatedAt']),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertLibraryTrack(
  uid: string,
  track: UnifiedTrack,
  flags: { isSaved: boolean; isFavourite: boolean },
): Promise<void> {
  const docId = sanitizeFirestoreId(track.internalId);
  const path = `users/${uid}/library/${docId}`;
  const ref = doc(db, 'users', uid, 'library', docId);
  try {
    if (!flags.isSaved && !flags.isFavourite) {
      await deleteDoc(ref);
      return;
    }
    const existing = await getDoc(ref);
    const trackFields = buildTrackFields(track);
    if (!existing.exists()) {
      await setDoc(ref, {
        userId: uid,
        ...trackFields,
        isSaved: flags.isSaved,
        isFavourite: flags.isFavourite,
        savedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...trackFields,
        isSaved: flags.isSaved,
        isFavourite: flags.isFavourite,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadFavouriteArtists(uid: string): Promise<FavouriteArtistEntry[]> {
  const path = `users/${uid}/artists`;
  try {
    const q = query(
      collection(db, 'users', uid, 'artists'),
      orderBy('followedAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const artist: UnifiedArtist = {
        internalId: String(data['artistKey'] ?? d.id),
        provider: data['provider'] as ProviderId,
        providerArtistId: String(data['providerArtistId'] ?? ''),
        name: String(data['name'] ?? 'Artist'),
        handle: typeof data['handle'] === 'string' ? data['handle'] : undefined,
        artworkUrl: typeof data['artworkUrl'] === 'string' ? data['artworkUrl'] : undefined,
        followerCount: typeof data['followerCount'] === 'number' ? data['followerCount'] : undefined,
        externalUrl: typeof data['externalUrl'] === 'string' ? data['externalUrl'] : undefined,
      };
      return {
        id: d.id,
        artistKey: artist.internalId,
        artist,
        followedAt: tsToIso(data['followedAt']),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleFavouriteArtistDoc(
  uid: string,
  artist: UnifiedArtist,
  shouldFollow: boolean,
): Promise<void> {
  const docId = sanitizeFirestoreId(artist.internalId);
  const path = `users/${uid}/artists/${docId}`;
  const ref = doc(db, 'users', uid, 'artists', docId);
  try {
    if (!shouldFollow) {
      await deleteDoc(ref);
      return;
    }
    const payload: Record<string, unknown> = {
      userId: uid,
      artistKey: artist.internalId.slice(0, 180),
      provider: artist.provider,
      providerArtistId: artist.providerArtistId.slice(0, 140),
      name: (artist.name || 'Artist').slice(0, 200),
      followedAt: serverTimestamp(),
    };
    if (artist.handle) payload['handle'] = artist.handle.slice(0, 120);
    if (artist.artworkUrl && artist.artworkUrl.startsWith('http')) {
      payload['artworkUrl'] = artist.artworkUrl.slice(0, 1000);
    }
    if (typeof artist.followerCount === 'number' && artist.followerCount >= 0) {
      payload['followerCount'] = artist.followerCount;
    }
    if (artist.externalUrl && artist.externalUrl.startsWith('http')) {
      payload['externalUrl'] = artist.externalUrl.slice(0, 1000);
    }
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadSavedAlbums(uid: string): Promise<SavedAlbumEntry[]> {
  const path = `users/${uid}/albums`;
  try {
    const q = query(
      collection(db, 'users', uid, 'albums'),
      orderBy('savedAt', 'desc'),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const album: UnifiedAlbum = {
        internalId: String(data['albumKey'] ?? d.id),
        provider: data['provider'] as ProviderId,
        providerAlbumId: String(data['providerAlbumId'] ?? ''),
        title: String(data['title'] ?? 'Album'),
        artist: String(data['artist'] ?? 'Artist'),
        artworkUrl: typeof data['artworkUrl'] === 'string' ? data['artworkUrl'] : undefined,
        trackCount: typeof data['trackCount'] === 'number' ? data['trackCount'] : undefined,
        releaseDate: typeof data['releaseDate'] === 'string' ? data['releaseDate'] : undefined,
        externalUrl: typeof data['externalUrl'] === 'string' ? data['externalUrl'] : undefined,
      };
      return {
        id: d.id,
        albumKey: album.internalId,
        album,
        savedAt: tsToIso(data['savedAt']),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleSavedAlbumDoc(
  uid: string,
  album: UnifiedAlbum,
  shouldSave: boolean,
): Promise<void> {
  const docId = sanitizeFirestoreId(album.internalId);
  const path = `users/${uid}/albums/${docId}`;
  const ref = doc(db, 'users', uid, 'albums', docId);
  try {
    if (!shouldSave) {
      await deleteDoc(ref);
      return;
    }
    const payload: Record<string, unknown> = {
      userId: uid,
      albumKey: album.internalId.slice(0, 180),
      provider: album.provider,
      providerAlbumId: album.providerAlbumId.slice(0, 140),
      title: (album.title || 'Album').slice(0, 240),
      artist: (album.artist || 'Artist').slice(0, 200),
      savedAt: serverTimestamp(),
    };
    if (album.artworkUrl && album.artworkUrl.startsWith('http')) {
      payload['artworkUrl'] = album.artworkUrl.slice(0, 1000);
    }
    if (typeof album.trackCount === 'number' && album.trackCount >= 0) {
      payload['trackCount'] = Math.min(5000, album.trackCount);
    }
    if (album.releaseDate) payload['releaseDate'] = album.releaseDate.slice(0, 64);
    if (album.externalUrl && album.externalUrl.startsWith('http')) {
      payload['externalUrl'] = album.externalUrl.slice(0, 1000);
    }
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserPlaylists(uid: string): Promise<UserPlaylist[]> {
  const path = `users/${uid}/playlists`;
  try {
    const q = query(
      collection(db, 'users', uid, 'playlists'),
      orderBy('updatedAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    const playlists: UserPlaylist[] = [];

    for (const pDoc of snap.docs) {
      const pData = pDoc.data();
      const itemsPath = `users/${uid}/playlists/${pDoc.id}/items`;
      let items: UserPlaylistItem[] = [];
      try {
        const itemsSnap = await getDocs(
          query(collection(db, 'users', uid, 'playlists', pDoc.id, 'items'), orderBy('position', 'asc'), limit(150)),
        );
        items = itemsSnap.docs.map((iDoc) => {
          const iData = iDoc.data();
          return {
            id: iDoc.id,
            playlistId: pDoc.id,
            position: Number(iData['position'] ?? 0),
            track: hydrateTrack(iData),
            addedAt: tsToIso(iData['addedAt']),
          };
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, itemsPath);
      }

      playlists.push({
        id: pDoc.id,
        title: String(pData['title'] ?? 'Untitled Playlist'),
        description: typeof pData['description'] === 'string' ? pData['description'] : '',
        artworkUrl: typeof pData['artworkUrl'] === 'string' ? pData['artworkUrl'] : undefined,
        trackCount: items.length,
        items,
        createdAt: tsToIso(pData['createdAt']),
        updatedAt: tsToIso(pData['updatedAt']),
      });
    }

    return playlists;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createUserPlaylist(
  uid: string,
  title: string,
  description: string,
): Promise<string> {
  const playlistId = `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/playlists/${playlistId}`;
  try {
    const payload: Record<string, unknown> = {
      userId: uid,
      title: title.trim().slice(0, 120) || 'Untitled Playlist',
      trackCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (description.trim()) {
      payload['description'] = description.trim().slice(0, 500);
    }
    await setDoc(doc(db, 'users', uid, 'playlists', playlistId), payload);
    return playlistId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserPlaylist(
  uid: string,
  playlistId: string,
  updates: { title: string; description: string; artworkUrl?: string; trackCount: number },
): Promise<void> {
  const path = `users/${uid}/playlists/${playlistId}`;
  try {
    const payload: Record<string, unknown> = {
      title: updates.title.trim().slice(0, 120) || 'Untitled Playlist',
      description: updates.description.trim().slice(0, 500),
      trackCount: updates.trackCount,
      updatedAt: serverTimestamp(),
    };
    if (updates.artworkUrl && updates.artworkUrl.startsWith('http')) {
      payload['artworkUrl'] = updates.artworkUrl.slice(0, 1000);
    }
    await updateDoc(doc(db, 'users', uid, 'playlists', playlistId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserPlaylist(uid: string, playlistId: string): Promise<void> {
  const path = `users/${uid}/playlists/${playlistId}`;
  try {
    const itemsSnap = await getDocs(collection(db, 'users', uid, 'playlists', playlistId, 'items'));
    const batch = writeBatch(db);
    itemsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'users', uid, 'playlists', playlistId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function addTrackToUserPlaylist(
  uid: string,
  playlistId: string,
  track: UnifiedTrack,
  position: number,
  currentTitle: string,
  currentDescription: string,
): Promise<string> {
  const itemId = `pli_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/playlists/${playlistId}/items/${itemId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'playlists', playlistId, 'items', itemId), {
      userId: uid,
      playlistId,
      position,
      ...buildTrackFields(track),
      addedAt: serverTimestamp(),
    });
    await updateUserPlaylist(uid, playlistId, {
      title: currentTitle,
      description: currentDescription,
      artworkUrl: track.artworkUrl,
      trackCount: position + 1,
    });
    return itemId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeTrackFromUserPlaylist(
  uid: string,
  playlistId: string,
  itemId: string,
  currentTitle: string,
  currentDescription: string,
  newTrackCount: number,
): Promise<void> {
  const path = `users/${uid}/playlists/${playlistId}/items/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'playlists', playlistId, 'items', itemId));
    await updateUserPlaylist(uid, playlistId, {
      title: currentTitle,
      description: currentDescription,
      trackCount: Math.max(0, newTrackCount),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadListeningHistory(uid: string): Promise<ListeningHistoryEntry[]> {
  const path = `users/${uid}/history`;
  try {
    const q = query(
      collection(db, 'users', uid, 'history'),
      orderBy('playedAt', 'desc'),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        track: hydrateTrack(data),
        playedAt: tsToIso(data['playedAt']),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function recordListeningHistoryItem(
  uid: string,
  track: UnifiedTrack,
): Promise<string> {
  const historyId = `hist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `users/${uid}/history/${historyId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'history', historyId), {
      userId: uid,
      ...buildTrackFields(track),
      playedAt: serverTimestamp(),
    });
    return historyId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearListeningHistoryDocs(uid: string): Promise<void> {
  const path = `users/${uid}/history`;
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'history'));
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncProviderConnectionMeta(
  uid: string,
  provider: ProviderId,
  connected: boolean,
  displayHandle?: string,
): Promise<void> {
  const path = `users/${uid}/providers/${provider}`;
  try {
    const payload: Record<string, unknown> = {
      userId: uid,
      provider,
      connected,
      updatedAt: serverTimestamp(),
    };
    if (displayHandle) payload['displayHandle'] = displayHandle.slice(0, 120);
    await setDoc(doc(db, 'users', uid, 'providers', provider), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
