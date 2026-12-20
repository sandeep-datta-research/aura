import { useEffect, useRef, useState } from 'react';

export interface YouTubeController {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  getCurrentTime(): number;
  getDuration(): number;
  destroy(): void;
}

interface YouTubeApi {
  Player: new (element: HTMLElement, options: {
    videoId: string;
    width: string;
    height: string;
    playerVars: Record<string, string | number>;
    events: {
      onReady: (event: { target: YouTubeController }) => void;
      onStateChange: (event: { data: number }) => void;
      onError: () => void;
      onAutoplayBlocked: () => void;
    };
  }) => YouTubeController;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YouTubeApi> | undefined;
function loadApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!apiPromise) {
    apiPromise = new Promise<YouTubeApi>((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      const timeout = window.setTimeout(() => reject(new Error('YouTube player timed out')), 15000);
      window.onYouTubeIframeAPIReady = () => {
        window.clearTimeout(timeout);
        previous?.();
        if (window.YT?.Player) resolve(window.YT);
        else reject(new Error('YouTube player unavailable'));
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = () => { window.clearTimeout(timeout); script.remove(); reject(new Error('YouTube player unavailable')); };
      document.head.appendChild(script);
    }).catch((error: unknown) => { apiPromise = undefined; throw error; });
  }
  return apiPromise;
}

interface Props {
  videoId: string;
  title: string;
  volume: number;
  muted: boolean;
  controller: React.MutableRefObject<YouTubeController | null>;
  onState: (state: number) => void;
  onTime: (time: number, duration: number) => void;
  onError: () => void;
  onBlocked: () => void;
  onClose: () => void;
}

export function YouTubePlayer(props: Props) {
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    let disposed = false;
    let player: YouTubeController | undefined;
    let timer: number | undefined;
    const container = host.current;
    if (!container) return;
    const target = document.createElement('div');
    container.replaceChildren(target);
    loadApi().then((api) => {
      if (disposed) return;
      player = new api.Player(target, {
        videoId: props.videoId,
        width: '100%', height: '240',
        playerVars: { origin: window.location.origin, playsinline: 1, controls: 1, autoplay: 1 },
        events: {
          onReady: ({ target: ready }) => {
            if (disposed) return;
            latest.current.controller.current = ready;
            ready.setVolume(Math.round(latest.current.volume * 100));
            if (latest.current.muted) ready.mute(); else ready.unMute();
            ready.playVideo();
            timer = window.setInterval(() => {
              if (!disposed) latest.current.onTime(ready.getCurrentTime(), ready.getDuration());
            }, 1000);
          },
          onStateChange: ({ data }) => { if (!disposed) { if (data === 1) setBlocked(false); latest.current.onState(data); } },
          onError: () => { if (!disposed) { setFailed(true); latest.current.onError(); } },
          onAutoplayBlocked: () => { if (!disposed) { setBlocked(true); latest.current.onBlocked(); } },
        },
      });
    }).catch(() => { if (!disposed) { setFailed(true); latest.current.onError(); } });
    return () => {
      disposed = true;
      if (timer !== undefined) window.clearInterval(timer);
      latest.current.controller.current = null;
      player?.destroy();
      container.replaceChildren();
    };
  }, [props.videoId]);
  return (
    <section aria-label="YouTube playback" className="fixed bottom-28 right-4 z-[60] max-h-[calc(100dvh-8rem)] overflow-y-auto w-[min(360px,calc(100vw-2rem))] rounded-xl border border-white/20 bg-[#18181D] p-3 shadow-xl">
      <div className="mb-2 flex items-center justify-between gap-3 text-xs text-white">
        <span className="truncate">YouTube · {props.title}</span>
        <button type="button" onClick={props.onClose} aria-label="Close YouTube player" className="px-2 py-1">Close</button>
      </div>
      <div ref={host} />
      {blocked && <p className="mt-2 text-sm text-white">Press play in the YouTube player to start.</p>}
      {failed && <p className="mt-2 text-sm text-white">This video cannot play here. <a className="underline" href={`https://www.youtube.com/watch?v=${props.videoId}`} target="_blank" rel="noreferrer">Open on YouTube</a></p>}
    </section>
  );
}
