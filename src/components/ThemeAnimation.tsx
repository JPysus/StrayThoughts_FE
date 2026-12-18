import { lazy, Suspense } from "react";
import { motion } from "motion/react";
import type { Theme } from "../api";

const FireworksBackground = lazy(() => import("./animate-ui/backgrounds/fireworks").then((module) => ({ default: module.FireworksBackground })));
const GlyphBackground = lazy(() => import("./animate-ui/backgrounds/glyph").then((module) => ({ default: module.GlyphBackground })));
const GravityStarsBackground = lazy(() => import("./animate-ui/backgrounds/gravity-stars").then((module) => ({ default: module.GravityStarsBackground })));
const HexagonBackground = lazy(() => import("./animate-ui/backgrounds/hexagon").then((module) => ({ default: module.HexagonBackground })));
const StarsBackground = lazy(() => import("./animate-ui/backgrounds/stars").then((module) => ({ default: module.StarsBackground })));
const TopographyBackground = lazy(() => import("./animate-ui/backgrounds/topography").then((module) => ({ default: module.TopographyBackground })));

export const supportedThemeAnimations = [
  "fireworks",
  "glyph",
  "gravity-stars",
  "hexagon",
  "stars",
  "topography",
] as const;

export type ThemeAnimationName = (typeof supportedThemeAnimations)[number];

export function normalizeAnimationName(value: string | null | undefined): string {
  return value?.trim().toLowerCase().replace(/\s+/g, "-") ?? "";
}

function Animation({ name, color }: { name: ThemeAnimationName; color: string }) {
  switch (name) {
    case "fireworks":
      return <FireworksBackground className="theme-animated-bg__effect" population={0.68} color={color} fireworkSize={{ min: 3, max: 7 }} particleSize={{ min: 2, max: 6 }} particleSpeed={{ min: 3, max: 8 }} />;
    case "glyph":
      return <GlyphBackground className="theme-animated-bg__effect" glowColor={color} shapeColor={color} interactive />;
    case "gravity-stars":
      return <GravityStarsBackground className="theme-animated-bg__effect" starsColor={color} starsCount={64} starsOpacity={0.95} starsSize={2.2} glowIntensity={23} mouseInfluence={130} gravityStrength={110} />;
    case "hexagon":
      return <HexagonBackground
        className="theme-animated-bg__effect"
        hexagonSize={68}
        hexagonMargin={3}
        hexagonColor={color}
        fillColor={`color-mix(in srgb, ${color} 8%, transparent)`}
      />;
    case "stars":
      return <StarsBackground className="theme-animated-bg__effect" starColor={color} speed={30} factor={0.08} pointerEvents />;
    case "topography":
      return <TopographyBackground className="theme-animated-bg__effect" lineColor={color} levels={11} speed={0.45} peak={0.25} interactive />;
  }
}

export function ThemeAnimation({ theme, mode, enabled }: {
  theme: Theme | null;
  mode: "light" | "dark";
  enabled?: boolean;
}) {
  const animationName = normalizeAnimationName(theme?.animationName);
  if (enabled === false || !supportedThemeAnimations.includes(animationName as ThemeAnimationName)) return null;

  const name = animationName as ThemeAnimationName;
  const color = mode === "dark" ? theme?.darkText ?? "#ffffff" : theme?.lightText ?? "#333333";
  const opacity = name === "hexagon" ? 0.48 : name === "fireworks" ? 0.82 : name === "glyph" ? 0.56 : 0.78;
  return (
    <motion.div
      className={`theme-animated-bg theme-animated-bg--${name}`}
      aria-hidden="true"
      initial={{ opacity: 0 }}
      animate={{ opacity }}
      transition={{ duration: 0.45, ease: "easeOut" }}
    >
      <Suspense fallback={null}><Animation name={name} color={color} /></Suspense>
    </motion.div>
  );
}
