import { cache } from "react";
import YTMusic from "ytmusic-api";
import ShareSongPlayer from "./ShareSongPlayer";

const getSharedSong = cache(async (rawVideoId) => {
  const videoId = decodeURIComponent(rawVideoId || "").trim();
  const fallbackThumbnail = videoId
    ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    : "";

  if (!videoId) {
    return null;
  }

  try {
    const ytmusic = new YTMusic();
    await ytmusic.initialize();
    const song = await ytmusic.getSong(videoId);

    const thumbnails = Array.isArray(song?.thumbnails) ? song.thumbnails : [];
    const bestThumbnail =
      thumbnails.length > 0
        ? thumbnails[thumbnails.length - 1]?.url
        : fallbackThumbnail;

    return {
      videoId: song?.videoId || videoId,
      name: song?.name || "Shared Song",
      artist: song?.artist?.name || "Unknown Artist",
      duration: typeof song?.duration === "number" ? song.duration : 0,
      releaseInfo: "",
      thumbnailUrl: bestThumbnail || fallbackThumbnail,
    };
  } catch (error) {
    console.error("Failed to fetch shared song metadata:", error);
    return {
      videoId,
      name: "Shared Song",
      artist: "RadioTune",
      duration: 0,
      releaseInfo: "",
      thumbnailUrl: fallbackThumbnail,
    };
  }
});

export async function generateMetadata({ params }) {
  const { videoId } = await params;
  const song = await getSharedSong(videoId);

  if (!song) {
    return {
      title: "RadioTune",
      description: "Listen on RadioTune",
      openGraph: {
        title: "RadioTune",
        description: "Listen on RadioTune",
        siteName: "RadioTune",
        type: "website",
      },
    };
  }

  const title = `${song.name} - ${song.artist}`;
  const description = `This song is for you • Listen on RadioTune`;

  return {
    title: `${title} | RadioTune`,
    description,
    openGraph: {
      title,
      description,
      siteName: "RadioTune",
      type: "music.song",
      images: song.thumbnailUrl
        ? [
            {
              url: song.thumbnailUrl,
              alt: song.name,
            },
          ]
        : [],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: song.thumbnailUrl ? [song.thumbnailUrl] : [],
    },
  };
}

export default async function ShareSongPage({ params }) {
  const { videoId } = await params;
  const song = await getSharedSong(videoId);

  if (!song) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-white px-6 text-center">
        <div>
          <h1 className="text-2xl font-bold mb-2">Song not found</h1>
          <p className="text-zinc-400 text-sm">
            This share link appears to be invalid.
          </p>
        </div>
      </div>
    );
  }

  return <ShareSongPlayer song={song} />;
}
