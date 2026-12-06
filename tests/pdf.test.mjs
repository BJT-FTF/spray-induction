import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createDraft, DEFAULT_COMPANY } from "../docs/model.mjs";
import { buildPdf, pdfName } from "../docs/pdf.mjs";

const require = createRequire(import.meta.url);
const { jsPDF } = require("../docs/vendor/jspdf.umd.min.js");

function record() {
  const draft = createDraft();
  draft.job.date = "2026-12-07";
  draft.job.location = "North Orchard";
  draft.inductees = ["Ava Example", "Bo Example", "Cleo Example"].map((name, index) => ({
    name, ticks: [index === 1], signature: null,
  }));
  draft.completedAt = "2026-12-07T04:20:00.000Z";
  return draft;
}

test("each inductee gets a separate A4 page with the shared job and their own name", () => {
  const draft = record();
  const pdf = buildPdf(draft, jsPDF);
  const contents = pdf.output();
  assert.equal(pdf.getNumberOfPages(), 3);
  assert.ok(Math.abs(pdf.internal.pageSize.getHeight() - 297) < 0.05);
  assert.equal((contents.match(/North Orchard/g) || []).length, 3);
  for (const name of draft.inductees.map((person) => person.name)) {
    const ownPages = pdf.internal.pages.slice(1).filter((page) => page.join("\n").includes(name));
    assert.equal(ownPages.length, 1);
  }
  assert.equal(pdfName(draft), "Induction_2026-12-07_North_Orchard_Ava_Example_Bo_Example_Cleo_Example.pdf");
});

test("a long row flows to another page without dropping its final words", () => {
  const draft = record();
  draft.inductees.length = 1;
  draft.products[0].product = "Field product";
  draft.products[0].safety = "Long briefing text ".repeat(180) + "Last safety sentence.";
  const pdf = buildPdf(draft, jsPDF);
  assert.ok(pdf.getNumberOfPages() > 1);
  assert.match(pdf.output(), /Last safety sentence/);
});

test("a completed record uses its saved company in the PDF title and footer", () => {
  const draft = record();
  draft.companyName = "Orchard Air Services";
  const custom = buildPdf(draft, jsPDF).output();
  assert.match(custom, /Orchard Air Services Chemical Operations Induction Record/);
  assert.match(custom, /Orchard Air Services.*Induction .*Completed/);
  assert.doesNotMatch(custom, /Future Drone tech/);

  draft.companyName = DEFAULT_COMPANY;
  assert.ok(buildPdf(draft, jsPDF).output().includes("Fly the Farm Chemical Operations Induction Record"));

  const legacy = buildPdf(record(), jsPDF).output();
  assert.match(legacy, /Future Drone tech Chemical Operations Induction Record/);
});
