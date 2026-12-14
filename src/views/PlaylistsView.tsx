import React, { useState } from 'react';
import { ArrowLeft, Edit2, ListMusic, Play, Plus, Trash2 } from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { TrackRow } from '../components/TrackRow';
import { useAura } from '../context/AuraContext';
import { usePlayer } from '../context/PlayerContext';

export function PlaylistsView() {
  const {
    playlists,
    selectedPlaylistId,
    setSelectedPlaylistId,
    createPlaylist,
    editPlaylist,
    removePlaylist,
    removeTrackFromPlaylist,
    setActiveNav,
  } = useAura();
  const { playTrack } = usePlayer();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');

  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const selected = playlists.find((p) => p.id === selectedPlaylistId) ?? null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const id = await createPlaylist(newTitle, newDescription);
    setNewTitle('');
    setNewDescription('');
    setShowCreateForm(false);
    setSelectedPlaylistId(id);
  };

  if (selected) {
    const tracks = selected.items.map((i) => i.track);
    const hasRestricted = tracks.some((t) => t.playabilityStatus !== 'playable');

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => {
            setSelectedPlaylistId(null);
            setEditing(false);
          }}
          className="inline-flex items-center gap-2 text-sm text-[#A1A1AA] hover:text-[#F4F4F6]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>All Playlists</span>
        </button>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-6 border-b border-white/[0.07]">
          <div className="flex flex-col sm:flex-row sm:items-end gap-5 min-w-0">
            <Artwork
              src={selected.artworkUrl || tracks[0]?.artworkUrl}
              alt={selected.title}
              sizeClass="w-36 h-36"
              roundedClass="rounded-xl"
            />
            <div className="space-y-2 min-w-0">
              <p className="text-xs text-[#A1A1AA]">Playlist</p>
              {editing ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    await editPlaylist(selected.id, editTitle, editDesc);
                    setEditing(false);
                  }}
                  className="space-y-2 max-w-md"
                >
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full bg-[#111114] border border-white/15 rounded-lg px-3 py-1.5 text-lg font-display font-semibold text-[#F4F4F6]"
                    maxLength={120}
                  />
                  <input
                    type="text"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    placeholder="Description"
                    className="w-full bg-[#111114] border border-white/15 rounded-lg px-3 py-1.5 text-sm text-[#A1A1AA]"
                    maxLength={500}
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-[#A1A1AA]"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
                    {selected.title}
                  </h1>
                  {selected.description && (
                    <p className="text-sm text-[#A1A1AA]">{selected.description}</p>
                  )}
                  <p className="text-xs font-mono-tabular text-[#71717A]">
                    {selected.items.length} track{selected.items.length === 1 ? '' : 's'}
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {tracks.length > 0 && (
              <button
                type="button"
                onClick={() => playTrack(tracks[0], tracks)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Play All</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditTitle(selected.title);
                setEditDesc(selected.description);
                setEditing(true);
              }}
              aria-label="Edit playlist"
              className="w-9 h-9 flex items-center justify-center rounded-lg border border-white/[0.12] text-[#A1A1AA] hover:text-[#F4F4F6]"
            >
              <Edit2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => removePlaylist(selected.id)}
              aria-label="Delete playlist"
              className="w-9 h-9 flex items-center justify-center rounded-lg border border-white/[0.12] text-[#A1A1AA] hover:text-red-400"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {hasRestricted && (
          <p className="text-xs text-[#A1A1AA] bg-[#111114] border border-white/[0.08] rounded-lg px-4 py-2.5">
            Some tracks in this cross-provider playlist require active provider authorization or play as 30-second previews according to provider policies.
          </p>
        )}

        {selected.items.length === 0 ? (
          <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-10 text-center space-y-3">
            <p className="text-sm font-medium text-[#F4F4F6]">This playlist has no tracks yet</p>
            <p className="text-xs text-[#71717A]">
              Add songs from Search, Explore, or Your Library using the + button on any track.
            </p>
            <button
              type="button"
              onClick={() => setActiveNav('search')}
              className="px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium"
            >
              Find Tracks
            </button>
          </div>
        ) : (
          <div className="space-y-0.5">
            {selected.items.map((item, idx) => (
              <TrackRow
                key={item.id}
                track={item.track}
                index={idx}
                queueContext={tracks}
                onRemove={() => removeTrackFromPlaylist(selected.id, item.id)}
                removeLabel="Remove from playlist"
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-white/[0.07]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
            Playlists
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1">
            Combine Audius streams, local audio files, and connected tracks into unified collections.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm(!showCreateForm)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>New Playlist</span>
        </button>
      </div>

      {showCreateForm && (
        <form
          onSubmit={handleCreate}
          className="border border-white/[0.1] bg-[#111114] rounded-xl p-5 space-y-4 max-w-lg"
        >
          <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
            Create Playlist
          </h2>
          <div className="space-y-3">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Playlist title"
              maxLength={120}
              required
              className="w-full bg-[#070709] border border-white/[0.1] rounded-lg px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder:text-[#52525B] focus:outline-none focus:border-white/30"
            />
            <input
              type="text"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Description (optional)"
              maxLength={500}
              className="w-full bg-[#070709] border border-white/[0.1] rounded-lg px-3.5 py-2.5 text-sm text-[#F4F4F6] placeholder:text-[#52525B] focus:outline-none focus:border-white/30"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white"
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 rounded-lg border border-white/[0.12] text-xs text-[#A1A1AA] hover:text-[#F4F4F6]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {playlists.length === 0 ? (
        <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-12 text-center space-y-3">
          <ListMusic className="w-8 h-8 text-[#52525B] mx-auto" strokeWidth={1.5} />
          <p className="text-base font-medium text-[#F4F4F6]">No playlists yet</p>
          <p className="text-xs text-[#71717A] max-w-sm mx-auto">
            Create your first cross-provider playlist to organize tracks from Audius, local files, and connected services.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {playlists.map((pl) => (
            <button
              key={pl.id}
              type="button"
              onClick={() => setSelectedPlaylistId(pl.id)}
              className="group text-left space-y-2.5 p-2.5 rounded-xl hover:bg-white/[0.04] transition-colors"
            >
              <Artwork
                src={pl.artworkUrl || pl.items[0]?.track.artworkUrl}
                alt={pl.title}
                sizeClass="w-full aspect-square"
                roundedClass="rounded-lg"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#F4F4F6] truncate">{pl.title}</p>
                <p className="text-xs font-mono-tabular text-[#71717A]">
                  {pl.items.length} track{pl.items.length === 1 ? '' : 's'}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
