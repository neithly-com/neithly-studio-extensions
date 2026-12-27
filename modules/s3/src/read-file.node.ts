import { field, node } from "@neithly-com/sdk";

import type { S3Settings } from "./address";
import { filePath } from "./file-path";
import { read } from "./store";

export default node(
  "Read a file",
  {
    description: "Reads a text file of the bucket; found is false when there is none.",
    category: "fichiers",
    icon: "file-text",
    input: { path: field("Path", filePath) },
  },
  async ({ input, settings }) => {
    const bytes = await read(settings as S3Settings, input.path);
    if (bytes === null) return { found: false, content: "" };
    try {
      // Refused rather than altered: what is not text would come back as other characters.
      return { found: true, content: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
    } catch {
      throw new Error("This file is not a text file");
    }
  },
);
