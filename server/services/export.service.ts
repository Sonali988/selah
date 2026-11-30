import PDFDocument from "pdfkit";
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from "docx";
import { prisma } from "../db/prisma";
import { TranscriptRepository } from "../repositories/transcript.repository";
import { HighlightRepository } from "../repositories/highlight.repository";
import { ScriptureReferenceRepository } from "../repositories/scripture-reference.repository";

export class ExportService {
  constructor(
    private readonly transcripts: TranscriptRepository,
    private readonly highlights: HighlightRepository,
    private readonly references: ScriptureReferenceRepository
  ) {}

  async buildMarkdown(sermonId: string): Promise<string> {
    const data = await this.gather(sermonId);
    const lines: string[] = [
      `# ${data.title}`,
      ``,
      `**Speaker:** ${data.speaker}`,
      `**Date:** ${data.date}`,
      `**Theme:** ${data.theme}`,
      ``,
      `## Transcript`,
      data.transcript,
      ``,
      `## Key Points`,
      ...data.keyPoints.map((k) => `- ${k}`),
      ``,
      `## Quotes`,
      ...data.quotes.map((q) => `> ${q}`),
      ``,
      `## Prayer Points`,
      ...data.prayerPoints.map((p) => `- ${p}`),
      ``,
      `## Detected Scriptures`,
      ...data.scriptures.map((s) => `- **${s.reference}** (${s.version}): ${s.text}`),
    ];
    return lines.join("\n");
  }

  async buildDocx(sermonId: string): Promise<Buffer> {
    const data = await this.gather(sermonId);
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: data.title, heading: HeadingLevel.TITLE }),
            new Paragraph({ children: [new TextRun(`Speaker: ${data.speaker}`)] }),
            new Paragraph({ children: [new TextRun(`Date: ${data.date}`)] }),
            new Paragraph({ text: "Transcript", heading: HeadingLevel.HEADING_1 }),
            new Paragraph(data.transcript),
            new Paragraph({ text: "Key Points", heading: HeadingLevel.HEADING_1 }),
            ...data.keyPoints.map((k) => new Paragraph({ text: `• ${k}` })),
            new Paragraph({ text: "Quotes", heading: HeadingLevel.HEADING_1 }),
            ...data.quotes.map((q) => new Paragraph({ children: [new TextRun({ text: q, italics: true })] })),
            new Paragraph({ text: "Prayer Points", heading: HeadingLevel.HEADING_1 }),
            ...data.prayerPoints.map((p) => new Paragraph({ text: `• ${p}` })),
            new Paragraph({ text: "Scripture References", heading: HeadingLevel.HEADING_1 }),
            ...data.scriptures.map(
              (s) => new Paragraph({ children: [new TextRun({ text: `${s.reference}: `, bold: true }), new TextRun(s.text)] })
            ),
          ],
        },
      ],
    });
    return Packer.toBuffer(doc);
  }

  async buildPdf(sermonId: string): Promise<Buffer> {
    const data = await this.gather(sermonId);
    const doc = new PDFDocument({ margin: 50 });
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(c));

    return new Promise((resolve, reject) => {
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      doc.fontSize(20).text(data.title);
      doc.fontSize(12).text(`Speaker: ${data.speaker}`);
      doc.text(`Date: ${data.date}`);
      doc.moveDown();
      doc.fontSize(16).text("Transcript");
      doc.fontSize(11).text(data.transcript);
      doc.moveDown();
      doc.fontSize(16).text("Key Points");
      data.keyPoints.forEach((k) => doc.fontSize(11).text(`• ${k}`));
      doc.moveDown();
      doc.fontSize(16).text("Quotes");
      data.quotes.forEach((q) => doc.fontSize(11).text(q, { indent: 20 }));
      doc.moveDown();
      doc.fontSize(16).text("Prayer Points");
      data.prayerPoints.forEach((p) => doc.fontSize(11).text(`• ${p}`));
      doc.moveDown();
      doc.fontSize(16).text("Scripture References");
      data.scriptures.forEach((s) => doc.fontSize(11).text(`${s.reference}: ${s.text}`));
      doc.end();
    });
  }

  private async gather(sermonId: string) {
    const sermon = await prisma.sermon.findUniqueOrThrow({ where: { id: sermonId } });
    const transcript = await this.transcripts.getFullText(sermonId);
    const highlights = await this.highlights.listBySermon(sermonId);
    const scriptures = await this.references.listBySermon(sermonId);

    return {
      title: sermon.title,
      speaker: sermon.speaker,
      date: sermon.date.toLocaleDateString(),
      theme: sermon.theme,
      transcript,
      keyPoints: highlights.filter((h) => h.type === "KEY_POINT").map((h) => h.content),
      quotes: highlights.filter((h) => h.type === "QUOTE").map((h) => h.content),
      prayerPoints: highlights.filter((h) => h.type === "PRAYER_POINT").map((h) => h.content),
      scriptures: scriptures.map((s) => ({
        reference: s.reference,
        version: s.version,
        text: s.verseText,
      })),
    };
  }
}