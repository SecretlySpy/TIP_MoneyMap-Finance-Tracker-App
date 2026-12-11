import test from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown } from "./build-readme-page.mjs";

test("renderMarkdown converts GFM pipe tables into semantic HTML tables", () => {
  const md = [
    "## Status",
    "",
    "| Area | State |",
    "|---|---|",
    "| Core | **Done** |",
    "| Docs | `Aligned` |",
  ].join("\n");

  const html = renderMarkdown(md, null);
  assert.match(html, /<table>/);
  assert.match(html, /<thead>/);
  assert.match(html, /<th>Area<\/th><th>State<\/th>/);
  assert.match(html, /<tbody>/);
  assert.match(html, /<td>Core<\/td><td><strong>Done<\/strong><\/td>/);
  assert.match(html, /<td>Docs<\/td><td><code>Aligned<\/code><\/td>/);
  assert.match(html, /<\/table>/);
});

test("renderMarkdown preserves escaped pipes and pipes inside inline code in tables", () => {
  const md = [
    "| Pattern | Example |",
    "|---|---|",
    "| `a|b` | Escaped \\| pipe |",
  ].join("\n");

  const html = renderMarkdown(md, null);
  assert.match(html, /<td><code>a\|b<\/code><\/td><td>Escaped \| pipe<\/td>/);
});
