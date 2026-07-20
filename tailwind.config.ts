import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        // Latin ใช้ Geist, ไทย fallback → IBM Plex Sans Thai (per-glyph) คงที่ทุกเครื่อง
        sans:    ["var(--font-geist-sans)", "var(--font-plex-thai)", "sans-serif"],
        mono:    ["var(--font-geist-mono)", "var(--font-plex-thai)", "monospace"],
        manrope: ["var(--font-manrope)", "var(--font-plex-thai)", "sans-serif"],
        thai:    ["var(--font-plex-thai)", "sans-serif"],
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up":   "accordion-up 0.2s ease-out",
        "fade-in":        "fade-in 0.3s ease-in-out",
        "slide-in":       "slide-in 0.3s ease-out",
        "beam-x":         "beam-x 5s linear infinite",
        "beam-y":         "beam-y 5s linear infinite",
        "float-orb":      "float-orb 12s ease-in-out infinite",
        shimmer:          "shimmer 2.5s linear infinite",
        pulse:            "pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "particle-rise":  "particle-rise linear infinite",
        "grid-pan":       "grid-pan 20s linear infinite",
        "scan-line":      "scan-line 7s ease-in-out infinite",
        "aurora":         "aurora 16s ease-in-out infinite",
        "aurora-drift":   "aurora-drift 28s ease-in-out infinite",
        "breathe":        "breathe 6s ease-in-out infinite",
        "sheen":          "sheen 5s ease-in-out infinite",
        "spin-slow":      "spin-slow 22s linear infinite",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to:   { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to:   { height: "0" },
        },
        "fade-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to:   { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in": {
          from: { transform: "translateX(-100%)" },
          to:   { transform: "translateX(0)" },
        },
        "beam-x": {
          "0%":   { transform: "translateX(-100%)", opacity: "0" },
          "5%":   { opacity: "1" },
          "45%":  { opacity: "1" },
          "50%":  { transform: "translateX(100%)", opacity: "0" },
          "100%": { transform: "translateX(100%)", opacity: "0" },
        },
        "beam-y": {
          "0%":   { transform: "translateY(-100%)", opacity: "0" },
          "5%":   { opacity: "1" },
          "45%":  { opacity: "1" },
          "50%":  { transform: "translateY(100%)", opacity: "0" },
          "100%": { transform: "translateY(100%)", opacity: "0" },
        },
        "float-orb": {
          "0%, 100%": { transform: "translate(0, 0) scale(1)" },
          "50%":      { transform: "translate(2%, -3%) scale(1.05)" },
        },
        shimmer: {
          "0%":   { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        "particle-rise": {
          "0%":   { transform: "translateY(0) scale(1)", opacity: "0" },
          "10%":  { opacity: "0.9" },
          "90%":  { opacity: "0.9" },
          "100%": { transform: "translateY(-120vh) scale(1.3)", opacity: "0" },
        },
        "grid-pan": {
          "0%":   { backgroundPosition: "0 0" },
          "100%": { backgroundPosition: "32px 32px" },
        },
        "scan-line": {
          "0%":   { transform: "translateY(-10%)", opacity: "0" },
          "50%":  { opacity: "1" },
          "100%": { transform: "translateY(110vh)", opacity: "0" },
        },
        "aurora": {
          "0%, 100%": { transform: "translate(-10%, -5%) rotate(0deg) scale(1)", opacity: "0.6" },
          "33%":      { transform: "translate(8%, 6%) rotate(120deg) scale(1.15)", opacity: "0.85" },
          "66%":      { transform: "translate(-6%, 8%) rotate(240deg) scale(0.95)", opacity: "0.7" },
        },
        "spin-slow": {
          "0%":   { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        "aurora-drift": {
          "0%, 100%": { transform: "translate(0, 0) scale(1)", opacity: "0.55" },
          "33%":      { transform: "translate(6%, -4%) scale(1.12)", opacity: "0.8" },
          "66%":      { transform: "translate(-5%, 5%) scale(0.94)", opacity: "0.65" },
        },
        "breathe": {
          "0%, 100%": { opacity: "0.35", transform: "scale(1)" },
          "50%":      { opacity: "0.7", transform: "scale(1.08)" },
        },
        "sheen": {
          "0%":   { transform: "translateX(-140%) skewX(-20deg)", opacity: "0" },
          "12%":  { opacity: "0.85" },
          "32%":  { opacity: "0.85" },
          "46%":  { transform: "translateX(140%) skewX(-20deg)", opacity: "0" },
          "100%": { transform: "translateX(140%) skewX(-20deg)", opacity: "0" },
        },
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;
