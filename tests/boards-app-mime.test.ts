import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  isAttachmentDisposition,
  isRenderableDocumentType,
  staticContentType,
} from "../apps/web/static-types.ts";

const publicBoards = path.resolve(fileURLToPath(new URL("../apps/web/public/boards-app", import.meta.url)));

test("HTML workspace pages are text/html, not a downloadable binary type", () => {
  for (const name of ["index.html", "boards.html", "actors.html", "journal.html", "INDEX.HTML"]) {
    const type = staticContentType(name);
    assert.equal(type.split(";")[0]!.trim(), "text/html", name);
    assert.ok(isRenderableDocumentType(type), name);
    assert.notEqual(type, "application/octet-stream", name);
  }
  assert.equal(staticContentType("assets/workspace.js").startsWith("text/javascript"), true);
  assert.equal(staticContentType("assets/workspace.css").startsWith("text/css"), true);
  assert.equal(staticContentType("data/manifest.json").startsWith("application/json"), true);
  assert.equal(staticContentType("exports/catalog.csv").startsWith("text/csv"), true);
});

test("the shipped workspace HTML files would be rendered, not attached", () => {
  const html = readdirSync(publicBoards).filter((name) => name.endsWith(".html"));
  assert.ok(html.includes("index.html"));
  assert.ok(html.includes("boards.html"));
  assert.ok(html.includes("actors.html"));
  assert.ok(html.includes("journal.html"));
  for (const name of html) {
    assert.ok(isRenderableDocumentType(staticContentType(path.join(publicBoards, name))), name);
  }
  assert.equal(isAttachmentDisposition(null), false);
  assert.equal(isAttachmentDisposition("inline"), false);
  assert.equal(isAttachmentDisposition("attachment"), true);
  assert.equal(isAttachmentDisposition("attachment; filename=boards.html"), true);
});
