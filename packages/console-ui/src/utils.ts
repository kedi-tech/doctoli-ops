import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/**
 * The design system's type scale is named by role (`text-title-md`) rather
 * than by size (`text-lg`), which tailwind-merge cannot infer: it sees
 * `text-<unknown>` and files it under text-*colour*. Left alone it would then
 * treat `text-body-sm text-muted-foreground` as two competing colours and drop
 * the size — silently, and only in the components that pass a className.
 *
 * Registering the scale is what makes size and colour independent again.
 */
const FONT_SIZES = [
  "display-lg",
  "headline-lg",
  "headline-md",
  "title-md",
  "body-md",
  "body-sm",
  "label-md",
  "label-xs",
] as const

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: [...FONT_SIZES] }],
    },
  },
})

/**
 * Merges class strings so a caller's `className` always wins over a
 * component's defaults, rather than losing to whichever Tailwind emitted last.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
