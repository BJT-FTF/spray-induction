import { activeItems, clean, displayDate } from "./model.mjs";

const LEFT = 12;
const WIDTH = 186;
const BOTTOM = 279;
const LINE_HEIGHT = 4.05;
const PAD = 2.1;
const GREEN = "#1d3a2a";
const CHEMICAL_LABELS = ["Product name / APVMA approval #", "Safety briefing", "Exposure treatment"];
const ITEM_LABELS = ["Induction Items", "Inductor", "Inductee"];
const NEEDS_FALLBACK = /[^\x20-\x7e\u00a0-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013-\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]/;

export function pdfName(record) {
  function part(value, fallback) {
    return clean(value).replace(/[\\/:*?"<>|\x00-\x1f]/g, "-").replace(/\s+/g, "_").slice(0, 105) || fallback;
  }
  return `Induction_${record.job.date}_${part(record.job.location, "Site")}_${part(
    record.inductees.map((person) => clean(person.name)).join(" "), "Inductee",
  )}.pdf`;
}

export function buildPdf(record, PDF = globalThis.jspdf.jsPDF) {
  const doc = new PDF({ orientation: "portrait", unit: "mm", format: "a4" });
  // Older records predate editable company names and used the original branding.
  const company = clean(record.companyName) || "Future Drone tech";
  const title = `${company} Chemical Operations Induction Record`;
  doc.setProperties({ title, author: company, subject: "Site induction" });
  const completed = new Date(record.completedAt).toLocaleString("en-AU", { dateStyle: "short", timeStyle: "short" });
  let y = 0;
  let pageCount = 0;
  let inductee;
  let textCanvas;

  function textStyle(size, bold = false, color = "#1b2a21") {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(color);
  }

  function drawText(line, x, baseline, maxWidth, bold = false, color = "#1b2a21") {
    if (!NEEDS_FALLBACK.test(line) || typeof document === "undefined") {
      doc.text(line, x, baseline);
      return;
    }
    // Base PDF fonts use WinAnsi. The device font fallback preserves other scripts.
    textCanvas ??= document.createElement("canvas");
    const context = textCanvas.getContext("2d");
    const pixelsPerMm = 8;
    const fontPx = doc.getFontSize() * 25.4 / 72 * pixelsPerMm;
    const font = `${bold ? "700" : "400"} ${fontPx}px system-ui, sans-serif`;
    context.font = font;
    const metrics = context.measureText(line);
    const left = Math.max(0, Math.ceil(metrics.actualBoundingBoxLeft || 0)) + 2;
    const right = Math.max(metrics.width, metrics.actualBoundingBoxRight || 0);
    const ascent = Math.max(Math.ceil(metrics.actualBoundingBoxAscent || 0), Math.ceil(fontPx)) + 1;
    const descent = Math.max(Math.ceil(metrics.actualBoundingBoxDescent || 0), 4) + 1;
    textCanvas.width = Math.ceil(left + right) + 2;
    textCanvas.height = ascent + descent;
    context.font = font;
    context.fillStyle = color;
    context.fillText(line, left, ascent);
    const width = Math.min(maxWidth, textCanvas.width / pixelsPerMm);
    doc.addImage(textCanvas.toDataURL("image/png"), "PNG", x, baseline - ascent / pixelsPerMm,
      width, textCanvas.height / pixelsPerMm);
  }

  function page(continuation = false) {
    if (pageCount++) doc.addPage();
    textStyle(14, true, GREEN);
    const titleLines = doc.splitTextToSize(title, WIDTH);
    titleLines.forEach((line, index) => drawText(line, LEFT, 15 + index * 5.5, WIDTH, true, GREEN));
    y = 20 + (titleLines.length - 1) * 5.5;
    if (continuation) {
      textStyle(8.5, true, GREEN);
      const name = clean(inductee.name);
      const lines = doc.splitTextToSize(`${name} · continued`, WIDTH);
      drawText(lines[0], LEFT, y, WIDTH, true, GREEN);
      y += 3.5;
    }
    doc.setDrawColor(GREEN);
    doc.setLineWidth(0.25);
    doc.line(LEFT, 283.8, LEFT + WIDTH, 283.8);
    textStyle(7.6, false, GREEN);
    const footer = `${company}  ·  Induction ${record.id}  ·  Completed ${completed}`;
    let footerLines = doc.splitTextToSize(footer, WIDTH);
    if (footerLines.length > 2) {
      textStyle(7.6 * WIDTH / doc.getTextWidth(footer), false, GREEN);
      footerLines = [footer];
    }
    footerLines.forEach((line, index) => drawText(line, LEFT, 288 + index * 3.7, WIDTH, false, GREEN));
  }

  function rectangle(x, width, height, fill) {
    doc.setDrawColor("#64746b");
    doc.setLineWidth(0.2);
    if (fill) {
      doc.setFillColor(fill);
      doc.rect(x, y, width, height, "FD");
    } else {
      doc.rect(x, y, width, height);
    }
  }

  function drawTick(x, width, height) {
    const midpointX = x + width / 2;
    const midpointY = y + height / 2;
    doc.setDrawColor(GREEN);
    doc.setLineWidth(0.65);
    doc.line(midpointX - 2.4, midpointY + 0.15, midpointX - 0.55, midpointY + 1.95);
    doc.line(midpointX - 0.55, midpointY + 1.95, midpointX + 2.8, midpointY - 1.95);
  }

  function drawSignature(png, x, width, height) {
    const image = doc.getImageProperties(png);
    const scale = Math.min((width - 2 * PAD) / image.width, (height - 2 * PAD) / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    doc.addImage(png, "PNG", x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight);
  }

  function row(cells, { minHeight = 7.4, fill, header = false, continuation } = {}) {
    const wrapped = cells.map((cell) => {
      textStyle(8.6, header || cell.bold);
      return cell.text ? doc.splitTextToSize(cell.text, cell.width - 2 * PAD) : [];
    });
    const totalLines = Math.max(1, ...wrapped.map((lines) => lines.length));
    const rowHeight = Math.max(minHeight, totalLines * LINE_HEIGHT + 2 * PAD);
    const isSignature = cells.some((cell) => cell.png);
    function nextPage() {
      page(true);
      if (continuation) continuation();
    }
    if (y + rowHeight > BOTTOM && (rowHeight < 235 || isSignature || BOTTOM - y < 19)) nextPage();

    for (let start = 0; start < totalLines;) {
      const capacity = Math.max(1, Math.floor((BOTTOM - y - 2 * PAD) / LINE_HEIGHT));
      const count = Math.min(totalLines - start, capacity);
      const height = Math.max(minHeight, count * LINE_HEIGHT + 2 * PAD);
      let x = LEFT;
      cells.forEach((cell, index) => {
        rectangle(x, cell.width, height, fill || (cell.bold ? "#eef3eb" : undefined));
        const lines = wrapped[index].slice(start, start + count);
        const bold = header || cell.bold;
        const color = fill === GREEN ? "#ffffff" : "#1b2a21";
        textStyle(8.6, bold, color);
        lines.forEach((line, offset) => drawText(line, x + PAD, y + PAD + 2.65 + offset * LINE_HEIGHT,
          cell.width - 2 * PAD, bold, color));
        if (cell.tick && start === 0) drawTick(x, cell.width, height);
        if (cell.png && start === 0) drawSignature(cell.png, x, cell.width, height);
        x += cell.width;
      });
      y += height;
      start += count;
      if (start < totalLines) nextPage();
    }
  }

  const cell = (width, text, bold = false) => ({ width, text: clean(text), bold });
  const band = (label) => row([cell(WIDTH, label, true)], { fill: GREEN, minHeight: 8 });
  const columnHeaders = (widths, names) => row(
    names.map((name, index) => cell(widths[index], name, true)), { header: true, fill: "#e2ebde" },
  );
  const { job, client, pic, chem, inductor } = record;
  const chemicalWidths = [56, 65, 65];
  const itemWidths = [134, 26, 26];
  const chemicalHeader = () => {
    band("Chemical Details Briefing");
    columnHeaders(chemicalWidths, CHEMICAL_LABELS);
  };
  const itemHeader = () => {
    row(ITEM_LABELS.map((label, index) => cell(itemWidths[index], label, true)), { fill: GREEN, minHeight: 8 });
  };

  function fit(height) {
    if (y + height > BOTTOM) page(true);
  }

  for (const participant of record.inductees) {
    inductee = participant;
    page();
    row([cell(30, "Job Number", true), cell(66, job.number), cell(24, "Date", true), cell(66, displayDate(job.date))]);
    row([cell(60, "Primary Client Contact for Emergency Situation", true), cell(76, client.name), cell(50, client.phone)]);
    for (const [label, crew] of [["PIC", pic], ["Chemical Operator", chem]]) {
      row([cell(30, label, true), cell(44, crew.name), cell(27, "Contact Details", true),
        cell(34, crew.phone), cell(51, crew.email)]);
    }
    row([cell(30, "Inductee", true), cell(66, inductee.name), cell(24, "Inductor", true), cell(66, inductor.name)]);
    row([cell(30, "Location", true), cell(84, job.location), cell(37, "UHF CHANNEL", true), cell(35, job.uhf)]);
    fit(31);
    chemicalHeader();
    for (const product of record.products.filter((entry) => Object.values(entry).some(clean))) {
      row([cell(56, product.product), cell(65, product.safety), cell(65, product.exposure)], { continuation: chemicalHeader });
    }
    fit(26);
    itemHeader();
    for (const { text, index } of activeItems(record)) {
      row([cell(134, text), { width: 26, tick: inductor.ticks[index] }, { width: 26, tick: inductee.ticks[index] }],
        { continuation: itemHeader });
    }
    fit(16);
    band("COMMENTS");
    row([cell(WIDTH, record.comments)], { minHeight: 10, continuation: () => band("COMMENTS · continued") });
    fit(44);
    for (const [label, person] of [["Inductee", inductee], ["Inductor", inductor]]) {
      row([cell(65, `Signed by ${label}: ${clean(person.name)}`, true),
        { width: 88, png: person.signature?.png }, cell(33, `Date: ${displayDate(person.signature?.date)}`)], { minHeight: 21 });
    }
  }
  return doc;
}

export function pdfFile(record) {
  return new File([buildPdf(record).output("blob")], pdfName(record), { type: "application/pdf" });
}

export function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function sharePdf(file) {
  if (!navigator.share || !navigator.canShare?.({ files: [file] })) {
    downloadFile(file);
    return Promise.resolve();
  }
  return navigator.share({ files: [file] }).catch((error) => {
    if (error.name !== "AbortError") downloadFile(file);
  });
}
