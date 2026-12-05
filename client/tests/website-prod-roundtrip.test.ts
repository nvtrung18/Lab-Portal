import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { normalizeWebsitePages } from '../../contracts/website-pages.ts';
import type { WebsiteContent, WebsitePage } from '../../contracts/website-content.ts';

// Bản dump nội dung website prod (đã .gitignore). Không có file thì bỏ qua test, không làm hỏng CI.
const dumpUrl = new URL('../../tmp/website-prod-utf8.json', import.meta.url);
const templates = JSON.parse(readFileSync(new URL('../../contracts/website-demo-content.json', import.meta.url), 'utf8')).content.pages as WebsitePage[];

/** Liệt kê đường dẫn các trường khác nhau giữa hai giá trị JSON. */
export function diffPaths(before: unknown, after: unknown, path = '$', out: string[] = []): string[] {
  if (JSON.stringify(before) === JSON.stringify(after)) return out;
  const bothObjects = before && after && typeof before === 'object' && typeof after === 'object' && Array.isArray(before) === Array.isArray(after);
  if (!bothObjects) { out.push(path); return out; }
  const keys = new Set([...Object.keys(before as object), ...Object.keys(after as object)]);
  for (const key of keys) diffPaths((before as Record<string, unknown>)[key], (after as Record<string, unknown>)[key], `${path}.${key}`, out);
  return out;
}

test('prod dump: mô tả khác biệt giữa draft và withPages(draft)', { skip: !existsSync(dumpUrl) }, () => {
  const state = JSON.parse(readFileSync(dumpUrl, 'utf8')) as { draft: WebsiteContent; published: WebsiteContent };
  const normalized = normalizeWebsitePages(structuredClone(state.draft), templates);
  const changed = diffPaths(state.draft, normalized);
  console.log(`[roundtrip] số đường dẫn khác biệt: ${changed.length}`);
  for (const path of changed) console.log(`[roundtrip] ${path}`);
  // Chuẩn hóa lần hai không được đổi thêm gì (idempotent), nếu không mỗi lần lưu lại đổi dữ liệu.
  const twice = normalizeWebsitePages(structuredClone(normalized), templates);
  assert.deepEqual(diffPaths(normalized, twice), []);
});
