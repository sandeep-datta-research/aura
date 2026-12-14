import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useAura } from '../context/AuraContext';
import { PROVIDER_LABELS } from '../types/music';
import { Artwork } from './Artwork';

export function PlaylistModal() {
  const {
    playlistModalTrack,
    setPlaylistModalTrack,
    playlists,
    createPlaylist,
    addTrackToPlaylist,
  } = useAura();

  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creating, setCreating] = useState(false);

  if (!playlistModalTrack) return null;

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || creating) return;
    setCreating(true);
    try {
      const id = await createPlaylist(newTitle, newDescription);
      await addTrackToPlaylist(id, playlistModalTrack);
      setNewTitle('');
      setNewDescription('');
      setPlaylistModalTrack(null);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#111114] border border-white/[0.1] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
            Add to Playlist
          </h2>
          <button
            type="button"
            onClick={() => setPlaylistModalTrack(null)}
            aria-label="Close modal"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-white/[0.07]">
            <Artwork
              src={playlistModalTrack.artworkUrl}
              alt={playlistModalTrack.title}
              sizeClass="w-11 h-11"
              isLocalFallback={playlistModalTrack.provider === 'local'}
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#F4F4F6] truncate">
                {playlistModalTrack.title}
              </p>
              <p className="text-xs text-[#A1A1AA] truncate">
                {playlistModalTrack.artist} · {PROVIDER_LABELS[playlistModalTrack.provider]}
              </p>
            </div>
          </div>

          <div className="space-y-1.5 max-h-48 overflow-y-auto aura-scrollbar">
            {playlists.length === 0 ? (
              <p className="text-xs text-[#71717A] py-2">
                No playlists yet. Create your first playlist below.
              </p>
            ) : (
              playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={async () => {
                    await addTrackToPlaylist(pl.id, playlistModalTrack);
                    setPlaylistModalTrack(null);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-white/[0.06] text-left transition-colors"
                >
                  <span className="text-sm font-medium text-[#F4F4F6] truncate">
                    {pl.title}
                  </span>
                  <span className="text-xs font-mono-tabular text-[#71717A] shrink-0">
                    {pl.items.length} tracks
                  </span>
                </button>
              ))
            )}
          </div>

          <form onSubmit={handleCreateAndAdd} className="space-y-3 pt-3 border-t border-white/[0.07]">
            <p className="text-xs font-medium text-[#A1A1AA]">Create new playlist</p>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Playlist name"
              maxLength={120}
              className="w-full bg-[#070709] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-[#F4F4F6] placeholder:text-[#52525B] focus:outline-none focus:border-white/30"
            />
            <input
              type="text"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Description (optional)"
              maxLength={500}
              className="w-full bg-[#070709] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-[#F4F4F6] placeholder:text-[#52525B] focus:outline-none focus:border-white/30"
            />
            <button
              type="submit"
              disabled={!newTitle.trim() || creating}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#F4F4F6] text-[#070709] text-sm font-medium hover:bg-white disabled:opacity-40 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{creating ? 'Creating...' : 'Create and Add Track'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
