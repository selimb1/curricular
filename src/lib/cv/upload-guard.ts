export const MAX_CV_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export type SupportedCvMime =
  | "application/pdf"
  | "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export interface UploadValidationResult {
  ok: true;
  mimeType: SupportedCvMime;
  sanitizedFilename: string;
}

export interface UploadValidationError {
  ok: false;
  error: string;
}

/**
 * Magic-byte sniffing + size/extension validation for uploaded CV files.
 * Never trusts client-supplied Content-Type alone.
 */
export function validateCvUpload(
  buffer: Buffer,
  originalName: string
): UploadValidationResult | UploadValidationError {
  if (!buffer || buffer.length === 0) {
    return { ok: false, error: "Uploaded file is empty." };
  }
  if (buffer.length > MAX_CV_FILE_BYTES) {
    return {
      ok: false,
      error: "File exceeds the 5 MB limit. Please upload a smaller PDF or DOCX.",
    };
  }

  const lowerName = originalName.toLowerCase();
  const isPdfMagic =
    buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  const isZipMagic =
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;

  // DOCX files are ZIP archives containing word/document.xml
  const isDocxContent =
    isZipMagic &&
    (buffer.includes(Buffer.from("word/document.xml")) ||
      buffer.includes(Buffer.from("[Content_Types].xml")));

  let mimeType: SupportedCvMime | null = null;
  if (isPdfMagic && lowerName.endsWith(".pdf")) {
    mimeType = "application/pdf";
  } else if (isDocxContent && lowerName.endsWith(".docx")) {
    mimeType =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  } else if (isPdfMagic) {
    mimeType = "application/pdf";
  } else if (isDocxContent) {
    mimeType =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }

  if (!mimeType) {
    return {
      ok: false,
      error:
        "Unsupported or corrupted file. Please upload a valid PDF or DOCX resume (legacy .doc is not supported).",
    };
  }

  const base = originalName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  const sanitizedFilename = base || (mimeType === "application/pdf" ? "resume.pdf" : "resume.docx");

  return {
    ok: true,
    mimeType,
    sanitizedFilename,
  };
}
