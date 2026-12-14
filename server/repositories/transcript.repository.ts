import { prisma } from "../db/prisma";
import type { TranscriptChunkDto } from "../../shared/types";

function toDto(chunk: {
  id: string;
  sermonId: string;
  timestamp: Date;
  text: string;
  translation?: string | null;
  language?: string | null;
}): TranscriptChunkDto {
  return {
    id: chunk.id,
    sermonId: chunk.sermonId,
    timestamp: chunk.timestamp.toISOString(),
    text: chunk.text,
    translation: chunk.translation ?? null,
    language: chunk.language ?? null,
  };
}

export class TranscriptRepository {
  async append(
    sermonId: string,
    text: string,
    timestamp?: Date,
    extra?: { language?: string; translation?: string }
  ): Promise<TranscriptChunkDto> {
    const chunk = await prisma.transcriptChunk.create({
      data: {
        sermonId,
        text,
        timestamp: timestamp ?? new Date(),
        language: extra?.language || null,
        translation: extra?.translation?.trim() || null,
      },
    });
    return toDto(chunk);
  }

  async appendMany(
    sermonId: string,
    chunks: { text: string; timestamp?: string }[]
  ): Promise<TranscriptChunkDto[]> {
    const created = await prisma.$transaction(
      chunks.map((c) =>
        prisma.transcriptChunk.create({
          data: {
            sermonId,
            text: c.text,
            timestamp: c.timestamp ? new Date(c.timestamp) : new Date(),
          },
        })
      )
    );
    return created.map(toDto);
  }

  async listBySermon(sermonId: string): Promise<TranscriptChunkDto[]> {
    const chunks = await prisma.transcriptChunk.findMany({
      where: { sermonId },
      orderBy: { timestamp: "asc" },
    });
    return chunks.map(toDto);
  }

  async getFullText(sermonId: string): Promise<string> {
    const chunks = await this.listBySermon(sermonId);
    return chunks.map((c) => c.text).join(" ");
  }
}
