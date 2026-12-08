const PDF = new Set(["application/pdf"]);
const DOCX = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const DOC = new Set(["application/msword"]);
const TEXT = new Set(["text/plain", "text/markdown"]);

export function isLegacyWordName(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith(".doc") && !lower.endsWith(".docx");
}

/** Title stored for a file, keeping folder names when a directory was uploaded. */
export function knowledgeDocumentTitle(name: string, relativePath?: string): string {
  const source = (relativePath || name).replace(/\\/g, "/");
  const withoutExtension = source.replace(/\.[^.\/]+$/, "");
  const parts = withoutExtension
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part && part !== "." && part !== "..");
  return parts.join(" / ").slice(0, 180) || "Untitled";
}

/** PDF and Word files (.doc and .docx) stored as a project's client meeting notes. */
export function isMeetingNotesFile(file: { name: string; type: string }): boolean {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || PDF.has(file.type)) return true;
  if (name.endsWith(".docx") || DOCX.has(file.type)) return true;
  if (isLegacyWordName(name) || DOC.has(file.type)) return true;
  return false;
}

export function isSupportedKnowledgeFile(file: { name: string; type: string }): boolean {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || PDF.has(file.type)) return true;
  if (name.endsWith(".docx") || DOCX.has(file.type)) return true;
  if (name.endsWith(".txt") || name.endsWith(".md") || TEXT.has(file.type)) return true;
  return false;
}

export function isPdfFile(file: { name: string; type: string }): boolean {
  return file.name.toLowerCase().endsWith(".pdf") || PDF.has(file.type);
}

export function isDocxFile(file: { name: string; type: string }): boolean {
  return file.name.toLowerCase().endsWith(".docx") || DOCX.has(file.type);
}

export function isLegacyDocFile(file: { name: string; type: string }): boolean {
  return isLegacyWordName(file.name) || DOC.has(file.type);
}
