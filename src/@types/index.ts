import type { QualityOptions } from "ytdlp-nodejs";

export type VideoQuality =
  | QualityOptions["mergevideo"]
  | "1080p"
  | "720p"
  | "480p"
  | "360p"
  | "2160p"
  | (string & {})
  | number;
