import { prisma } from "../db/prisma";
import type { HighlightDto, HighlightType } from "../../shared/types";

function toDto(h: {
  id: string;
  sermonId: string;
  type: string;
  content: string;
  chunkId: string | null;
  startOffset: number | null;
  endOffset: number | null;
  createdAt: Date;
}): HighlightDto {
  return {
    id: h.id,
    sermonId: h.sermonId,
    type: h.type as HighlightType,
    content: h.content,
    chunkId: h.chunkId,
    startOffset: h.startOffset,
    endOffset: h.endOffset,
    createdAt: h.createdAt.toISOString(),
  };
}

export class HighlightRepository {
  async create(
    sermonId: string,
    type: HighlightType,
    content: string,
    meta?: { chunkId?: string; startOffset?: number; endOffset?: number }
  ): Promise<HighlightDto> {
    const h = await prisma.highlight.create({
      data: {
        sermonId,
        type,
        content,
        chunkId: meta?.chunkId,
        startOffset: meta?.startOffset,
        endOffset: meta?.endOffset,
      },
    });
    return toDto(h);
  }

  async listBySermon(sermonId: string): Promise<HighlightDto[]> {
    const list = await prisma.highlight.findMany({
      where: { sermonId },
      orderBy: { createdAt: "asc" },
    });
    return list.map(toDto);
  }

  async delete(id: string): Promise<void> {
    await prisma.highlight.delete({ where: { id } });
  }
}