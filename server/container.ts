import { SermonRepository } from "./repositories/sermon.repository";
import { TranscriptRepository } from "./repositories/transcript.repository";
import { ScriptureReferenceRepository } from "./repositories/scripture-reference.repository";
import { HighlightRepository } from "./repositories/highlight.repository";
import { BibleRepository } from "./repositories/bible.repository";
import { ReferenceDetectionService } from "./services/reference-detection.service";
import { SemanticSearchService } from "./services/semantic-search.service";
import { ScriptureSearchService } from "./services/scripture-search.service";
import { AiScriptureService } from "./services/ai-scripture.service";
import { LiveVerseService } from "./services/live-verse.service";
import { SermonSessionService } from "./services/sermon-session.service";
import { ExportService } from "./services/export.service";
import { WhisperService } from "./services/whisper.service";

const bibleRepo = new BibleRepository();
const sermons = new SermonRepository();
const transcripts = new TranscriptRepository();
const references = new ScriptureReferenceRepository();
const highlights = new HighlightRepository();
const detection = new ReferenceDetectionService(bibleRepo);
const semantic = new SemanticSearchService(bibleRepo);
const scriptureSearch = new ScriptureSearchService(bibleRepo, semantic, detection);
const aiScripture = new AiScriptureService(scriptureSearch, detection);
const liveVerses = new LiveVerseService(scriptureSearch, aiScripture);
const session = new SermonSessionService(sermons, transcripts, references, detection, bibleRepo, highlights);
session.onLine = (sermonId, chunk) => liveVerses.onLine(sermonId, chunk);

export const container = {
  sermons,
  transcripts,
  references,
  highlights,
  bible: bibleRepo,
  detection,
  semantic,
  scriptureSearch,
  aiScripture,
  liveVerses,
  session,
  export: new ExportService(transcripts, highlights, references),
  whisper: new WhisperService(),
};