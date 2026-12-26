import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ExternalLink } from "lucide-react";

function GitHubIcon({ size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55 0-.27-.01-1.17-.02-2.12-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a10.97 10.97 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13 0 1.54-.01 2.78-.01 3.16 0 .31.21.67.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

const DEVELOPER_USERNAMES = ["ayushsonone07", "AnshSonone"];

async function fetchDeveloper(username) {
  const fallback = {
    username,
    name: username,
    avatarUrl: `https://github.com/${username}.png`,
    profileUrl: `https://github.com/${username}`,
    bio: "",
  };

  try {
    const res = await fetch(`https://api.github.com/users/${username}`, {
      headers: {
        Accept: "application/vnd.github+json",
      },
      next: { revalidate: 3600 },
    });

    if (!res.ok) return fallback;
    const data = await res.json();

    return {
      username: data.login || username,
      name: data.name || data.login || username,
      avatarUrl: data.avatar_url || fallback.avatarUrl,
      profileUrl: data.html_url || fallback.profileUrl,
      bio: data.bio || "",
    };
  } catch {
    return fallback;
  }
}

export const metadata = {
  title: "Developers | RadioTune",
  description: "Meet the developers behind RadioTune.",
};

export default async function DevelopersPage() {
  const developers = await Promise.all(
    DEVELOPER_USERNAMES.map((username) => fetchDeveloper(username)),
  );

  return (
    <main className="min-h-screen bg-black text-white px-6 py-12 sm:py-20 flex flex-col">
      <div className="w-full max-w-4xl mx-auto flex-1 flex flex-col">
        <div className="mb-12">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-white/60 hover:text-white transition-colors"
          >
            <ArrowLeft size={16} />
            Back to RadioTune
          </Link>
        </div>

        <header className="text-center mb-14">
          <p className="text-xs uppercase tracking-[0.28em] text-white/50 mb-3">
            RadioTune
          </p>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">
            Developers
          </h1>
          <p className="mt-3 text-sm sm:text-base text-white/60">
            The people building RadioTune.
          </p>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-8">
          {developers.map((dev) => (
            <div
              key={dev.username}
              className="group flex flex-col items-center text-center rounded-2xl border border-white/15 bg-zinc-950 p-8 sm:p-10 transition-colors hover:border-white/40"
            >
              <div className="relative w-32 h-32 sm:w-36 sm:h-36 rounded-full overflow-hidden border-2 border-white/20 bg-zinc-900 mb-6 shrink-0">
                <Image
                  src={dev.avatarUrl}
                  alt={dev.name}
                  fill
                  unoptimized
                  sizes="144px"
                  className="object-cover grayscale group-hover:grayscale-0 transition duration-300"
                />
              </div>

              <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                {dev.name}
              </h2>
              <p className="mt-1 text-sm text-white/55">@{dev.username}</p>

              {dev.bio && (
                <p className="mt-4 text-sm text-white/70 max-w-xs leading-relaxed">
                  {dev.bio}
                </p>
              )}

              <a
                href={dev.profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-7 inline-flex items-center gap-2 rounded-full border border-white bg-white text-black px-5 py-2.5 text-sm font-semibold transition hover:bg-black hover:text-white"
              >
                <GitHubIcon size={16} />
                GitHub Profile
                <ExternalLink size={14} />
              </a>
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
