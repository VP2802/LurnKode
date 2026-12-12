"use client";

import { useState } from "react";
import {
  BookOpen,
  Cloud,
  Cpu,
  Database,
  Globe,
  Layers,
  Sparkles,
  Terminal,
} from "lucide-react";

interface CourseCoverImageProps {
  title: string;
  category?: string | null;
  thumbnailUrl?: string | null;
  className?: string;
}

interface CoverTheme {
  gradient: string;
  accent: string;
  Icon: typeof BookOpen;
}

function getCategoryTheme(category?: string | null): CoverTheme {
  const key = (category || "").toLowerCase();
  if (key.includes("algorithm") || key.includes("dsa")) {
    return {
      gradient: "from-indigo-600 via-violet-600 to-purple-700",
      accent: "text-indigo-100/25",
      Icon: Cpu,
    };
  }
  if (key.includes("database") || key.includes("sql")) {
    return {
      gradient: "from-emerald-600 via-teal-600 to-cyan-700",
      accent: "text-emerald-100/25",
      Icon: Database,
    };
  }
  if (key.includes("system") || key.includes("c++") || key.includes("os")) {
    return {
      gradient: "from-slate-700 via-zinc-700 to-orange-700",
      accent: "text-orange-100/25",
      Icon: Terminal,
    };
  }
  if (key.includes("python") || key.includes("ai") || key.includes("ml") || key.includes("rag")) {
    return {
      gradient: "from-sky-600 via-blue-600 to-indigo-700",
      accent: "text-sky-100/25",
      Icon: Sparkles,
    };
  }
  if (key.includes("web") || key.includes("frontend") || key.includes("api") || key.includes("security")) {
    return {
      gradient: "from-rose-600 via-pink-600 to-fuchsia-700",
      accent: "text-rose-100/25",
      Icon: Globe,
    };
  }
  if (key.includes("cloud") || key.includes("devops") || key.includes("docker")) {
    return {
      gradient: "from-cyan-600 via-sky-600 to-blue-700",
      accent: "text-cyan-100/25",
      Icon: Cloud,
    };
  }
  if (key.includes("legacy") || key.includes("archive")) {
    return {
      gradient: "from-stone-600 via-slate-600 to-zinc-700",
      accent: "text-stone-100/25",
      Icon: Layers,
    };
  }
  return {
    gradient: "from-primary via-indigo-600 to-slate-800",
    accent: "text-white/20",
    Icon: BookOpen,
  };
}

export function CourseCoverImage({
  title,
  category,
  thumbnailUrl,
  className = "",
}: CourseCoverImageProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = thumbnailUrl?.trim() || null;

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={title}
        onError={() => setImgFailed(true)}
        className={`size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${className}`}
      />
    );
  }

  const { gradient, accent, Icon } = getCategoryTheme(category);

  return (
    <div
      className={`relative size-full overflow-hidden bg-gradient-to-br ${gradient} flex items-center justify-center select-none ${className}`}
    >
      {/* Subtle geometric grid overlay */}
      <svg
        className="absolute inset-0 size-full opacity-15"
        xmlns="http://www.w3.org/2000/svg"
        width="100%"
        height="100%"
      >
        <defs>
          <pattern id="cover-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="white" strokeWidth="0.75" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#cover-grid)" />
      </svg>

      {/* Soft radial glow */}
      <div className="absolute -right-8 -bottom-8 size-36 rounded-full bg-white/10 blur-2xl" />
      <div className="absolute -left-8 -top-8 size-28 rounded-full bg-black/15 blur-2xl" />

      {/* Center emblem */}
      <div className="relative z-10 flex flex-col items-center gap-2 px-4 text-center">
        <div className="flex size-12 items-center justify-center rounded-2xl border border-white/25 bg-white/15 shadow-sm backdrop-blur-xs">
          <Icon className="size-6 text-white" />
        </div>
        <span className="max-w-[200px] truncate text-[11px] font-semibold tracking-wider uppercase text-white/90 drop-shadow-xs">
          {category || "LurnKode Course"}
        </span>
      </div>

      {/* Decorative watermark icon */}
      <Icon className={`pointer-events-none absolute -right-4 -bottom-4 size-24 ${accent}`} />
    </div>
  );
}
