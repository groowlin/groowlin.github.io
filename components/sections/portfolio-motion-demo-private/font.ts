// Frozen PortfolioMotionDemo snapshot from 2473cc21c57f7e624ae03e46673d234aa5da33b8. Never synchronize with production UI; update only by an explicit demo-specific request.
import localFont from "next/font/local";

export const demoFont = localFont({
  src: [{ path: "./Inter-Variable.woff2", weight: "100 900", style: "normal" }],
  display: "swap",
  variable: "--portfolio-motion-demo-font"
});
