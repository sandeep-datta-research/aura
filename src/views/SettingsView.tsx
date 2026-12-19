import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  HardDrive,
  LogIn,
  LogOut,
  RotateCcw,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAura } from '../context/AuraContext';
import { EQ_FREQUENCIES, EQ_PRESETS } from '../lib/audioEngine';
import { formatBytes } from '../lib/format';
import { loadMusicKitScript } from '../providers/externalAdapters';
import { PROVIDER_CAPABILITIES } from '../providers/providerInterface';
import type { ProviderId, RepeatMode } from '../types/music';

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${hz} Hz`;
}

const CAPABILITY_ORDER: ProviderId[] = [
  'audius',
  'internet_archive',
  'jamendo',
  'local',
  'spotify',
  'soundcloud',
  'apple_music',
  'jiosaavn',
  'youtube_music',
];

export function SettingsView() {
  const {
    user,
    displayName,
    signIn,
    signOut,
    updateProfileName,
    preferences,
    updatePreferences,
    providers,
    redirectUri,
    refreshProviders,
    setAppleMusicConnected,
    localTracks,
    localStorageBytes,
    importLocalFiles,
    clearLocalLibrary,
    history,
    clearHistory,
    showToast,
  } = useAura();

  const [nameInput, setNameInput] = useState(displayName);
  const [copiedUri, setCopiedUri] = useState(false);
  const [connectingProvider, setConnectingProvider] = useState<string | null>(null);
  const [appleTokenInput, setAppleTokenInput] = useState('');
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [confirmClearLocal, setConfirmClearLocal] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setNameInput(displayName);
  }, [displayName]);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        refreshProviders();
        showToast('Provider connected');
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        showToast(event.data.error || 'Provider authorization failed');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [refreshProviders, showToast]);

  const startOAuthPopup = async (provider: 'spotify' | 'soundcloud') => {
    setConnectingProvider(provider);
    try {
      const resp = await fetch(`/api/auth/${provider}/url`, { credentials: 'include' });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        setConnectingProvider(null);
        showToast(data.error || `Configure ${provider} secrets first.`);
        return;
      }

      const popup = window.open(data.url, 'aura_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setConnectingProvider(null);
        showToast('Please allow popups for this site to authorize your account.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        await refreshProviders();
      }, 500);
    } catch {
      setConnectingProvider(null);
      showToast('Unable to initiate authorization');
    }
  };

  const disconnectOAuthProvider = async (provider: 'spotify' | 'soundcloud') => {
    const res = await fetch(`/api/providers/${provider}/disconnect`, {
      method: 'POST',
      credentials: 'include',
    });
    if (res.ok) {
      await refreshProviders();
      showToast(`${provider === 'spotify' ? 'Spotify' : 'SoundCloud'} disconnected`);
    }
  };

  const connectAppleMusic = async () => {
    setConnectingProvider('apple_music');
    try {
      let token = appleTokenInput.trim();
      if (!token) {
        const res = await fetch('/api/providers/apple-music/developer-token');
        if (res.ok) {
          const data = (await res.json()) as { developerToken?: string };
          token = data.developerToken || '';
        }
      }
      if (!token) {
        showToast('Provide an Apple MusicKit developer token or set APPLE_MUSIC_DEVELOPER_TOKEN.');
        setConnectingProvider(null);
        return;
      }
      const mkGlobal = await loadMusicKitScript();
      if (!mkGlobal) {
        showToast('Unable to load Apple MusicKit JS.');
        setConnectingProvider(null);
        return;
      }
      await mkGlobal.configure({
        developerToken: token,
        app: { name: 'AURA', build: '1.0.0' },
      });
      const instance = mkGlobal.getInstance();
      await instance.authorize();
      setAppleMusicConnected(instance.isAuthorized, 'Apple Music Member');
      showToast('Apple Music authorized');
    } catch {
      showToast('Apple Music authorization was cancelled or failed.');
    } finally {
      setConnectingProvider(null);
    }
  };

  const copyCallbackUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopiedUri(true);
      window.setTimeout(() => setCopiedUri(false), 2000);
    } catch {
      showToast('Copy failed');
    }
  };

  const updateBand = (index: number, value: number) => {
    const next = [...preferences.eqBands] as [number, number, number, number, number];
    next[index] = value;
    updatePreferences({ eqBands: next, eqPreset: 'Custom', eqEnabled: true });
  };

  return (
    <div className="max-w-4xl space-y-10 pb-8">
      <div className="pb-4 border-b border-white/[0.07]">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
          Settings
        </h1>
        <p className="text-sm text-[#A1A1AA] mt-1">
          Configure appearance, audio equalizer, streaming providers, capabilities, and local storage.
        </p>
      </div>

      {/* Account & Sync */}
      <section className="space-y-4">
        <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
          Account & Cloud Sync
        </h2>
        <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-5 space-y-4">
          {user ? (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#F4F4F6]">{user.email}</p>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    Library, favourites, followed artists, saved albums, playlists, and history sync to your account.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={signOut}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/[0.12] text-xs font-medium text-[#F4F4F6] hover:bg-white/[0.06] self-start sm:self-auto"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  updateProfileName(nameInput);
                }}
                className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-white/[0.07]"
              >
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  maxLength={120}
                  placeholder="Display name"
                  className="flex-1 bg-[#070709] border border-white/[0.1] rounded-lg px-3 py-2 text-sm text-[#F4F4F6]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white"
                >
                  Save Name
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#F4F4F6]">Sign in to sync your library</p>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Currently saving library and playlists in this browser. Sign in with Google to persist across devices.
                </p>
              </div>
              <button
                type="button"
                onClick={signIn}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium hover:bg-white self-start sm:self-auto whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Audio & 5-Band Equalizer */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
              Audio & Equalizer
            </h2>
            <p className="text-xs text-[#71717A] mt-0.5">
              5-band Web Audio API equalizer active on Local Music and CORS-permitted streams (Audius, Internet Archive, Jamendo).
            </p>
          </div>
          <button
            type="button"
            onClick={() => updatePreferences({ eqEnabled: !preferences.eqEnabled })}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              preferences.eqEnabled
                ? 'bg-[#38BDF8] text-[#070709]'
                : 'border border-white/[0.12] text-[#A1A1AA] hover:text-[#F4F4F6]'
            }`}
          >
            {preferences.eqEnabled ? 'EQ Active' : 'EQ Bypassed'}
          </button>
        </div>

        <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {Object.keys(EQ_PRESETS).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    updatePreferences({
                      eqEnabled: true,
                      eqPreset: preset,
                      eqBands: [...EQ_PRESETS[preset]] as [number, number, number, number, number],
                    })
                  }
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    preferences.eqPreset === preset && preferences.eqEnabled
                      ? 'bg-[#38BDF8]/15 text-[#38BDF8]'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F6] hover:bg-white/[0.04]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                updatePreferences({
                  eqPreset: 'Flat',
                  eqBands: [0, 0, 0, 0, 0],
                })
              }
              className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F4F6]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          <div className="grid grid-cols-5 gap-3 pt-2">
            {EQ_FREQUENCIES.map((freq, idx) => {
              const gain = preferences.eqBands[idx] ?? 0;
              return (
                <div
                  key={freq}
                  className="flex flex-col items-center gap-3 p-3 rounded-lg bg-[#070709] border border-white/[0.06]"
                >
                  <span className="text-xs font-mono-tabular text-[#F4F4F6]">
                    {gain > 0 ? `+${gain}` : gain} dB
                  </span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={1}
                    value={gain}
                    onChange={(e) => updateBand(idx, Number(e.target.value))}
                    aria-label={`${formatFreq(freq)} equalizer gain`}
                    className="w-full accent-[#38BDF8] cursor-pointer"
                  />
                  <span className="text-[11px] font-mono-tabular text-[#71717A] flex items-center gap-1">
                    <Sliders className="w-3 h-3 hidden sm:inline" />
                    {formatFreq(freq)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">Volume Normalization</p>
              <p className="text-xs text-[#71717A]">
                Smooths peak output headroom across mixed audio sources.
              </p>
            </div>
            <button
              type="button"
              onClick={() => updatePreferences({ normalizeVolume: !preferences.normalizeVolume })}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium ${
                preferences.normalizeVolume
                  ? 'bg-[#38BDF8] text-[#070709]'
                  : 'border border-white/[0.12] text-[#A1A1AA]'
              }`}
            >
              {preferences.normalizeVolume ? 'On' : 'Off'}
            </button>
          </div>
        </div>
      </section>

      {/* Connected Streaming Providers */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
            Connected Providers
          </h2>
          <p className="text-xs text-[#71717A] mt-0.5">
            Each provider runs through an isolated adapter and strictly respects official OAuth, MusicKit, and licensing policies.
          </p>
        </div>

        <div className="border border-white/[0.08] bg-[#111114] rounded-xl divide-y divide-white/[0.07]">
          {/* Audius */}
          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">Audius</p>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Active · Open independent discovery, search, and full-track streaming.
              </p>
            </div>
            <span className="text-xs font-medium text-[#38BDF8]">Active</span>
          </div>

          {/* Internet Archive */}
          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">Internet Archive</p>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Active · Public-domain and Creative Commons MP3/OGG recordings via verified server proxy.
              </p>
            </div>
            <span className="text-xs font-medium text-[#38BDF8]">Active</span>
          </div>

          {/* Jamendo */}
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">Jamendo</p>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                {providers.jamendo.configured
                  ? 'Active · Licensed independent music via official v3.0 API.'
                  : 'Add JAMENDO_CLIENT_ID in environment secrets to enable licensed Creative Commons streaming.'}
              </p>
            </div>
            <span
              className={`text-xs font-medium ${
                providers.jamendo.configured ? 'text-[#38BDF8]' : 'text-[#71717A]'
              }`}
            >
              {providers.jamendo.configured ? 'Configured' : 'Needs Client ID'}
            </span>
          </div>

          {/* Local Music */}
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">Local Music</p>
              <p className="text-xs text-[#A1A1AA] mt-0.5 font-mono-tabular">
                Active · {localTracks.length} track{localTracks.length === 1 ? '' : 's'} ({formatBytes(localStorageBytes)}) in IndexedDB
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] text-xs font-medium text-[#F4F4F6] hover:bg-white/[0.06] cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Import</span>
                <input
                  type="file"
                  multiple
                  accept="audio/*,.mp3,.wav,.flac,.m4a,.ogg"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      importLocalFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
              </label>
              {localTracks.length > 0 && (
                confirmClearLocal ? (
                  <button
                    type="button"
                    onClick={() => {
                      clearLocalLibrary();
                      setConfirmClearLocal(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 text-xs font-medium"
                  >
                    Confirm Clear
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearLocal(true)}
                    className="px-3 py-1.5 rounded-lg border border-white/[0.12] text-xs text-[#A1A1AA] hover:text-red-400"
                  >
                    Clear Local
                  </button>
                )
              )}
            </div>
          </div>

          {/* Spotify */}
          <div className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#F4F4F6]">Spotify</p>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  {providers.spotify.connected
                    ? `Connected as ${providers.spotify.displayHandle || 'Spotify User'} (${providers.spotify.product || 'free'})`
                    : providers.spotify.configured
                      ? 'Ready to authorize via OAuth 2.0 popup.'
                      : 'Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Settings > Secrets.'}
                </p>
              </div>
              {providers.spotify.connected ? (
                <button
                  type="button"
                  onClick={() => disconnectOAuthProvider('spotify')}
                  className="px-3.5 py-2 rounded-lg border border-white/[0.12] text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] self-start sm:self-auto"
                >
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startOAuthPopup('spotify')}
                  disabled={connectingProvider === 'spotify' || !providers.spotify.configured}
                  className="px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium disabled:opacity-40 self-start sm:self-auto"
                >
                  {connectingProvider === 'spotify' ? 'Connecting...' : 'Connect Spotify'}
                </button>
              )}
            </div>
          </div>

          {/* Apple Music */}
          <div className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#F4F4F6]">Apple Music (MusicKit)</p>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  {providers.apple_music.connected
                    ? 'Authorized with Apple MusicKit.'
                    : 'Requires an Apple MusicKit developer token (APPLE_MUSIC_DEVELOPER_TOKEN or paste below).'}
                </p>
              </div>
              <button
                type="button"
                onClick={connectAppleMusic}
                disabled={connectingProvider === 'apple_music'}
                className="px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium disabled:opacity-40 self-start sm:self-auto"
              >
                {connectingProvider === 'apple_music'
                  ? 'Authorizing...'
                  : providers.apple_music.connected
                    ? 'Re-authorize'
                    : 'Authorize MusicKit'}
              </button>
            </div>
            {!providers.apple_music.configured && (
              <input
                type="password"
                value={appleTokenInput}
                onChange={(e) => setAppleTokenInput(e.target.value)}
                placeholder="Optional: Paste MusicKit Developer JWT Token..."
                className="w-full bg-[#070709] border border-white/[0.1] rounded-lg px-3 py-2 text-xs text-[#F4F4F6] placeholder:text-[#52525B]"
              />
            )}
          </div>

          {/* SoundCloud */}
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">SoundCloud</p>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                {providers.soundcloud.connected
                  ? `Connected as ${providers.soundcloud.displayHandle || 'SoundCloud User'}`
                  : providers.soundcloud.configured
                    ? 'Ready to authorize via OAuth 2.0 popup.'
                    : 'Add SOUNDCLOUD_CLIENT_ID and SOUNDCLOUD_CLIENT_SECRET in Settings > Secrets.'}
              </p>
            </div>
            {providers.soundcloud.connected ? (
              <button
                type="button"
                onClick={() => disconnectOAuthProvider('soundcloud')}
                className="px-3.5 py-2 rounded-lg border border-white/[0.12] text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F6] self-start sm:self-auto"
              >
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => startOAuthPopup('soundcloud')}
                disabled={connectingProvider === 'soundcloud' || !providers.soundcloud.configured}
                className="px-4 py-2 rounded-lg bg-[#F4F4F6] text-[#070709] text-xs font-medium disabled:opacity-40 self-start sm:self-auto"
              >
                {connectingProvider === 'soundcloud' ? 'Connecting...' : 'Connect SoundCloud'}
              </button>
            )}
          </div>

          {/* JioSaavn */}
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">JioSaavn (Authorized Partner)</p>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                {providers.jiosaavn.configured
                  ? 'Active via authorized JIOSAAVN_API_URL endpoint.'
                  : 'Authorized integration only. Set JIOSAAVN_API_URL (HTTPS) and optional JIOSAAVN_API_KEY in secrets.'}
              </p>
            </div>
            <span
              className={`text-xs font-medium ${
                providers.jiosaavn.configured ? 'text-[#38BDF8]' : 'text-[#71717A]'
              }`}
            >
              {providers.jiosaavn.configured ? 'Configured' : 'Partner Auth Only'}
            </span>
          </div>

          {/* YouTube Music / InnerTubeX */}
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">YouTube Music (InnerTubeX)</p>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                {providers.youtube_music.connected
                  ? 'Connected through the private AURA InnerTubeX service.'
                  : 'Deploy innertubex-service and set INNERTUBEX_SERVICE_URL plus INNERTUBEX_SERVICE_TOKEN.'}
              </p>
            </div>
            <span className={`text-xs font-medium ${providers.youtube_music.connected ? 'text-[#38BDF8]' : 'text-[#71717A]'}`}>
              {providers.youtube_music.connected ? 'Configured' : 'Not configured'}
            </span>
          </div>

          {/* OAuth Redirect URI Helper */}
          <div className="p-5 bg-[#0B0B0E] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#A1A1AA]">OAuth Redirect URI</p>
              <p className="text-xs font-mono-tabular text-[#71717A] truncate mt-0.5">
                {redirectUri}
              </p>
            </div>
            <button
              type="button"
              onClick={copyCallbackUri}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] text-xs text-[#F4F4F6] hover:bg-white/[0.06] self-start sm:self-auto shrink-0"
            >
              {copiedUri ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedUri ? 'Copied' : 'Copy URI'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Provider Capabilities Matrix */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
            Provider Capabilities
          </h2>
          <p className="text-xs text-[#71717A] mt-0.5">
            Capability detection across all integrated providers. Lyrics are provided universally via LRCLIB.
          </p>
        </div>

        <div className="border border-white/[0.08] bg-[#111114] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.07] text-[#71717A]">
              <tr>
                <th className="py-3 px-4 font-medium">Provider</th>
                <th className="py-3 px-4 font-medium">Full Stream</th>
                <th className="py-3 px-4 font-medium">Previews</th>
                <th className="py-3 px-4 font-medium">Search</th>
                <th className="py-3 px-4 font-medium">Auth / License Model</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {CAPABILITY_ORDER.map((pid) => {
                const cap = PROVIDER_CAPABILITIES[pid];
                return (
                  <tr key={pid} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-medium text-[#F4F4F6] whitespace-nowrap">
                      {cap.label}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-[#A1A1AA]">
                      {cap.canStreamFullLength ? 'Yes' : 'No'}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-[#A1A1AA]">
                      {cap.canPreviewOnly ? '30s' : 'N/A'}
                    </td>
                    <td className="py-3 px-4 text-[#A1A1AA]">
                      {[
                        cap.canSearchTracks && 'Tracks',
                        cap.canSearchArtists && 'Artists',
                        cap.canSearchAlbums && 'Albums',
                        cap.canSearchPlaylists && 'Playlists',
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </td>
                    <td className="py-3 px-4 text-[#71717A]">{cap.licenseModel}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Appearance & Playback Preferences */}
      <section className="space-y-4">
        <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
          Appearance & Playback
        </h2>
        <div className="border border-white/[0.08] bg-[#111114] rounded-xl divide-y divide-white/[0.07]">
          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">List Density</p>
              <p className="text-xs text-[#71717A]">Adjust spacing across track tables.</p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#070709] border border-white/[0.08] rounded-lg">
              {(['comfortable', 'compact'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => updatePreferences({ density: d })}
                  className={`px-3 py-1 rounded text-xs font-medium capitalize ${
                    preferences.density === d
                      ? 'bg-[#38BDF8] text-[#070709]'
                      : 'text-[#A1A1AA]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">Autoplay Next Track</p>
              <p className="text-xs text-[#71717A]">Continue seamlessly through your queue.</p>
            </div>
            <button
              type="button"
              onClick={() => updatePreferences({ autoplay: !preferences.autoplay })}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium ${
                preferences.autoplay
                  ? 'bg-[#38BDF8] text-[#070709]'
                  : 'border border-white/[0.12] text-[#A1A1AA]'
              }`}
            >
              {preferences.autoplay ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">Default Repeat Mode</p>
              <p className="text-xs text-[#71717A]">Applied to new listening sessions.</p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#070709] border border-white/[0.08] rounded-lg">
              {(['off', 'all', 'one'] as RepeatMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updatePreferences({ defaultRepeat: mode })}
                  className={`px-3 py-1 rounded text-xs font-medium capitalize ${
                    preferences.defaultRepeat === mode
                      ? 'bg-[#38BDF8] text-[#070709]'
                      : 'text-[#A1A1AA]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#F4F4F6]">Listening History</p>
              <p className="text-xs text-[#71717A] font-mono-tabular">
                {history.length} recorded play{history.length === 1 ? '' : 's'}
              </p>
            </div>
            {confirmClearHistory ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    clearHistory();
                    setConfirmClearHistory(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 text-xs font-medium"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearHistory(false)}
                  className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-[#A1A1AA]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={history.length === 0}
                onClick={() => setConfirmClearHistory(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-white/[0.12] text-xs text-[#A1A1AA] hover:text-red-400 disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear History</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Application Information */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-semibold text-[#F4F4F6]">
          About AURA
        </h2>
        <div className="border border-white/[0.08] bg-[#111114] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#A1A1AA]">
          <div className="space-y-1">
            <p className="text-sm font-medium text-[#F4F4F6]">AURA — Your music. Your universe.</p>
            <p>
              Supported Local Formats: MP3 · WAV · FLAC · M4A · OGG · Web Audio API Equalizer · LRCLIB Synced Lyrics · Media Session Controls
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <HardDrive className="w-4 h-4 text-[#71717A]" />
            <a
              href="https://audius.org"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#F4F4F6] hover:underline"
            >
              <span>Audius Network</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
