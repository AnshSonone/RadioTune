"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useSelector, useDispatch } from "react-redux";
import {
  setPlaying,
  setVolumeState,
  nextTrack,
  prevTrack,
  addManyToQueue,
} from "../lib/features/playerSlice";
import {
  Play,
  Pause,
  LoaderCircle,
  SkipForward,
  SkipBack,
  Volume2,
  VolumeX,
  Volume1,
  Heart,
  Share2,
  Check,
  ChevronDown,
  X,
  Shuffle,
  Repeat,
  Repeat1,
  ListMusic,
  Mic2,
  Music,
} from "lucide-react";
import Image from "next/image";
import YouTube from "react-youtube";
import { fetchNextSongs, fetchSongsData } from "@/utils/api";
import { fetchLrclib } from "@/utils/Lrclib";
import QueueList from "./QueueList";
import {
  startBackgroundAudio,
  stopBackgroundAudio,
} from "@/utils/backgroundAudio";

// Normalizes fetchNextSongs' response into the track shape the rest of
// the app expects. Adjust the field names here if your unofficial API's
// actual response uses different keys — this is the one place to change it.
function normalizeNextSong(t) {
  return {
    videoId: t.videoId,
    name: t.title ?? t.name,
    artist: { name: t.artists?.[0]?.name ?? t.artist?.name ?? "Unknown" },
    thumbnails: t.thumbnails ?? t.thumbnail,
  };
}

// Renders the YouTube iframe once and keeps its `videoId` prop frozen at the
// value it was mounted with. Track changes are applied imperatively via
// loadVideoById (see the effect in AudioPlayerBar) so react-youtube never
// destroys/recreates the iframe mid-session.
function PersistentYouTube({ videoId, onReady, ...props }) {
  const [initialVideoId] = useState(videoId);
  return (
    <YouTube
      videoId={initialVideoId}
      onReady={(event) => onReady?.(event, initialVideoId)}
      {...props}
    />
  );
}

export default function AudioPlayerBar() {
  const dispatch = useDispatch();
  const pathname = usePathname();

  // 1. YouTube API Configuration Options
  // The player is kept at a real, visible size (no 0x0 / hidden embed) so
  // the browser treats this tab as actively playing media and keeps audio
  // running when the tab is backgrounded or the screen is locked.
  const opts = {
    width: "100%",
    height: "100%",
    playerVars: {
      autoplay: 1,
      controls: 0,
      disablekb: 1,
      playsinline: 1,
      rel: 0,
      modestbranding: 1,
      iv_load_policy: 3,
      fs: 0,
    },
  };

  const { currentTrack, isPlaying, volume, queue } = useSelector(
    (state) => state.player,
  );

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [lyricsData, setLyricsData] = useState({ videoId: null, type: "none", lines: [] });
  const [lyricTime, setLyricTime] = useState(0);
  const [currentTrackData, setcurrentTrackData] = useState(null);

  // ---- local UI state ----
  const [expanded, setExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState("queue");
  const [liked, setLiked] = useState(() => new Set());
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false); // visual only — see note near handleNextClick
  const [repeatMode, setRepeatMode] = useState("off"); // "off" | "one" — implemented locally
  const [queueScrolled, setQueueScrolled] = useState(false);

  const ytPlayerRef = useRef(null);
  const lyricsBoxRef = useRef(null); // scroll container for the small in-place lyrics box
  const queueScrollRef = useRef(null);
  const lyricLineRefs = useRef([]); // DOM refs for each lyric line, so the active one can be scrolled into view
  const autoQueuedTrackRef = useRef(null); // last track we already fetched "next songs" for — avoids refetching on every render
  const hasMountedTrackRef = useRef(false); // lets us skip auto-expand for whatever track is already loaded on first mount
  const queueRef = useRef(queue); // always-current queue snapshot, read inside async callbacks instead of the closed-over `queue` variable
  const isPlayingRef = useRef(isPlaying); // latest play/pause intent, readable from visibility listeners without re-subscribing
  const loadedVideoIdRef = useRef(null); // videoId currently loaded in the persistent player

  // Derived value, safe to compute before currentTrack exists — must be
  // declared before the Media Session effect below, which depends on it.

  useEffect(() => {
    const fetchSong = async () => {
      const data = await fetchSongsData(currentTrack?.videoId);

      if (data) setcurrentTrackData(data);
      console.log(currentTrackData);
    };

    fetchSong();
  }, [currentTrack]);

  const thumbnailUrl =
    currentTrack?.thumbnails?.[1]?.url ||
    (typeof currentTrack?.thumbnails === "string"
      ? currentTrack.thumbnails
      : "");

  const artistName =
    currentTrackData?.artist?.name?.slice(0, 44) ||
    currentTrack?.artist?.name?.slice(0, 44);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // Keep the Android foreground service (and its wake lock) alive while a
  // track is playing so the OS does not freeze/suspend the WebView process
  // when the app is backgrounded or the screen is locked.
  useEffect(() => {
    if (isPlaying) {
      startBackgroundAudio({
        title: currentTrack?.name,
        artist:
          currentTrackData?.artist?.name || currentTrack?.artist?.name || "",
      });
    } else {
      stopBackgroundAudio();
    }
  }, [isPlaying, currentTrack, currentTrackData]);

  useEffect(() => {
    if (!currentTrack?.videoId) {
      ytPlayerRef.current = null;
      loadedVideoIdRef.current = null;
    }
  }, [currentTrack?.videoId]);

  useEffect(() => {
    let interval;

    if (isPlaying) {
      interval = setInterval(() => {
        if (
          ytPlayerRef.current &&
          typeof ytPlayerRef.current.getCurrentTime === "function"
        ) {
          setCurrentTime(ytPlayerRef.current.getCurrentTime());
        }
      }, 1000);
    }

    return () => clearInterval(interval);
  }, [isPlaying, currentTrack]);

  // Switch tracks on the SAME persistent player instead of changing the
  // videoId prop. react-youtube's shouldResetPlayer() destroys and recreates
  // the entire iframe whenever videoId changes, and a freshly created iframe
  // in a background tab often refuses to start unmuted playback until the
  // tab is focused again (which made auto-advance wait for a tab switch).
  // Calling loadVideoById on the existing player keeps its autoplay
  // permission and lets the queue advance while the tab is hidden.
  useEffect(() => {
    const videoId = currentTrack?.videoId;
    const player = ytPlayerRef.current;
    if (!videoId || !player || typeof player.loadVideoById !== "function")
      return;
    if (loadedVideoIdRef.current === videoId) return;

    loadedVideoIdRef.current = videoId;
    if (isPlayingRef.current) {
      player.loadVideoById(videoId);
    } else if (typeof player.cueVideoById === "function") {
      player.cueVideoById(videoId);
    }
  }, [currentTrack?.videoId]);

  useEffect(() => {
    const player = ytPlayerRef.current;

    if (!player || typeof player.playVideo !== "function") return;
    if (isPlaying) {
      player.playVideo();
    } else {
      player.pauseVideo();
    }
  }, [isPlaying, currentTrack]);

  useEffect(() => {
    const player = ytPlayerRef.current;
    if (!player || typeof player.setVolume !== "function") return;
    player.setVolume(Math.round(volume * 100));
  }, [volume]);

  useEffect(() => {
    const player = ytPlayerRef.current;
    if (!player || typeof player.setVolume !== "function") return;
    player.setVolume(muted ? 0 : Math.round(volume * 100));
  }, [muted]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-open the Now Playing panel whenever a *new* track starts — i.e.
  // whenever the user clicks a song somewhere and currentTrack changes.
  // Skips the very first mount so it doesn't force the panel open just
  // because a track was already loaded (e.g. from persisted state).
  useEffect(() => {
    if (!currentTrack?.videoId) return;
    if (!hasMountedTrackRef.current) {
      hasMountedTrackRef.current = true;
      return;
    }
    setExpanded(true);
  }, [currentTrack?.videoId]);

  // Fetch from LRCLIB when the lyrics tab is open. The YouTube duration is
  // needed to pick the record whose timestamps match this exact cut, so wait
  // (up to 8s) for the player to report it for the current video.
  useEffect(() => {
    const videoId = currentTrack?.videoId;
    if (activeTab !== "lyrics" || !videoId) return;
    if (lyricsData.videoId === videoId && lyricsData.type !== "error") return;

    const controller = new AbortController();
    let timer;
    let tries = 0;

    const load = () => {
      const player = ytPlayerRef.current;
      const ready = player?.getVideoData?.()?.video_id === videoId;
      const length = ready ? player.getDuration() : 0;
      if (!length && tries++ < 16) {
        timer = setTimeout(load, 500);
        return;
      }

      fetchLrclib(
        {
          title: currentTrack.name,
          artist: currentTrack.artist?.name,
          duration: length,
        },
        controller.signal,
      )
        .then((result) => setLyricsData({ videoId, ...result }))
        .catch((err) => {
          if (err.name === "AbortError") return;
          setLyricsData({ videoId, type: "error", lines: [] });
        });
    };

    load();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.videoId, activeTab]);

  // Auto-fill the queue with "up next" songs whenever the playing track
  // changes — keyed only on currentTrack.videoId, so switching tabs or
  // opening/closing the panel never re-triggers it. Runs once per track
  // (guarded by autoQueuedTrackRef) and appends via addManyToQueue instead
  // of replacing the queue, so it never disturbs anything the user already
  // queued or reordered.
  useEffect(() => {
    if (!currentTrack?.videoId) return;
    if (autoQueuedTrackRef.current === currentTrack.videoId) return;
    autoQueuedTrackRef.current = currentTrack.videoId;

    fetchNextSongs(currentTrack.videoId)
      .then((data) => {
        if (!data?.length) return;
        const existingIds = new Set(queueRef.current.map((t) => t.videoId));
        const fresh = data
          .map(normalizeNextSong)
          .filter(
            (t) =>
              t.videoId &&
              !existingIds.has(t.videoId) &&
              t.videoId !== currentTrack.videoId,
          );
        if (fresh.length) dispatch(addManyToQueue(fresh));
      })
      .catch((err) => console.error("Failed to fetch next songs", err));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack]);

  const lyricsReady = lyricsData.videoId === currentTrack?.videoId;
  const lyricLines = lyricsReady ? lyricsData.lines : [];
  const isSynced = lyricsReady && lyricsData.type === "synced";

  const LYRIC_LEAD = 1

  // The seek bar updates once a second, which is too coarse for lyrics.
  useEffect(() => {
    if (activeTab !== "lyrics" || !isSynced) return;
    const tick = () => {
      const time = ytPlayerRef.current?.getCurrentTime?.();
      if (typeof time === "number") setLyricTime(time + LYRIC_LEAD);
    };
    tick();
    const interval = setInterval(tick, 100);
    return () => clearInterval(interval);
  }, [activeTab, isSynced, currentTrack?.videoId]);

  // Which line is being sung right now (-1 during the intro).
  const activeLyricIndex = useMemo(() => {
    if (!isSynced) return -1;
    let idx = -1;
    for (let i = 0; i < lyricLines.length; i++) {
      if (lyricLines[i].time <= lyricTime) idx = i;
      else break;
    }
    return idx;
  }, [isSynced, lyricLines, lyricTime]);

  // Keep the active line centered in view as it advances, karaoke-style.
  useEffect(() => {
    if (activeTab !== "lyrics") return;
    const container = lyricsBoxRef.current;
    if (!container) return;
    const activeEl = lyricLineRefs.current[activeLyricIndex];
    if (!activeEl) {
      container.scrollTo({ top: 0 });
      return;
    }

    const targetTop =
      activeEl.offsetTop -
      container.clientHeight / 2 +
      activeEl.clientHeight / 2;
    container.scrollTo({ top: Math.max(targetTop, 0), behavior: "smooth" });
  }, [activeLyricIndex, activeTab, lyricsData.videoId]);

  // Safety net for the freeze/wake gap: when the tab becomes visible again,
  // check whether the YT player already finished the track while we were
  // frozen (and therefore missed the onStateChange ENDED event), and
  // manually advance if so. Also re-syncs currentTime immediately since the
  // polling interval may have been paused while backgrounded.
  // Additionally nudges playback back on if the browser / embedded player
  // auto-paused us on hide or screen lock (only while the user's intent is
  // still "playing" — never overrides an explicit pause).
  useEffect(() => {
    let resumeTimeoutIds = [];

    const tryResumePlayback = () => {
      const player = ytPlayerRef.current;
      if (!player || !isPlayingRef.current) return;
      if (typeof player.getPlayerState !== "function") return;
      if (typeof player.playVideo !== "function") return;

      const ENDED = 0;
      const PLAYING = 1;
      const BUFFERING = 3;
      const state = player.getPlayerState();

      // Anything that is not actively playing/buffering/finished but still
      // wanted by the user (PAUSED 2, CUED 5, UNSTARTED -1) gets resumed.
      if (state !== PLAYING && state !== BUFFERING && state !== ENDED) {
        player.playVideo();
      }
    };

    const handleVisibilityChange = () => {
      const player = ytPlayerRef.current;
      if (!player || typeof player.getPlayerState !== "function") return;

      if (document.visibilityState === "hidden") {
        // Desktop browsers throttle timers in background tabs, so the first
        // check usually runs; on mobile the visible branch below is the
        // reliable resume point once the screen is unlocked.
        resumeTimeoutIds = [500, 2000].map((delay) =>
          setTimeout(tryResumePlayback, delay),
        );
        return;
      }

      resumeTimeoutIds.forEach(clearTimeout);
      resumeTimeoutIds = [];

      if (typeof player.getCurrentTime === "function") {
        setCurrentTime(player.getCurrentTime());
      }

      const ENDED = 0;
      if (player.getPlayerState() === ENDED) {
        if (repeatMode === "one") {
          player.seekTo(0, true);
          player.playVideo();
        } else {
          dispatch(nextTrack());
        }
        return;
      }

      tryResumePlayback();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      resumeTimeoutIds.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [repeatMode, dispatch]);

  useEffect(() => {
    if (activeTab !== "queue" || !expanded) setQueueScrolled(false);
  }, [activeTab, expanded]);

  if (!currentTrack || pathname?.startsWith("/share")) return null;

  const onPlayerReady = (event, initialVideoId) => {
    ytPlayerRef.current = event.target;
    loadedVideoIdRef.current = initialVideoId;
    setDuration(event.target.getDuration());
    event.target.setVolume(muted ? 0 : Math.round(volume * 100));

    const targetVideoId = currentTrack?.videoId;
    if (targetVideoId && targetVideoId !== initialVideoId) {
      loadedVideoIdRef.current = targetVideoId;
      if (isPlaying) {
        event.target.loadVideoById(targetVideoId);
      } else if (typeof event.target.cueVideoById === "function") {
        event.target.cueVideoById(targetVideoId);
      }
      return;
    }

    if (isPlaying) {
      event.target.playVideo();
    } else {
      event.target.pauseVideo();
    }
  };

  const onPlayerStateChange = (event) => {
    if (event.data === 1) {
      setDuration(event.target.getDuration());
    }
    if (event.data === 0) {
      // ENDED
      if (repeatMode === "one") {
        event.target.seekTo(0, true);
        event.target.playVideo();
        return;
      }
      dispatch(nextTrack());
    }
  };

  const handleSeek = (e) => {
    const time = parseFloat(e.target.value);
    setCurrentTime(time);
    if (
      ytPlayerRef.current &&
      typeof ytPlayerRef.current.seekTo === "function"
    ) {
      ytPlayerRef.current.seekTo(time, true);
    }
  };

  const handleVolume = (e) => {
    const val = parseFloat(e.target.value);
    setMuted(false);
    dispatch(setVolumeState(val));
  };

  const handleQueueScroll = (e) => {
    const top = e.currentTarget.scrollTop;
    setQueueScrolled((prev) => {
      if (top > 12 && !prev) return true;
      if (top <= 12 && prev) return false;
      return prev;
    });
  };

  // NOTE: shuffle is a visual toggle for now. Once playerSlice has a
  // queue/order concept, wire this to actually randomize next-track order
  // (e.g. dispatch(setShuffle(!shuffle)) and branch inside nextTrack's reducer).
  const handleNextClick = () => dispatch(nextTrack());

  const cycleRepeat = () => setRepeatMode((m) => (m === "off" ? "one" : "off"));

  const toggleLike = (id) => {
    setLiked((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleShare = async () => {
    if (!currentTrack?.videoId) return;
    const shareUrl = `${window.location.origin}/share/${encodeURIComponent(
      currentTrack.videoId,
    )}`;
    const shareTitle = currentTrack?.name || "RadioTune";
    const shareText = `This song is for you: ${shareTitle}${
      artistName ? ` by ${artistName}` : ""
    } on RadioTune`;

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err?.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = shareUrl;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }

    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const formatTime = (time) => {
    if (isNaN(time)) return "0:00";
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  const getTrackBackground = (value, max) => {
    const percent = max > 0 ? (value / max) * 100 : 0;
    return `linear-gradient(to right, #001c53 ${percent}%, #27272a ${percent}%)`;
  };

  const getVoluneBackground = (value, max) => {
    const percent = max > 0 ? (value / max) * 100 : 0;
    return `linear-gradient(to right, #001c53 ${percent}%, #27272a ${percent}%)`;
  };

  const VolIcon =
    muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  const now = new Date();

  return (
    <>
      <style>{`
        @keyframes eqBar { 0%, 100% { height: 30%; } 50% { height: 100%; } }
        .eq-bar { animation: eqBar 0.9s ease-in-out infinite; }
      `}</style>

      {/* ===== MINI BAR =====
          Fully hidden (not just visually collapsed) whenever the Now
          Playing panel is open — the panel now has its own volume slider,
          so there's no longer a reason to keep this mounted underneath it. */}
      {!expanded && (
        <div className="fixed bottom-0 inset-x-0 z-70 h-16 sm:h-20 bg-zinc-950 border-t border-zinc-900 text-white">
          {/* thin progress line, mobile only */}
          <div className="sm:hidden absolute top-0 left-0 right-0 h-0.75 bg-zinc-800">
            <div
              className="h-full bg-white"
              style={{
                width: `${duration > 0 ? Math.min((currentTime / duration) * 100, 100) : 0}%`,
              }}
            />
          </div>

          <div className="flex items-center h-full px-3 sm:px-6 gap-3 sm:gap-4">
            {/* Track info — tap to expand on mobile, static on desktop */}
            <button
              onClick={() => setExpanded(true)}
              className="flex items-center gap-3 min-w-0 flex-1 sm:w-1/4 sm:flex-none text-left"
            >
              {thumbnailUrl ? (
                <div className="relative w-11 h-11 sm:w-15 sm:h-15 rounded overflow-hidden shrink-0 bg-zinc-800">
                  <Image
                    src={thumbnailUrl}
                    fill
                    sizes="60px"
                    className="object-cover"
                    alt="SongTrackImage"
                  />
                </div>
              ) : (
                <Music
                  size={50}
                  className="text-zinc-500 bg-zinc-800 p-3 rounded-md"
                />
              )}
              <div className="truncate">
                <p className="text-sm font-medium truncate">
                  {currentTrack?.name.slice(0, 38)}...
                </p>
                <p className="text-xs text-zinc-400 truncate">
                  {artistName}...
                </p>
              </div>
            </button>

            {/* Desktop transport + seek */}
            <div className="hidden sm:flex flex-col items-center gap-1.5 flex-1 max-w-xl">
              <div className="flex items-center gap-4">
                <button
                  onClick={() => setShuffle((s) => !s)}
                  className={
                    shuffle ? "text-white" : "text-zinc-500 hover:text-zinc-300"
                  }
                >
                  <Shuffle size={16} />
                </button>
                <button
                  onClick={() => dispatch(prevTrack())}
                  className="text-zinc-400 hover:text-white"
                >
                  <SkipBack size={18} />
                </button>
                <button
                  onClick={() => dispatch(setPlaying(!isPlaying))}
                  className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition"
                >
                  {!duration ? (
                    <LoaderCircle size={14} className="animate-spin" />
                  ) : isPlaying ? (
                    <Pause size={16} fill="black" />
                  ) : (
                    <Play size={16} fill="black" className="ml-0.5" />
                  )}
                </button>
                <button
                  onClick={handleNextClick}
                  className="text-zinc-400 hover:text-white"
                >
                  <SkipForward size={18} />
                </button>
                <button
                  onClick={cycleRepeat}
                  className={
                    repeatMode !== "off"
                      ? "text-white"
                      : "text-zinc-500 hover:text-zinc-300"
                  }
                >
                  {repeatMode === "one" ? (
                    <Repeat1 size={16} />
                  ) : (
                    <Repeat size={16} />
                  )}
                </button>
              </div>

              <div className="w-full flex items-center gap-2 text-xs text-zinc-400">
                <span>{formatTime(currentTime)}</span>
                <input
                  type="range"
                  min={0}
                  max={duration || 0}
                  value={currentTime ?? 0}
                  onChange={handleSeek}
                  style={{
                    background: getTrackBackground(currentTime, duration),
                  }}
                  className="w-full h-1 bg-zinc-800 rounded appearance-none cursor-pointer accent-white"
                />
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            {/* Mobile play button */}
            <button
              onClick={() => dispatch(setPlaying(!isPlaying))}
              className="sm:hidden w-9 h-9 rounded-full bg-white text-black flex items-center justify-center shrink-0"
            >
              {!duration ? (
                <LoaderCircle size={30} className="animate-spin" />
              ) : isPlaying ? (
                <Pause size={16} fill="black" />
              ) : (
                <Play size={16} fill="black" className="ml-0.5" />
              )}
            </button>

            {/* Desktop right controls */}
            <div className="hidden sm:flex items-center justify-end gap-3 w-1/4">
              <button onClick={() => toggleLike(currentTrack?.videoId)}>
                <Heart
                  size={18}
                  className={
                    liked.has(currentTrack?.videoId)
                      ? "text-red-500"
                      : "text-zinc-400 hover:text-white"
                  }
                  fill={
                    liked.has(currentTrack?.videoId) ? "currentColor" : "none"
                  }
                />
              </button>
              <button
                onClick={handleShare}
                aria-label="Share this song"
                title={copied ? "Link copied!" : "Share this song"}
                className="text-zinc-400 hover:text-white transition"
              >
                {copied ? (
                  <Check size={18} className="text-emerald-400" />
                ) : (
                  <Share2 size={17} />
                )}
              </button>
              <button
                onClick={() => setMuted((m) => !m)}
                className="text-zinc-400 hover:text-white"
              >
                <VolIcon size={16} />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={handleVolume}
                style={{
                  background: getVoluneBackground(muted ? 0 : volume, 1),
                }}
                className="w-20 h-1 bg-zinc-800 rounded appearance-none cursor-pointer accent-white"
              />
              <button
                onClick={() => setExpanded((e) => !e)}
                className="text-zinc-400 hover:text-white"
              >
                {expanded ? <ChevronDown size={18} /> : <ListMusic size={18} />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== EXPANDED NOW PLAYING ===== */}
      <div
        className={`fixed z-60 inset-0 sm:inset-auto sm:right-4 sm:top-3 sm:bottom-24 sm:w-100 sm:rounded-2xl overflow-hidden transition-transform duration-300 ease-out md:h-[90%]  ${
          expanded ? "translate-y-0" : "translate-y-full sm:translate-y-[110%]"
        }`}
      >
        <div className="relative w-full h-full bg-zinc-950 sm:shadow-2xl sm:border sm:border-zinc-800/60 overflow-hidden sm:rounded-2xl transition-all duration-300">
          {/* Ambient Dynamic Background Layer */}
          {thumbnailUrl && (
            <div className="absolute inset-0 transition-all duration-1000 ease-in-out scale-105 pointer-events-none select-none">
              <Image
                src={thumbnailUrl}
                alt="Ambient Track artwork"
                fill
                sizes="(max-width: 640px) 100vw, 450px"
                priority
                unoptimized
                className="object-cover blur-2xl saturate-150 brightness-[0.55]"
              />
            </div>
          )}

          {/* Fluid Mesh Blobs (Optimized with responsive scaling & smooth GPU transforms) */}
          <div className="absolute inset-0 pointer-events-none opacity-20 mix-blend-screen overflow-hidden">
            <div className="absolute top-[-10%] left-[-10%] w-[120%] h-[70%] sm:w-full rounded-full bg-linear-to-br from-pink-500 to-purple-600 filter blur-[60px] animate-resso-blob-1 transform-gpu" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[110%] h-[60%] sm:w-[90%] rounded-full bg-linear-to-tl from-cyan-500 to-blue-600 filter blur-[70px] animate-resso-blob-2 transform-gpu" />
          </div>

          {/* Multi-layered Vignette Overlay (Guarantees perfect readability) */}
          <div className="absolute inset-0 bg-linear-to-b from-zinc-950/40 via-transparent to-zinc-950/90 pointer-events-none" />
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[1px] pointer-events-none" />

          {/* Foreground Interface */}
          <div className="relative h-full flex flex-col text-white select-none">
            {/* Glassmorphic Header */}
            <div className="flex items-center justify-between px-5 pt-5 sm:pt-4 pb-3 shrink-0 bg-linear-to-b from-black/20 to-transparent">
              <button
                onClick={() => setExpanded(false)}
                className="w-9 h-9 flex items-center justify-center rounded-full bg-white/0 hover:bg-white/10 active:scale-90 transition-all duration-200 cursor-pointer"
                aria-label="Minimize player"
              >
                <ChevronDown
                  size={20}
                  className="sm:hidden text-zinc-300 hover:text-white transition-colors"
                />
                <X
                  size={18}
                  className="hidden sm:block text-zinc-300 hover:text-white transition-colors"
                />
              </button>

              <p className="text-xs font-bold uppercase tracking-[0.15em] text-zinc-400">
                Now Playing
              </p>

              {/* Visual balance spacer matching the button sizing */}
              <div className="w-9 h-9" />
            </div>

            {/* Header: compact row OR full artwork/controls block. This
                whole wrapper is shrink-0 — its height just animates
                between the two internal states via max-h. */}
            <div className="flex flex-col items-center px-6 pt-6 sm:pt-4 shrink-0">
              {/* 1. Compact header — only visible while scrolling the queue */}
              <div
                className={`w-full overflow-hidden transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] grid transform-gpu ${
                  activeTab === "queue" && queueScrolled
                    ? "grid-rows-[1fr] opacity-100 pointer-events-auto"
                    : "grid-rows-[0fr] opacity-0 pointer-events-none"
                }`}
              >
                {/* INNER WRAPPER: Essential for CSS Grid height animations */}
                <div className="min-h-0 w-full">
                  {/* Margin moved inside the grid wrapper to avoid layout snapping */}
                  <div className="w-full flex items-center gap-3 pt-1 ">
                    {thumbnailUrl ? (
                      <div className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0">
                        <Image
                          src={thumbnailUrl}
                          fill
                          sizes="40px"
                          className="object-cover"
                          alt="SongTrackImage"
                        />
                      </div>
                    ) : (
                      <Music
                        size={20}
                        className="text-zinc-500 bg-zinc-800 p-3 w-10 h-10 rounded-lg"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">
                        {currentTrack?.name.slice(0, 30)}...
                      </p>
                      <p className="text-xs text-zinc-400 truncate">
                        {artistName}...
                      </p>
                    </div>
                    <button
                      onClick={() => dispatch(setPlaying(!isPlaying))}
                      className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform"
                    >
                      {!duration ? (
                        <LoaderCircle size={14} className="animate-spin" />
                      ) : isPlaying ? (
                        <Pause size={14} fill="black" />
                      ) : (
                        <Play size={14} fill="black" className="ml-0.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* 2. Full block — artwork/lyrics, title, seek bar, transport */}
              <div
                className={`w-full overflow-hidden transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] grid transform-gpu ${
                  activeTab === "queue" && queueScrolled
                    ? "grid-rows-[0fr] opacity-0 pointer-events-none"
                    : "grid-rows-[1fr] opacity-100 pointer-events-auto"
                }`}
              >
                {/* INNER WRAPPER: Essential for CSS Grid height animations */}
                <div className="min-h-0 w-full">
                  {/* Video/lyrics box + vertical volume slider, side by side.
                      The YouTube iframe is rendered here and always kept
                      mounted with a real, visible size (never display:none,
                      opacity-0, or 0x0) so the browser treats this tab as
                      actively playing audio while backgrounded / locked. */}
                  <div className="flex items-center justify-between gap-4 w-full">
                    <div className="relative isolate w-48 h-48 sm:w-42 sm:h-42 mb-5 sm:mb-3 rounded-xl overflow-hidden shadow-2xl bg-zinc-900 shrink-0">
                      {/* Keep the YouTube iframe mounted strictly behind the poster at a real size for background playback */}
                      <div
                        className="absolute inset-0 -z-10 pointer-events-none bg-black overflow-hidden"
                        aria-hidden="true"
                      >
                        <PersistentYouTube
                          key="persistent-yt-player"
                          videoId={currentTrack?.videoId}
                          opts={opts}
                          onReady={onPlayerReady}
                          onStateChange={onPlayerStateChange}
                          onError={(event) => {
                            console.error(
                              "YouTube playback error",
                              event.data,
                              "for",
                              currentTrack?.videoId,
                            );
                            dispatch(nextTrack());
                          }}
                          className="w-full h-full pointer-events-none"
                          iframeClassName="w-full h-full pointer-events-none"
                          title={currentTrack?.name || "YouTube player"}
                        />
                      </div>

                      {/* Opaque GPU-composited webp poster overlay — never lets YouTube controls flash during seek */}
                      <div className="absolute inset-0 z-10 transform-gpu bg-zinc-900 flex items-center justify-center">
                        {currentTrack?.videoId ? (
                          <Image
                            src={`https://i.ytimg.com/vi_webp/${currentTrack.videoId}/sddefault.webp`}
                            fill
                            sizes="(max-width: 640px) 192px, 168px"
                            unoptimized
                            className="object-cover"
                            alt={currentTrack?.name || "Song poster"}
                          />
                        ) : thumbnailUrl ? (
                          <Image
                            src={thumbnailUrl}
                            fill
                            sizes="(max-width: 640px) 192px, 168px"
                            className="object-cover"
                            alt={currentTrack?.name || "Song poster"}
                          />
                        ) : (
                          <Music size={48} className="text-zinc-500" />
                        )}
                      </div>

                      {activeTab === "lyrics" && (
                        <div
                          ref={lyricsBoxRef}
                          className="absolute inset-0 z-20 bg-black/75 backdrop-blur-xs overflow-y-auto no-scrollbar py-[45%] px-2"
                        >
                          {!lyricsReady ? (
                            <p className="text-sm text-zinc-400 text-center">
                              Loading lyrics...
                            </p>
                          ) : lyricLines.length !== 0 ? (
                            lyricLines.map((line, idx) => (
                              <p
                                key={idx}
                                ref={(el) => {
                                  lyricLineRefs.current[idx] = el;
                                }}
                                className={`text-center py-1 transition-all duration-300 ease-out font-bold text-sm ${
                                  idx === activeLyricIndex
                                    ? "text-white scale-105"
                                    : "text-white/50"
                                }`}
                              >
                                {line.text}
                              </p>
                            ))
                          ) : (
                            <p className="text-sm text-zinc-400 text-center">
                              {lyricsData.type === "instrumental"
                                ? "♪ Instrumental"
                                : lyricsData.type === "error"
                                  ? "Couldn't load lyrics. Reopen this tab to retry."
                                  : "Lyrics aren't available for this track yet."}
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Vertical volume slider — the panel's only volume control
                      now that the mini bar unmounts while expanded. */}
                    <div className="flex flex-col items-center gap-2 shrink-0 mb-5 sm:mb-3 ">
                      <button
                        onClick={() => setMuted((m) => !m)}
                        className="text-zinc-300 hover:text-white"
                        aria-label={muted ? "Unmute" : "Mute"}
                      >
                        <VolIcon size={16} />
                      </button>
                      <div className="relative h-40 sm:h-36 w-6">
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={muted ? 0 : volume}
                          onChange={handleVolume}
                          style={{
                            background: getVoluneBackground(
                              muted ? 0 : volume,
                              1,
                            ),
                            width: "9rem",
                          }}
                          className="absolute top-1/2 left-1/2 h-1 -translate-x-1/2 -translate-y-1/2 -rotate-90 rounded appearance-none cursor-pointer accent-white"
                          aria-label="Volume"
                          aria-orientation="vertical"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="w-full flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-lg sm:text-base font-bold truncate">
                        {currentTrack?.name.slice(0, 30)}...
                      </h3>
                      <p className="text-sm text-zinc-400 truncate">
                        {artistName}...
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        onClick={() => toggleLike(currentTrack?.videoId)}
                        aria-label="Like this song"
                        className="shrink-0 cursor-pointer"
                      >
                        <Heart
                          size={22}
                          className={
                            liked.has(currentTrack?.videoId)
                              ? "text-red-500"
                              : "text-zinc-400 hover:text-white"
                          }
                          fill={
                            liked.has(currentTrack?.videoId)
                              ? "currentColor"
                              : "none"
                          }
                        />
                      </button>
                      <button
                        onClick={handleShare}
                        aria-label="Share this song"
                        title={copied ? "Link copied!" : "Share this song"}
                        className="shrink-0 cursor-pointer text-zinc-400 hover:text-white transition"
                      >
                        {copied ? (
                          <Check size={21} className="text-emerald-400" />
                        ) : (
                          <Share2 size={20} />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Margin moved inside the grid wrapper to avoid layout snapping */}
                  <div className="w-full mt-4">
                    <input
                      type="range"
                      min={0}
                      max={duration || 0}
                      value={currentTime ?? 0}
                      onChange={handleSeek}
                      style={{
                        background: getTrackBackground(currentTime, duration),
                      }}
                      className="w-full h-1 rounded appearance-none cursor-pointer accent-white"
                    />
                    <div className="flex justify-between text-[11px] text-zinc-400 mt-1">
                      <span>{formatTime(currentTime)}</span>
                      <span>{formatTime(duration)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-center gap-6 mt-4">
                    <button
                      onClick={() => setShuffle((s) => !s)}
                      className={
                        shuffle
                          ? "text-white"
                          : "text-zinc-400 hover:text-white"
                      }
                    >
                      <Shuffle size={18} />
                    </button>
                    <button
                      onClick={() => dispatch(prevTrack())}
                      className="text-white hover:scale-105 transition"
                    >
                      <SkipBack size={24} fill="currentColor" />
                    </button>
                    <button
                      onClick={() => dispatch(setPlaying(!isPlaying))}
                      className="w-14 h-14 bg-white text-black rounded-full flex items-center justify-center hover:scale-105 transition"
                    >
                      {!duration ? (
                        <LoaderCircle size={30} className="animate-spin" />
                      ) : isPlaying ? (
                        <Pause size={24} fill="black" />
                      ) : (
                        <Play size={24} fill="black" className="ml-1" />
                      )}
                    </button>
                    <button
                      onClick={handleNextClick}
                      className="text-white hover:scale-105 transition"
                    >
                      <SkipForward size={24} fill="currentColor" />
                    </button>
                    <button
                      onClick={cycleRepeat}
                      className={
                        repeatMode !== "off"
                          ? "text-white"
                          : "text-zinc-400 hover:text-white"
                      }
                    >
                      {repeatMode === "one" ? (
                        <Repeat1 size={18} />
                      ) : (
                        <Repeat size={18} />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Tabs — sibling of the header, NOT nested inside the
                collapsing block, so they never get hidden. */}
            <div className="flex items-center gap-2 px-6 mt-6 shrink-0">
              <button
                onClick={() => setActiveTab("queue")}
                className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full transition ${
                  activeTab === "queue"
                    ? "bg-white text-black"
                    : "bg-white/10 text-zinc-300 hover:bg-white/20"
                }`}
              >
                <ListMusic size={14} /> Queue
              </button>
              <button
                onClick={() => setActiveTab("lyrics")}
                className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full transition ${
                  activeTab === "lyrics"
                    ? "bg-white text-black"
                    : "bg-white/10 text-zinc-300 hover:bg-white/20"
                }`}
              >
                <Mic2 size={14} /> Lyrics
              </button>
            </div>

            {/* Queue list — the ONLY flex-1 element in this column, so it
                fills exactly whatever height the header + tabs didn't use,
                and this is the element that actually scrolls. */}
            <div
              ref={queueScrollRef}
              onScroll={handleQueueScroll}
              className="flex-1 min-h-0 mt-3 px-3 pb-6 overflow-y-auto no-scrollbar"
            >
              {/* QueueList reads `queue`/`queueIndex` from Redux itself —
                  it takes no props and renders the whole list, so it's
                  never mapped over here. */}
              <QueueList />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}