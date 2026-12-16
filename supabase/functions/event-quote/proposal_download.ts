export function proposalDownloadHeader(
  customerName: string | null,
  publicCode: string,
  version: number,
): string {
  const cleanName = (customerName ?? "").normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N} .'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const name = Array.from(cleanName).slice(0, 80).join("").trim();
  const code = publicCode.replace(/[^a-z0-9-]/gi, "");
  const filename = ["Proposta", name, code, `v${version}`]
    .filter(Boolean).join(" - ") + ".pdf";
  const ascii = filename.normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9 .'-]/gi, "-");
  const encoded = encodeURIComponent(filename).replaceAll("'", "%27");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
