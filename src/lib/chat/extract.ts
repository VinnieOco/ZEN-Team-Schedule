import { isDocxFile, isLegacyDocFile, isPdfFile } from "@/lib/chat/knowledge-files";

export {
  isLegacyWordName,
  isMeetingNotesFile,
  isSupportedKnowledgeFile,
  knowledgeDocumentTitle,
} from "@/lib/chat/knowledge-files";

export async function extractKnowledgeText(file: {
  name: string;
  type: string;
  bytes: Uint8Array;
}): Promise<string> {
  if (isPdfFile(file)) {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(file.bytes);
    const { text } = await extractText(pdf, { mergePages: true });
    return Array.isArray(text) ? text.join("\n\n") : text;
  }
  if (isDocxFile(file)) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer: Buffer.from(file.bytes) });
    return result.value;
  }
  if (isLegacyDocFile(file)) {
    const imported = (await import("word-extractor")) as {
      default?: new () => { extract: (source: Buffer) => Promise<{ getBody: () => string }> };
    };
    const WordExtractor = imported.default;
    if (!WordExtractor) throw new Error("Could not read this Word file.");
    const document = await new WordExtractor().extract(Buffer.from(file.bytes));
    return document.getBody();
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(file.bytes);
}
