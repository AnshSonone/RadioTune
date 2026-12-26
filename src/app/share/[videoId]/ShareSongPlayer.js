"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import YouTube from "react-youtube";
import { Pause, Play, LoaderCircle, Music } from "lucide-react";
import { formatDuration } from "@/utils/helperFunc";

export default function ShareSongPlayer({ song }) {
  const playerRef = useRef(null);
  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(song?.duration || 0);
  const [posterIndex, setPosterIndex] = useState(0);

  const posterCandidates = [
    song?.thumbnailUrl,
    song?.videoId
      ? `https://i.ytimg.com/vi_webp/${song.videoId}/sddefault.webp`
      : null,
    song?.videoId ? `https://i.ytimg.com/vi/${song.videoId}/hqdefault.jpg` : null,
    song?.videoId ? `https://i.ytimg.com/vi/${song.videoId}/mqdefault.jpg` : null,
  ].filter((url, idx, arr) => Boolean(url) && arr.indexOf(url) === idx);

  const activePosterUrl = posterCandidates[posterIndex] || "";

  const handlePosterError = () => {
    setPosterIndex((prev) =>
      prev < posterCandidates.length ? prev + 1 : prev,
    );
  };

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

  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      const player = playerRef.current;
      if (player && typeof player.getCurrentTime === "function") {
        setCurrentTime(player.getCurrentTime());
      }
    }, 500);
    return () => clearInterval(interval);
  }, [isPlaying]);

  const handleReady = (event) => {
    playerRef.current = event.target;
    setIsReady(true);
    const ytDuration = event.target.getDuration();
    if (ytDuration > 0) setDuration(ytDuration);
    try {
      event.target.playVideo();
    } catch {
      // Browser may require user interaction before unmuted playback
    }
  };

  const handleStateChange = (event) => {
    // YouTube IFrame API states: 1 = PLAYING, 2 = PAUSED, 0 = ENDED
    if (event.data === 1) {
      setIsPlaying(true);
      const ytDuration = event.target.getDuration();
      if (ytDuration > 0) setDuration(ytDuration);
    } else if (event.data === 2) {
      setIsPlaying(false);
    } else if (event.data === 0) {
      setIsPlaying(false);
      setCurrentTime(0);
    }
  };

  const togglePlayback = () => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying) {
      player.pauseVideo();
    } else {
      player.playVideo();
    }
  };

  const handleSeek = (e) => {
    const nextTime = parseFloat(e.target.value);
    setCurrentTime(nextTime);
    const player = playerRef.current;
    if (player && typeof player.seekTo === "function") {
      player.seekTo(nextTime, true);
    }
  };

  const metaParts = [];
  if (song?.releaseInfo) metaParts.push(song.releaseInfo);
  if (duration > 0) metaParts.push(formatDuration(duration));
  const metaLine = metaParts.join(" • ");

  const progressPercent =
    duration > 0 ? Math.min((currentTime / duration) * 100, 100) : 0;

  return (
    <main
      className="relative h-dvh w-full overflow-hidden bg-zinc-950 text-white flex flex-col items-center justify-center px-5 py-4 sm:py-6 select-none"
      style={{ fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif' }}
    >
      {/* Blurred ambient background */}
      {activePosterUrl && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <Image
            src={activePosterUrl}
            alt=""
            fill
            priority
            unoptimized
            sizes="100vw"
            onError={handlePosterError}
            className="object-cover scale-115 blur-3xl saturate-150 brightness-[0.45]"
          />
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-black/45 via-black/25 to-black/75" />

      {/* Centered content sized to fit within a single viewport */}
      <div className="relative z-10 flex w-full max-w-sm flex-col items-center text-center">
        <p className="mb-4 sm:mb-5 text-base sm:text-lg font-bold tracking-wide text-[#FAF6EE] drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]">
          This song is for you
        </p>

        {/* Clean album poster — YouTube player stays mounted strictly behind it for audio */}
        <div className="relative isolate w-[min(62vw,34dvh,16.5rem)] aspect-square rounded-2xl overflow-hidden bg-zinc-900 shadow-[0_20px_56px_rgba(0,0,0,0.65)] ring-1 ring-white/10 shrink-0">
          <div className="absolute inset-0 -z-10 pointer-events-none overflow-hidden" aria-hidden="true">
            <YouTube
              videoId={song.videoId}
              opts={opts}
              onReady={handleReady}
              onStateChange={handleStateChange}
              className="w-full h-full pointer-events-none"
              iframeClassName="w-full h-full pointer-events-none"
              title={song.name || "Shared song player"}
            />
          </div>

          <div className="absolute inset-0 z-10 transform-gpu bg-zinc-900 flex items-center justify-center">
            {activePosterUrl ? (
              <Image
                src={activePosterUrl}
                alt={song.name || "Album cover"}
                fill
                priority
                unoptimized
                sizes="(max-width: 640px) 62vw, 264px"
                onError={handlePosterError}
                className="object-cover"
              />
            ) : (
              <Music size={56} className="text-zinc-500" />
            )}
          </div>
        </div>

        {/* Title, Artist, Release • Duration */}
        <div className="mt-4 sm:mt-5 w-full px-2">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight leading-snug text-white drop-shadow line-clamp-2">
            {song.name}
          </h1>
          <p className="mt-1 text-sm sm:text-base font-medium text-white/85 truncate">
            {song.artist}
          </p>
          {metaLine && (
            <p className="mt-0.5 text-xs sm:text-sm font-normal text-white/65 tracking-wide">
              {metaLine}
            </p>
          )}
        </div>

        {/* Separate playback controls */}
        <div className="mt-4 sm:mt-5 w-full max-w-xs flex flex-col items-center gap-3">
          <div className="w-full">
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.5}
              value={currentTime}
              onChange={handleSeek}
              aria-label="Seek position"
              style={{
                background: `linear-gradient(to right, #ffffff ${progressPercent}%, rgba(255,255,255,0.2) ${progressPercent}%)`,
              }}
              className="w-full h-1 rounded-full appearance-none cursor-pointer accent-white"
            />
            <div className="mt-1 flex justify-between text-[11px] text-white/70 tabular-nums">
              <span>{formatDuration(currentTime)}</span>
              <span>{formatDuration(duration)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={togglePlayback}
            disabled={!isReady}
            aria-label={isPlaying ? "Pause song" : "Play song"}
            className="w-12 h-12 rounded-full bg-white text-black flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition disabled:opacity-60 cursor-pointer"
          >
            {!isReady ? (
              <LoaderCircle size={20} className="animate-spin" />
            ) : isPlaying ? (
              <Pause size={20} fill="black" />
            ) : (
              <Play size={20} fill="black" className="ml-0.5" />
            )}
          </button>
        </div>

        {/* Subtle RadioTune link */}
        <Link
          href="/"
          className="mt-4 sm:mt-5 inline-flex items-center gap-2 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md px-4 py-1.5 text-[11px] font-semibold uppercase tracking-widest text-white/90 transition"
        >
          Open RadioTune
        </Link>
      </div>
    </main>
  );
}
