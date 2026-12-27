// Synced lyrics from https://lrclib.net
const API = "https://lrclib.net/api/search";
const MAX_DRIFT = 3; // seconds between the YouTube video and the lyric record

const simplify = (s = "") =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

const overlaps = (a, b) => {
  const x = simplify(a);
  const y = simplify(b);
  return !!x && !!y && (` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `));
};

export function cleanArtist(artist = "") {
  const name = artist.replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").trim();
  return name === "Unknown" ? "" : name;
}

// "Kesariya (Official Video) | Brahmastra" -> "Kesariya"
export function cleanTitle(title = "", artist = "") {
  let t = title
    .split("|")[0]
    .replace(/[([{][^)\]}]*\b(official|video|audio|lyrics?|lyrical|visuali[sz]er|remaster(ed)?|full song|4k|hd|feat|ft|from)\b[^)\]}]*[)\]}]/gi, "")
    .replace(/\b(official\s+)?(music\s+|lyrical?\s+)?video\b|\bofficial audio\b|\bfull song\b|\blyrical\b/gi, "")
    .replace(/\s+(feat\.?|ft\.)\s.*$/i, "");

  const parts = t.split(/\s+[-–—:]\s+|:\s+/).filter((p) => p.trim());
  if (parts.length > 1) {
    // "Artist - Song" keeps the song; "Song - Movie" keeps the song too
    t = overlaps(parts[0], artist) ? parts[1] : parts[0];
  }
  return t.replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
}

export function parseLRC(lrc = "") {
  const offset = Number(lrc.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] ?? 0) / 1000;
  const lines = [];

  for (const row of lrc.split(/\r?\n/)) {
    const stamps = [...row.matchAll(/\[(\d+):(\d{1,2}(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    const text = row.replace(/\[[^\]]*\]/g, "").trim();
    for (const [, min, sec] of stamps) {
      lines.push({ time: Math.max(0, Number(min) * 60 + Number(sec) - offset), text: text || "♪" });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export function pickBest(results, { title, artist, duration }) {
  return results
    .filter((r) => r.instrumental || r.syncedLyrics || r.plainLyrics)
    .filter((r) => overlaps(r.trackName, title))
    .map((r) => ({
      r,
      drift: duration ? Math.abs(r.duration - duration) : 0,
      artistOk: overlaps(r.artistName, artist),
      exact: simplify(r.trackName) === simplify(title),
    }))
    // Without an artist match, only trust an identical title of the same length
    .filter((c) => c.artistOk || (duration && c.drift <= 2 && c.exact))
    .sort(
      (a, b) =>
        (b.drift <= MAX_DRIFT && !!b.r.syncedLyrics) - (a.drift <= MAX_DRIFT && !!a.r.syncedLyrics) ||
        b.artistOk - a.artistOk ||
        b.exact - a.exact ||
        a.drift - b.drift,
    )[0];
}

export async function fetchLrclib({ title, artist, duration }, signal) {
  const song = cleanTitle(title, artist);
  const singer = cleanArtist(artist);
  if (!song) return { type: "none", lines: [] };

  const queries = [
    singer && { track_name: song, artist_name: singer },
    { q: `${song} ${singer}`.trim() },
    { track_name: song },
  ].filter(Boolean);

  let fallback = null;

  for (const query of queries) {
    const res = await fetch(`${API}?${new URLSearchParams(query)}`, { signal });
    if (!res.ok) throw new Error(`LRCLIB ${res.status}`);

    const best = pickBest(await res.json(), { title: song, artist: singer, duration });
    if (!best) continue;
    const { r, drift } = best;

    if (r.syncedLyrics && drift <= MAX_DRIFT) {
      return { type: "synced", lines: parseLRC(r.syncedLyrics) };
    }
    if (r.instrumental && drift <= MAX_DRIFT) return { type: "instrumental", lines: [] };
    if (!fallback && r.plainLyrics) fallback = r.plainLyrics;
  }

  // Timestamps from a different cut would be wrong, so show text without highlighting
  return fallback
    ? { type: "plain", lines: fallback.split(/\r?\n/).map((text) => ({ text })) }
    : { type: "none", lines: [] };
}