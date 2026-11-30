import { Router } from "express";
import { container } from "../container";

export const exportRouter = Router();

exportRouter.get("/:sermonId/:format", async (req, res, next) => {
  try {
    const { sermonId, format } = req.params;
    const title = `sermon-${sermonId}`;

    if (format === "markdown") {
      const md = await container.export.buildMarkdown(sermonId!);
      res.setHeader("Content-Type", "text/markdown");
      res.setHeader("Content-Disposition", `attachment; filename="${title}.md"`);
      res.send(md);
      return;
    }

    if (format === "docx") {
      const buf = await container.export.buildDocx(sermonId!);
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      );
      res.setHeader("Content-Disposition", `attachment; filename="${title}.docx"`);
      res.send(buf);
      return;
    }

    if (format === "pdf") {
      const buf = await container.export.buildPdf(sermonId!);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${title}.pdf"`);
      res.send(buf);
      return;
    }

    res.status(400).json({ error: "Invalid format. Use pdf, docx, or markdown" });
  } catch (e) {
    next(e);
  }
});