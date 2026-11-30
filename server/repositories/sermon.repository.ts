import type { Prisma } from "@prisma/client";
import { prisma } from "../db/prisma";
import type { ArchiveFilters, CreateSermonInput, SermonDto } from "../../shared/types";

type SermonStatus = SermonDto["status"];

function parseTags(tagsJson: string): string[] {
  try {
    const parsed: unknown = JSON.parse(tagsJson);
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

function toDto(sermon: {
  id: string;
  title: string;
  speaker: string;
  date: Date;
  theme: string;
  tags: string;
  status: string;
  startedAt: Date | null;
  endedAt: Date | null;
}): SermonDto {
  return {
    id: sermon.id,
    title: sermon.title,
    speaker: sermon.speaker,
    date: sermon.date.toISOString(),
    theme: sermon.theme,
    tags: parseTags(sermon.tags),
    status: sermon.status as SermonStatus,
    startedAt: sermon.startedAt?.toISOString() ?? null,
    endedAt: sermon.endedAt?.toISOString() ?? null,
  };
}

export class SermonRepository {
  async create(input: CreateSermonInput): Promise<SermonDto> {
    const sermon = await prisma.sermon.create({
      data: {
        title: input.title,
        speaker: input.speaker,
        date: new Date(input.date),
        theme: input.theme ?? "",
        tags: JSON.stringify(input.tags ?? []),
      },
    });
    return toDto(sermon);
  }

  async findById(id: string): Promise<SermonDto | null> {
    const sermon = await prisma.sermon.findUnique({ where: { id } });
    return sermon ? toDto(sermon) : null;
  }

  async list(): Promise<SermonDto[]> {
    const sermons = await prisma.sermon.findMany({ orderBy: { date: "desc" } });
    return sermons.map(toDto);
  }

  async update(id: string, data: Partial<CreateSermonInput> & { status?: string }): Promise<SermonDto> {
    const update: Prisma.SermonUpdateInput = {};
    if (data.title !== undefined) update.title = data.title;
    if (data.speaker !== undefined) update.speaker = data.speaker;
    if (data.date !== undefined) update.date = new Date(data.date);
    if (data.theme !== undefined) update.theme = data.theme;
    if (data.tags !== undefined) update.tags = JSON.stringify(data.tags);
    if (data.status !== undefined) update.status = data.status;

    const sermon = await prisma.sermon.update({ where: { id }, data: update });
    return toDto(sermon);
  }

  async startSession(id: string): Promise<SermonDto> {
    const sermon = await prisma.sermon.update({
      where: { id },
      data: { status: "LIVE", startedAt: new Date() },
    });
    return toDto(sermon);
  }

  async endSession(id: string): Promise<SermonDto> {
    const sermon = await prisma.sermon.update({
      where: { id },
      data: { status: "ENDED", endedAt: new Date() },
    });
    return toDto(sermon);
  }

  async archive(id: string): Promise<SermonDto> {
    const sermon = await prisma.sermon.update({
      where: { id },
      data: { status: "ARCHIVED" },
    });
    return toDto(sermon);
  }

  async searchArchived(filters: ArchiveFilters): Promise<SermonDto[]> {
    const where: Prisma.SermonWhereInput = {
      status: { in: ["ENDED", "ARCHIVED"] },
    };

    if (filters.speaker) {
      where.speaker = { contains: filters.speaker };
    }
    if (filters.dateFrom || filters.dateTo) {
      where.date = {};
      if (filters.dateFrom) where.date.gte = new Date(filters.dateFrom);
      if (filters.dateTo) where.date.lte = new Date(filters.dateTo);
    }
    if (filters.keyword) {
      where.OR = [
        { title: { contains: filters.keyword } },
        { theme: { contains: filters.keyword } },
        { transcriptChunks: { some: { text: { contains: filters.keyword } } } },
        { highlights: { some: { content: { contains: filters.keyword } } } },
      ];
    }
    if (filters.scripture) {
      where.scriptureReferences = {
        some: { reference: { contains: filters.scripture } },
      };
    }

    const sermons = await prisma.sermon.findMany({
      where,
      orderBy: { date: "desc" },
    });
    return sermons.map(toDto);
  }
}