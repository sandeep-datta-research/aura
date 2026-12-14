import type { UnifiedTrack } from '../types/music';
import { DEFAULT_LOCAL_ARTWORK } from './format';

const DB_NAME = 'aura_local_music';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

export interface StoredLocalTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSeconds: number;
  mimeType: string;
  fileName: string;
  fileSize: number;
  artworkDataUrl?: string;
  addedAt: string;
  blob: Blob;
}

const activeBlobUrls = new Map<string, string>();

function openLocalDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function parseFilenameMetadata(fileName: string): { title: string; artist: string } {
  const base = fileName.replace(/\.[^/.]+$/, '').trim();
  const dashIdx = base.indexOf(' - ');
  if (dashIdx > 0) {
    return {
      artist: base.slice(0, dashIdx).trim() || 'Unknown Artist',
      title: base.slice(dashIdx + 3).trim() || base,
    };
  }
  return {
    title: base || 'Untitled Track',
    artist: 'Local Library',
  };
}

function decodeSynchsafe(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function decodeTextFrame(frameData: Uint8Array): string {
  if (frameData.length < 2) return '';
  const encoding = frameData[0];
  const raw = frameData.subarray(1);
  try {
    if (encoding === 0) {
      return new TextDecoder('latin1').decode(raw).replace(/\0/g, '').trim();
    }
    if (encoding === 1 || encoding === 2) {
      return new TextDecoder('utf-16').decode(raw).replace(/\0/g, '').trim();
    }
    return new TextDecoder('utf-8').decode(raw).replace(/\0/g, '').trim();
  } catch {
    return '';
  }
}

async function extractBasicId3(file: File): Promise<{
  title?: string;
  artist?: string;
  album?: string;
}> {
  try {
    const headerSlice = await file.slice(0, 65536).arrayBuffer();
    const bytes = new Uint8Array(headerSlice);
    if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
      return {};
    }
    const version = bytes[3];
    const tagSize = Math.min(decodeSynchsafe(bytes, 6) + 10, bytes.length);
    let offset = 10;
    const out: { title?: string; artist?: string; album?: string } = {};

    while (offset + 10 < tagSize) {
      const frameId = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3],
      );
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

      const frameSize =
        version >= 4
          ? decodeSynchsafe(bytes, offset + 4)
          : (bytes[offset + 4] << 24) |
            (bytes[offset + 5] << 16) |
            (bytes[offset + 6] << 8) |
            bytes[offset + 7];

      if (frameSize <= 0 || offset + 10 + frameSize > bytes.length) break;
      const frameData = bytes.subarray(offset + 10, offset + 10 + frameSize);

      if (frameId === 'TIT2') out.title = decodeTextFrame(frameData);
      if (frameId === 'TPE1') out.artist = decodeTextFrame(frameData);
      if (frameId === 'TALB') out.album = decodeTextFrame(frameData);

      offset += 10 + frameSize;
    }
    return out;
  } catch {
    return {};
  }
}

function readAudioDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    const cleanup = (dur: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) ? dur : 0);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => cleanup(audio.duration);
    audio.onerror = () => cleanup(0);
    audio.src = url;
  });
}

export async function importLocalAudioFiles(
  files: FileList | File[],
): Promise<StoredLocalTrack[]> {
  const fileArray = Array.from(files).filter((file) => {
    const lower = file.name.toLowerCase();
    return (
      file.type.startsWith('audio/') ||
      /\.(mp3|wav|flac|m4a|ogg|aac|opus)$/i.test(lower)
    );
  });

  if (fileArray.length === 0) {
    throw new Error('No supported audio files selected (MP3, WAV, FLAC, M4A, OGG).');
  }

  const db = await openLocalDb();
  const imported: StoredLocalTrack[] = [];

  for (const file of fileArray) {
    const fallback = parseFilenameMetadata(file.name);
    const id3 = await extractBasicId3(file);
    const durationSeconds = await readAudioDuration(file);

    const record: StoredLocalTrack = {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      title: id3.title || fallback.title,
      artist: id3.artist || fallback.artist,
      album: id3.album || 'Local Files',
      durationSeconds,
      mimeType: file.type || 'audio/mpeg',
      fileName: file.name,
      fileSize: file.size,
      addedAt: new Date().toISOString(),
      blob: file,
    };

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    imported.push(record);
  }

  return imported;
}

export async function getAllLocalTracks(): Promise<StoredLocalTrack[]> {
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const rows = (req.result as StoredLocalTrack[]) || [];
      rows.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteLocalTrack(id: string): Promise<void> {
  const existingUrl = activeBlobUrls.get(id);
  if (existingUrl) {
    URL.revokeObjectURL(existingUrl);
    activeBlobUrls.delete(id);
  }
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllLocalTracks(): Promise<void> {
  for (const url of activeBlobUrls.values()) {
    URL.revokeObjectURL(url);
  }
  activeBlobUrls.clear();
  const db = await openLocalDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function getOrCreateLocalStreamUrl(record: StoredLocalTrack): string {
  const cached = activeBlobUrls.get(record.id);
  if (cached) return cached;
  const url = URL.createObjectURL(record.blob);
  activeBlobUrls.set(record.id, url);
  return url;
}

export async function resolveLocalTrackStreamUrl(providerTrackId: string): Promise<string | null> {
  const cached = activeBlobUrls.get(providerTrackId);
  if (cached) return cached;

  const db = await openLocalDb();
  const record = await new Promise<StoredLocalTrack | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(providerTrackId);
    req.onsuccess = () => resolve(req.result as StoredLocalTrack | undefined);
    req.onerror = () => reject(req.error);
  });

  if (!record) return null;
  return getOrCreateLocalStreamUrl(record);
}

export function toUnifiedLocalTrack(record: StoredLocalTrack): UnifiedTrack {
  return {
    internalId: `local:${record.id}`,
    provider: 'local',
    providerTrackId: record.id,
    title: record.title,
    artist: record.artist,
    album: record.album,
    artworkUrl: record.artworkDataUrl || DEFAULT_LOCAL_ARTWORK,
    durationSeconds: record.durationSeconds,
    playabilityStatus: 'playable',
    streamUrl: getOrCreateLocalStreamUrl(record),
    genre: 'Local Audio',
    releaseDate: record.addedAt,
  };
}
