import type { SourceLocation } from "./document.ts";

export interface Citation {
  location?: SourceLocation;
  chunkId: string;
  materialId: string;
  courseId: string;
  chapterId: string;
  lessonId: string;
  versionKey: string;
  fileName: string | null;
  headingPath: string;
  snippet: string;
  /** All verified supporting quotes when a chunk supplies multiple passages. */
  quotes?: string[];
  materialTitle: string;
}

export interface CitationSource {
  /** True when only the saved supporting quote survives a corpus replacement. */
  isSnapshot?: boolean;
  fileName: string | null;
  materialTitle: string;
  text: string;
  location?: SourceLocation;
}
