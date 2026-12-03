/** MIME types for files the production web process streams from the client build. */
import path from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".map": "application/json",
};

/** Content-Type for a built client file. Unknown extensions stay octet-stream. */
export function staticContentType(filename: string): string {
  return TYPES[path.extname(filename).toLowerCase()] ?? "application/octet-stream";
}

/**
 * HTML (and other documents the browser must render) must not be offered as attachments.
 * Combined with X-Content-Type-Options: nosniff, a wrong type such as application/octet-stream
 * makes the browser download the file instead of showing it in a page or iframe.
 */
export function isRenderableDocumentType(contentType: string | null | undefined): boolean {
  const type = (contentType ?? "").split(";")[0]!.trim().toLowerCase();
  return type === "text/html";
}

export function isAttachmentDisposition(contentDisposition: string | null | undefined): boolean {
  return /^\s*attachment(?:;|$)/i.test(contentDisposition ?? "");
}
