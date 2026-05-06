import jsPDF from "jspdf";
import html2canvas from "html2canvas";
import {
  Document,
  Packer,
  Paragraph,
  HeadingLevel,
  TextRun,
} from "docx";
import type { Note } from "./notes";

function noteToText(n: Note): string {
  const lines: string[] = [];
  lines.push(n.title, "=".repeat(n.title.length), "");
  lines.push(`Category: ${n.category}    Language: ${n.language ?? "—"}`);
  lines.push(`Date: ${new Date(n.created_at).toLocaleString()}`, "");
  lines.push("TL;DR", "-----", n.summary_short || "", "");
  lines.push("Summary", "-------", n.summary_medium || "", "");
  if (n.key_points?.length) {
    lines.push("Key points", "----------");
    n.key_points.forEach((p) => lines.push(`• ${p}`));
    lines.push("");
  }
  if (n.keywords?.length) lines.push("Keywords: " + n.keywords.join(", "), "");
  lines.push("Detailed summary", "----------------", n.summary_long || "", "");
  lines.push("Transcript", "----------", n.transcript || "");
  return lines.join("\n");
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportTxt(n: Note) {
  downloadBlob(new Blob([noteToText(n)], { type: "text/plain" }), `${n.title}.txt`);
}

export async function exportDocx(n: Note) {
  const para = (text: string, opts: any = {}) =>
    new Paragraph({ children: [new TextRun({ text, ...opts })], spacing: { after: 120 } });

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.TITLE,
            children: [new TextRun({ text: n.title, bold: true })],
          }),
          para(`${n.category} · ${n.language ?? ""} · ${new Date(n.created_at).toLocaleString()}`),
          new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("TL;DR")] }),
          para(n.summary_short || ""),
          new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Summary")] }),
          para(n.summary_medium || ""),
          new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Key points")] }),
          ...(n.key_points || []).map(
            (p) => new Paragraph({ text: p, bullet: { level: 0 } })
          ),
          new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Keywords")] }),
          para((n.keywords || []).join(", ")),
          new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Detailed summary")] }),
          ...(n.summary_long || "").split("\n").map((l) => para(l)),
          new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Transcript")] }),
          ...(n.transcript || "").split("\n").map((l) => para(l)),
        ],
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `${n.title}.docx`);
}

export function exportPdf(n: Note) {
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 40;
  const width = pdf.internal.pageSize.getWidth() - margin * 2;
  let y = margin;

  const addText = (text: string, size = 11, bold = false, gap = 6) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(text, width);
    for (const line of lines) {
      if (y > pdf.internal.pageSize.getHeight() - margin) {
        pdf.addPage();
        y = margin;
      }
      pdf.text(line, margin, y);
      y += size + 2;
    }
    y += gap;
  };

  addText(n.title, 22, true, 12);
  addText(
    `${n.category} · ${n.language ?? ""} · ${new Date(n.created_at).toLocaleString()}`,
    9,
    false,
    14
  );
  addText("TL;DR", 13, true);
  addText(n.summary_short || "", 11, false, 12);
  addText("Summary", 13, true);
  addText(n.summary_medium || "", 11, false, 12);
  addText("Key points", 13, true);
  (n.key_points || []).forEach((p) => addText("• " + p, 11));
  y += 6;
  addText("Keywords", 13, true);
  addText((n.keywords || []).join(", "), 11, false, 12);
  addText("Detailed summary", 13, true);
  addText(n.summary_long || "", 11, false, 12);
  addText("Transcript", 13, true);
  addText(n.transcript || "", 10);

  pdf.save(`${n.title}.pdf`);
}

export async function shareNote(n: Note) {
  const text = `${n.title}\n\n${n.summary_short || ""}\n\n${(n.key_points || [])
    .map((p) => `• ${p}`)
    .join("\n")}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: n.title, text });
      return;
    } catch {
      /* fall through */
    }
  }
  await navigator.clipboard.writeText(text);
}
