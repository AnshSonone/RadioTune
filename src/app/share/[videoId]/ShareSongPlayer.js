"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import YouTube from "react-youtube";
import { Pause, Play, LoaderCircle } from "lucide-react";
import { formatDuration } from "@/utils/helperFunc";

export default function ShareSongPlayer({ song }) {
  const playerRef = useRef(null);
  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(song?.duration || 0);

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
    } else if (event.data === 2 || event.data === 0) {
      setIsPlaying(false);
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

  const metaParts = [];
  if (song?.releaseInfo) metaParts.push(song.releaseInfo);
  if (duration > 0) metaParts.push(formatDuration(duration));
  const metaLine = metaParts.join(" • ");

  return (
    <main className="relative min-h-screen w-full overflow-hidden bg-zinc-950 text-white flex flex-col items-center justify-center px-6 py-12 select-none">
      {/* Blurred ambient background */}
      {song?.thumbnailUrl && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <Image
            src={song.thumbnailUrl}
            alt=""
            fill
            priority
            unoptimized
            sizes="100vw"
            className="object-cover scale-115 blur-3xl saturate-150 brightness-[0.45]"
          />
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-black/45 via-black/25 to-black/75" />

      {/* Centered content matching the share card UI */}
      <div className="relative z-10 flex w-full max-w-md flex-col items-center text-center">
        <p className="mb-10 text-2xl sm:text-3xl font-normal tracking-tight text-white/95 drop-shadow">
          This song is for you
        </p>

        {/* Rounded square YouTube player card with play/pause overlay */}
        <div className="group relative w-72 h-72 sm:w-80 sm:h-80 rounded-2xl overflow-hidden bg-black shadow-[0_24px_64px_rgba(0,0,0,0.65)] ring-1 ring-white/10">
          <YouTube
            videoId={song.videoId}
            opts={opts}
            onReady={handleReady}
            onStateChange={handleStateChange}
            className="w-full h-full"
            iframeClassName="w-full h-full"
            title={song.name || "Shared song player"}
          />

          {/* Interactive overlay button matching the centered pause icon */}
          <button
            type="button"
            onClick={togglePlayback}
            aria-label={isPlaying ? "Pause song" : "Play song"}
            className={`absolute inset-0 flex items-center justify-center transition-opacity duration-200 cursor-pointer ${
              isPlaying
                ? "bg-black/0 opacity-0 group-hover:opacity-100 group-hover:bg-black/25"
                : "bg-black/25 opacity-100"
            }`}
          >
            {!isReady ? (
              <LoaderCircle
                size={44}
                className="text-white animate-spin drop-shadow-lg"
              />
            ) : isPlaying ? (
              <Pause
                size={52}
                fill="white"
                className="text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.6)]"
              />
            ) : (
              <Play
                size={52}
                fill="white"
                className="text-white ml-1 drop-shadow-[0_4px_16px_rgba(0,0,0,0.6)]"
              />
            )}
          </button>
        </div>

        {/* Title, Artist, Release • Duration */}
        <div className="mt-8 w-full px-2">
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight text-white drop-shadow wrap-break-words">
            {song.name}
          </h1>
          <p className="mt-2.5 text-base sm:text-xl font-medium text-white/90">
            {song.artist}
          </p>
          {metaLine && (
            <p className="mt-2 text-sm sm:text-base font-normal text-white/75 tracking-wide">
              {metaLine}
            </p>
          )}
        </div>

        {/* Subtle RadioTune link */}
        <Link
          href="/"
          className="mt-10 inline-flex items-center gap-2 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md px-5 py-2 text-xs font-semibold uppercase tracking-widest text-white/90 transition"
        >
          Open RadioTune
        </Link>
      </div>
    </main>
  );
}
