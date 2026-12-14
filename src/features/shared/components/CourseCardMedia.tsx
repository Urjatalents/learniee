"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

interface Props {
  /** Presigned image URL (or null → `fallback` is shown). */
  thumbnailUrl?: string | null;
  /** Presigned intro-video URL. When present it plays, muted, while hovered. */
  videoUrl?: string | null;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  /** Shown when there is no thumbnail (e.g. a subject-colour block). */
  fallback?: ReactNode;
  /** Overlays (chips, rating) drawn on top of the media. */
  children?: ReactNode;
}

const FILL: CSSProperties = {
  position: "absolute",
  inset: 0,
  width: "100%",
  height: "100%",
  objectFit: "cover",
};

/**
 * Card header media (always 16:9): the course image always; on hover, the intro video
 * (if the teacher uploaded one) plays over it, muted. No video → image only.
 * The <video> element is not even created until the first hover (and then
 * loads nothing until play), so a page full of cards downloads no video data.
 */
export default function CourseCardMedia({
  thumbnailUrl,
  videoUrl,
  alt = "",
  className = "",
  style,
  fallback,
  children,
}: Props) {
  const [hovered, setHovered] = useState(false);
  const [videoMounted, setVideoMounted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (hovered) {
      video.play().catch((error) => {
        // AbortError = hover ended before play() resolved; expected.
        if (error?.name !== "AbortError") {
          console.error("Course card video error:", error);
        }
      });
    } else {
      video.pause();
      video.currentTime = 0;
    }
  }, [hovered, videoMounted]);

  function handleEnter() {
    if (!videoUrl) return;
    setVideoMounted(true);
    setHovered(true);
  }

  return (
    <div
      className={`relative aspect-video overflow-hidden ${className}`}
      style={style}
      onMouseEnter={handleEnter}
      onMouseLeave={() => setHovered(false)}
    >
      {thumbnailUrl ? (
        // Short-lived presigned S3 URL, so next/image's remote-pattern allow-list does not apply.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumbnailUrl} alt={alt} loading="lazy" decoding="async" style={FILL} />
      ) : (
        fallback
      )}

      {videoUrl && videoMounted && (
        <video
          ref={videoRef}
          src={videoUrl}
          poster={thumbnailUrl ?? undefined}
          muted
          loop
          playsInline
          preload="none"
          onPlaying={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          style={{
            ...FILL,
            opacity: playing ? 1 : 0,
            transition: "opacity 150ms",
            pointerEvents: "none",
            background: "#000",
          }}
        />
      )}

      {children && <div style={{ position: "relative", zIndex: 1, height: "100%" }}>{children}</div>}
    </div>
  );
}
