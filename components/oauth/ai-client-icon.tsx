"use client";

import type { AiClientBrandId } from "@/lib/mcp/oauth-clients";

/**
 * Brand icons for each connecting AI client (Claude, ChatGPT, Gemini, Grok, etc.).
 * Pure vector SVG so they render razor-sharp on every screen density and theme.
 */
export function AiClientIcon({
  brand,
  className = "h-8 w-8",
}: {
  brand: AiClientBrandId;
  className?: string;
}) {
  switch (brand) {
    case "claude":
      // Anthropic Claude sunburst mark in warm terracotta (#D97757)
      return (
        <svg viewBox="0 0 40 40" className={className} aria-label="Claude" role="img">
          <g fill="#D97757">
            <rect x="18.6" y="4" width="2.8" height="12.2" rx="1.4" />
            <rect x="18.6" y="23.8" width="2.8" height="12.2" rx="1.4" />
            <rect x="18.6" y="4" width="2.8" height="12.2" rx="1.4" transform="rotate(30 20 20)" />
            <rect x="18.6" y="23.8" width="2.8" height="12.2" rx="1.4" transform="rotate(30 20 20)" />
            <rect x="18.6" y="4" width="2.8" height="12.2" rx="1.4" transform="rotate(60 20 20)" />
            <rect x="18.6" y="23.8" width="2.8" height="12.2" rx="1.4" transform="rotate(60 20 20)" />
            <rect x="18.6" y="4" width="2.8" height="12.2" rx="1.4" transform="rotate(90 20 20)" />
            <rect x="18.6" y="23.8" width="2.8" height="12.2" rx="1.4" transform="rotate(90 20 20)" />
            <rect x="18.6" y="4" width="2.8" height="12.2" rx="1.4" transform="rotate(120 20 20)" />
            <rect x="18.6" y="23.8" width="2.8" height="12.2" rx="1.4" transform="rotate(120 20 20)" />
            <rect x="18.6" y="4" width="2.8" height="12.2" rx="1.4" transform="rotate(150 20 20)" />
            <rect x="18.6" y="23.8" width="2.8" height="12.2" rx="1.4" transform="rotate(150 20 20)" />
          </g>
        </svg>
      );

    case "chatgpt":
      // OpenAI / ChatGPT 6-petal interwoven geometric rosette
      return (
        <svg viewBox="0 0 40 40" className={className} aria-label="ChatGPT" role="img">
          <g fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            {[0, 60, 120, 180, 240, 300].map((deg) => (
              <path
                key={deg}
                d="M20 15.2 L20 9.6 C20 6.8 22.4 5 25.1 5.6 C27.8 6.2 29.4 8.9 28.5 11.6 L25.5 16.8"
                transform={`rotate(${deg} 20 20)`}
              />
            ))}
          </g>
        </svg>
      );

    case "gemini":
      // Google Gemini 4-point sparkle with official blue-violet-rose gradient
      return (
        <svg viewBox="0 0 40 40" className={className} aria-label="Gemini" role="img">
          <defs>
            <linearGradient id="rappi-gemini-grad" x1="12%" y1="12%" x2="88%" y2="88%">
              <stop offset="0%" stopColor="#4285F4" />
              <stop offset="52%" stopColor="#9B72CB" />
              <stop offset="100%" stopColor="#D96570" />
            </linearGradient>
          </defs>
          <path
            d="M20 3.5 C20.9 13.4 26.6 19.1 36.5 20 C26.6 20.9 20.9 26.6 20 36.5 C19.1 26.6 13.4 20.9 3.5 20 C13.4 19.1 19.1 13.4 20 3.5 Z"
            fill="url(#rappi-gemini-grad)"
          />
        </svg>
      );

    case "grok":
      // xAI Grok orbital slash mark
      return (
        <svg viewBox="0 0 40 40" className={className} aria-label="Grok" role="img">
          <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
            <path d="M29.5 14.5 A11.5 11.5 0 1 1 24.5 9.2" />
            <path d="M9.5 30.5 L31.5 8.5" strokeWidth="3.2" />
          </g>
        </svg>
      );

    case "cursor":
      return (
        <svg viewBox="0 0 40 40" className={className} aria-label="Cursor" role="img">
          <path d="M20 4 L34 12 L34 28 L20 36 L6 28 L6 12 Z" fill="none" stroke="currentColor" strokeWidth="2.4" />
          <path d="M20 4 L20 20 L34 12 M20 20 L6 12 M20 20 L20 36" fill="none" stroke="currentColor" strokeWidth="2.2" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 40 40" className={className} aria-label="AI Assistant" role="img">
          <path
            d="M20 5 L23.5 16.5 L35 20 L23.5 23.5 L20 35 L16.5 23.5 L5 20 L16.5 16.5 Z"
            fill="#1B7A3D"
          />
        </svg>
      );
  }
}
