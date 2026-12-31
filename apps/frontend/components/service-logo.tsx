"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

interface ServiceLogoProps {
  name: string;
  /** Same-origin or `data:` only: the page's policy blocks other addresses. */
  src?: string;
  className?: string;
}

/**
 * A service's logo, or its initial while there is none. Decorative: the name
 * is always written beside it. On white in both themes, because many logos are
 * black on transparent.
 */
export function ServiceLogo({ name, src, className }: ServiceLogoProps) {
  const [broken, setBroken] = useState<string>();
  const shown = src && src !== broken;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border text-sm font-medium",
        shown ? "bg-white" : "bg-muted text-muted-foreground",
        className,
      )}
    >
      {shown ? (
        <img
          src={src}
          alt=""
          className="size-3/4 object-contain"
          onError={() => setBroken(src)}
        />
      ) : (
        (name.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase()
      )}
    </span>
  );
}
