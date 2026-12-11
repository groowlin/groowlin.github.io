// Frozen PortfolioMotionDemo snapshot from 2473cc21c57f7e624ae03e46673d234aa5da33b8. Never synchronize with production UI; update only by an explicit demo-specific request.
export type TopCardVariant = "to-profile" | "to-home" | "default";

export interface TopCardContent {
  variant: TopCardVariant;
  photo: string;
  title: string;
  subtitle: string;
  link: string;
  icons: string[];
}
