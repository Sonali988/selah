import { prisma } from "../db/prisma";
import type { ScriptureReferenceDto } from "../../shared/types";

function toDto(ref: {
  id: string;
  sermonId: string;
  reference: string;
  version: string;
  verseText: string;
  confidence: number;
  source: string;
}): ScriptureReferenceDto {
  return {
    id: ref.id,
    sermonId: ref.sermonId,
    reference: ref.reference,
    version: ref.version,
    verseText: ref.verseText,
    confidence: ref.confidence,
    source: ref.source as ScriptureReferenceDto["source"],
  };
}

export class ScriptureReferenceRepository {
  async create(
    sermonId: string,
    data: {
      reference: string;
      version?: string;
      verseText?: string;
      confidence?: number;
      source?: ScriptureReferenceDto["source"];
    }
  ): Promise<ScriptureReferenceDto> {
    const existing = await prisma.scriptureReference.findFirst({
      where: { sermonId, reference: data.reference, version: data.version ?? "KJV" },
    });
    if (existing) return toDto(existing);

    const ref = await prisma.scriptureReference.create({
      data: {
        sermonId,
        reference: data.reference,
        version: data.version ?? "KJV",
        verseText: data.verseText ?? "",
        confidence: data.confidence ?? 1,
        source: data.source ?? "DETECTED",
      },
    });
    return toDto(ref);
  }

  async listBySermon(sermonId: string): Promise<ScriptureReferenceDto[]> {
    const refs = await prisma.scriptureReference.findMany({
      where: { sermonId },
      orderBy: { createdAt: "asc" },
    });
    return refs.map(toDto);
  }
}