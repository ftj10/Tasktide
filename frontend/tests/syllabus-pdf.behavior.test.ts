import { describe, expect, it, vi } from "vitest";

import { extract } from "../src/app/syllabusExtraction";

function pdfWith(text: string): File {
  const stream = `BT /F1 18 Tf 50 700 Td (${text}) Tj ET`;
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${stream.length}>>stream\n${stream}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const start = body.length;
  body += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer<</Size 6/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
  return new File([body], "outline.pdf", { type: "application/pdf" });
}

describe("extract — a real PDF without the newest browser features", () => {
  it("reads the text", async () => {
    expect("toHex" in Uint8Array.prototype).toBe(false);
    expect("getOrInsertComputed" in Map.prototype).toBe(false);

    vi.stubGlobal("pdfjsWorker", await vi.importActual("pdfjs-dist/legacy/build/pdf.worker.mjs"));

    expect(await extract(pdfWith("Report due October 15, 2027"))).toBe("Report due October 15, 2027");

    const { GlobalWorkerOptions } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    expect(GlobalWorkerOptions.workerSrc).toContain("pdfjs-dist/legacy/build/pdf.worker.min.mjs");
  });
});
