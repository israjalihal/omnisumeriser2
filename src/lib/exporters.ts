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

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br/>");
}

export async function exportPdf(n: Note) {
  // Render via HTML so any Unicode (Hindi, Kannada, accents, emoji) prints correctly.
  const container = document.createElement("div");
  container.style.cssText = `
    position: fixed; left: -10000px; top: 0;
    width: 794px; padding: 48px;
    background: #ffffff; color: #111111;
    font-family: 'Inter', 'Segoe UI', 'Noto Sans', 'Noto Sans Devanagari', 'Noto Sans Kannada', system-ui, sans-serif;
    font-size: 14px; line-height: 1.55;
  `;
  container.innerHTML = `
    <h1 style="font-size:28px;margin:0 0 4px;font-family:Georgia,'Times New Roman',serif;">${escapeHtml(n.title)}</h1>
    <div style="color:#666;font-size:12px;margin-bottom:20px;">
      ${escapeHtml(n.category)} · ${escapeHtml(n.language ?? "")} · ${escapeHtml(new Date(n.created_at).toLocaleString())}
    </div>
    <h2 style="font-size:16px;margin:18px 0 6px;">TL;DR</h2>
    <div>${escapeHtml(n.summary_short || "")}</div>
    <h2 style="font-size:16px;margin:18px 0 6px;">Summary</h2>
    <div>${escapeHtml(n.summary_medium || "")}</div>
    <h2 style="font-size:16px;margin:18px 0 6px;">Key points</h2>
    <ul style="padding-left:20px;margin:0;">
      ${(n.key_points || []).map((p) => `<li>${escapeHtml(p)}</li>`).join("")}
    </ul>
    <h2 style="font-size:16px;margin:18px 0 6px;">Keywords</h2>
    <div>${escapeHtml((n.keywords || []).join(", "))}</div>
    <h2 style="font-size:16px;margin:18px 0 6px;">Detailed summary</h2>
    <div>${escapeHtml(n.summary_long || "")}</div>
    <h2 style="font-size:16px;margin:18px 0 6px;">Transcript</h2>
    <div style="font-size:12px;color:#222;">${escapeHtml(n.transcript || "")}</div>
  `;
  document.body.appendChild(container);

  try {
    const canvas = await html2canvas(container, {
      backgroundColor: "#ffffff",
      scale: 2,
      useCORS: true,
    });
    const pdf = new jsPDF({ unit: "pt", format: "a4" });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgWidth = pageWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    // Slice the tall canvas into A4 pages
    const pageCanvasHeight = (canvas.width * pageHeight) / pageWidth;
    let renderedHeight = 0;
    let pageIndex = 0;
    while (renderedHeight < canvas.height) {
      const sliceHeight = Math.min(pageCanvasHeight, canvas.height - renderedHeight);
      const sliceCanvas = document.createElement("canvas");
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = sliceHeight;
      const ctx = sliceCanvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(
        canvas,
        0,
        renderedHeight,
        canvas.width,
        sliceHeight,
        0,
        0,
        canvas.width,
        sliceHeight,
      );
      const img = sliceCanvas.toDataURL("image/jpeg", 0.92);
      if (pageIndex > 0) pdf.addPage();
      pdf.addImage(img, "JPEG", 0, 0, imgWidth, (sliceHeight * imgWidth) / canvas.width);
      renderedHeight += sliceHeight;
      pageIndex++;
    }

    pdf.save(`${n.title}.pdf`);
  } finally {
    document.body.removeChild(container);
  }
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
