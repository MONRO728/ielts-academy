import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2, AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface StrictYoutubePlayerProps {
  videoId: string;
  title: string;
  isExempt: boolean;
  isAlreadyCompleted: boolean;
  onVideoCompleted: () => void;
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT && window.YT.Player) return Promise.resolve();

  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve) => {
      const existing = document.getElementById('yt-iframe-api');
      if (!existing) {
        const tag = document.createElement('script');
        tag.id = 'yt-iframe-api';
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
      }

      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (prev) prev();
        resolve();
      };

      const checkInterval = window.setInterval(() => {
        if (window.YT && window.YT.Player) {
          window.clearInterval(checkInterval);
          resolve();
        }
      }, 200);
    });
  }
  return ytApiPromise;
}

const formatTime = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem}`;
};

export const StrictYoutubePlayer: React.FC<StrictYoutubePlayerProps> = ({
  videoId,
  title,
  isExempt,
  isAlreadyCompleted,
  onVideoCompleted,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const maxWatchedRef = useRef<number>(0);
  const completedRef = useRef<boolean>(isAlreadyCompleted);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(80);
  const [warning, setWarning] = useState<string | null>(null);
  const [watchedDone, setWatchedDone] = useState(isAlreadyCompleted);

  useEffect(() => {
    completedRef.current = isAlreadyCompleted;
    setWatchedDone(isAlreadyCompleted);
  }, [isAlreadyCompleted, videoId]);

  // For exempt users (admin & Ma'rufjon), render normal YouTube iframe
  if (isExempt) {
    return (
      <div className="bg-black rounded-2xl overflow-hidden shadow-xl aspect-video relative">
        <iframe
          className="w-full h-full border-0"
          src={`https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }

  useEffect(() => {
    let mounted = true;
    let guardTimer: number | null = null;
    maxWatchedRef.current = 0;
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    setWarning(null);

    const showWarn = (msg: string) => {
      setWarning(msg);
      window.setTimeout(() => {
        if (mounted) setWarning((prev) => (prev === msg ? null : prev));
      }, 3500);
    };

    loadYouTubeApi().then(() => {
      if (!mounted || !containerRef.current) return;

      // Clear previous player
      if (playerRef.current && playerRef.current.destroy) {
        try {
          playerRef.current.destroy();
        } catch {}
      }

      const mountEl = document.createElement('div');
      containerRef.current.innerHTML = '';
      containerRef.current.appendChild(mountEl);

      playerRef.current = new window.YT.Player(mountEl, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          controls: 0,
          disablekb: 1,
          rel: 0,
          modestbranding: 1,
          fs: 0,
          iv_load_policy: 3,
        },
        events: {
          onReady: (e: any) => {
            if (!mounted) return;
            const p = e.target;
            p.unMute();
            p.setVolume(80);
            p.setPlaybackRate(1);
            const dur = p.getDuration?.() || 0;
            if (dur > 0) setDuration(dur);
          },
          onStateChange: (e: any) => {
            if (!mounted) return;
            const state = e.data;
            setIsPlaying(state === window.YT.PlayerState.PLAYING);

            if (state === window.YT.PlayerState.ENDED) {
              const dur = e.target.getDuration?.() || 0;
              if (dur > 0 && maxWatchedRef.current >= dur - 5) {
                if (!completedRef.current) {
                  completedRef.current = true;
                  setWatchedDone(true);
                  onVideoCompleted();
                }
              }
            }
          },
          onPlaybackRateChange: (e: any) => {
            if (!mounted) return;
            if (e.data !== 1) {
              e.target.setPlaybackRate(1);
              showWarn("Videoni tezlashtirib (2x) ko'rish taqiqlangan! Tezlik 1x da saqlanadi.");
            }
          },
        },
      });

      // Strict anti-skip, anti-mute, anti-speedup guard every 500ms
      guardTimer = window.setInterval(() => {
        const p = playerRef.current;
        if (!p || typeof p.getCurrentTime !== 'function') return;

        const dur = p.getDuration?.() || 0;
        if (dur > 0) setDuration(dur);

        const state = p.getPlayerState?.();
        if (state === window.YT.PlayerState.PLAYING) {
          // 1. Block 2x / non-1x speed
          if (typeof p.getPlaybackRate === 'function' && p.getPlaybackRate() !== 1) {
            p.setPlaybackRate(1);
            showWarn("Videoni tezlashtirib (2x) ko'rish taqiqlangan!");
          }

          // 2. Block mute / silent playback
          if (
            (typeof p.isMuted === 'function' && p.isMuted()) ||
            (typeof p.getVolume === 'function' && p.getVolume() < 15)
          ) {
            p.unMute();
            p.setVolume(50);
            setVolume(50);
            showWarn("Videoni ovozsiz (mute) qilib ko'rish taqiqlangan!");
          }

          // 3. Block seeking forward
          const cur = p.getCurrentTime();
          if (cur > maxWatchedRef.current + 2.5) {
            p.seekTo(maxWatchedRef.current, true);
            showWarn("Videoni oldinga o'tkazib ko'rish taqiqlangan!");
          } else {
            if (cur > maxWatchedRef.current) {
              maxWatchedRef.current = cur;
            }
            setCurrentTime(cur);
          }

          // 4. Mark complete once watched nearly to the very end
          if (dur > 10 && maxWatchedRef.current >= dur - 3 && !completedRef.current) {
            completedRef.current = true;
            setWatchedDone(true);
            onVideoCompleted();
          }
        }
      }, 500);
    });

    return () => {
      mounted = false;
      if (guardTimer) window.clearInterval(guardTimer);
      if (playerRef.current && playerRef.current.destroy) {
        try {
          playerRef.current.destroy();
        } catch {}
      }
    };
  }, [videoId]);

  const togglePlay = () => {
    const p = playerRef.current;
    if (!p) return;
    const state = p.getPlayerState?.();
    if (state === window.YT.PlayerState.PLAYING) {
      p.pauseVideo();
    } else {
      p.unMute();
      p.setVolume(Math.max(15, volume));
      p.setPlaybackRate(1);
      p.playVideo();
    }
  };

  const handleVolumeChange = (val: number) => {
    const safeVol = Math.max(15, Math.min(100, val));
    setVolume(safeVol);
    const p = playerRef.current;
    if (p && typeof p.setVolume === 'function') {
      p.unMute();
      p.setVolume(safeVol);
    }
  };

  const percent = duration > 0 ? Math.min(100, Math.round((currentTime / duration) * 100)) : 0;

  return (
    <div className="space-y-2.5">
      <div className="bg-black rounded-2xl overflow-hidden shadow-xl aspect-video relative select-none">
        <div ref={containerRef} className="w-full h-full" />
        {/* Transparent overlay to prevent clicking YouTube's internal UI or scrubbing */}
        <div
          onClick={togglePlay}
          className="absolute inset-0 z-10 cursor-pointer"
          title={isPlaying ? "To'xtatish" : "Ijro etish"}
        />
      </div>

      {/* Custom Fair-Watch Control Bar */}
      <div className="bg-slate-900 text-white rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-[200px]">
          <button
            onClick={togglePlay}
            className="w-9 h-9 rounded-lg bg-primary-600 hover:bg-primary-500 flex items-center justify-center shrink-0 transition-colors"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>

          <div className="flex-1 space-y-1">
            <div className="flex justify-between text-[11px] text-slate-300 font-mono">
              <span>{formatTime(currentTime)}</span>
              <span>{duration > 0 ? formatTime(duration) : '--:--'} ({percent}%)</span>
            </div>
            <div className="w-full h-2 bg-slate-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Volume (Min 15%, cannot mute) */}
        <div className="flex items-center gap-2 shrink-0">
          <Volume2 className="w-4 h-4 text-slate-300" />
          <input
            type="range"
            min={15}
            max={100}
            value={volume}
            onChange={(e) => handleVolumeChange(Number(e.target.value))}
            className="w-20 accent-primary-500 cursor-pointer"
          />
          <span className="text-[11px] font-bold text-slate-400 px-1.5 py-0.5 rounded bg-slate-800">
            1.0x
          </span>
        </div>
      </div>

      {/* Warning banner if user tries to skip, mute, or speed up */}
      {warning && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{warning}</span>
        </div>
      )}

      {/* Fair-watch status badge */}
      <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
        watchedDone
          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
          : 'bg-amber-50/80 border-amber-200 text-amber-900'
      }`}>
        {watchedDone ? (
          <>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Video to'liq ko'rib chiqildi — dars o'zlashtirildi!</span>
          </>
        ) : (
          <>
            <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Shaffof o'qish tartibi: videoni 1x tezlikda, ovozli holda va oldinga o'tkazmasdan oxirigacha ko'rish majburiy.
            </span>
          </>
        )}
      </div>
    </div>
  );
};
