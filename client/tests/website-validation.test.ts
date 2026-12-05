import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { WebsiteContent } from '../../contracts/website-content.ts';
import { checkWebsiteContent, isAcceptableUrl } from '../src/modules/website/validation.ts';

const dumpUrl = new URL('../../tmp/website-prod-utf8.json', import.meta.url);

test('URL: chấp nhận http(s), mailto, đường dẫn tương đối, neo và rỗng; từ chối chuỗi lạ', () => {
  for (const ok of ['', 'https://example.org/a?b=1', 'http://x.vn', 'mailto:a@b.co', '/vi/people', '#top']) assert.equal(isAcceptableUrl(ok), true, ok);
  for (const bad of ['javascript:alert(1)', 'example.org', 'ftp://x', 'https://a b']) assert.equal(isAcceptableUrl(bad), false, bad);
});

test('checkWebsiteContent: báo thiếu tiêu đề/mô tả theo ngôn ngữ, email/URL sai và đếm mục ẩn', () => {
  const text = (vi: string, en: string) => ({ vi, en });
  const content = {
    profile: {}, copy: {}, media: {},
    contentLibrary: [
      { id: 'a', title: text('Có tiêu đề', ''), linkUrl: 'abc', visible: false },
      { id: 'b', title: text('Ok', 'Ok'), linkUrl: '/x' },
    ],
    data: { research: [], publications: [], projects: [], news: [], members: [
      { id: 'm1', title: text('An', 'An'), description: text('', ''), email: 'sai-email', visible: true },
      { id: 'm2', title: text('Bình', 'Binh'), description: text('Mô tả', 'Desc'), email: 'binh@example.org', visible: false },
    ] },
  } as unknown as WebsiteContent;
  const report = checkWebsiteContent(content);
  assert.equal(report.hidden, 2);
  const codes = report.issues.map(issue => `${issue.code}:${issue.id}`).sort();
  assert.deepEqual(codes, ['invalidEmail:m1', 'invalidUrl:a', 'missingDescription:m1', 'missingTitle:a']);
  assert.deepEqual(report.issues.find(issue => issue.code === 'missingTitle')?.languages, ['en']);
  assert.deepEqual(report.issues.find(issue => issue.code === 'missingDescription')?.languages, ['vi', 'en']);
});

test('prod dump: 11 tiêu đề thư viện thiếu tiếng Anh, 9 thành viên thiếu mô tả', { skip: !existsSync(dumpUrl) }, () => {
  const draft = (JSON.parse(readFileSync(dumpUrl, 'utf8')) as { draft: WebsiteContent }).draft;
  const report = checkWebsiteContent(draft);
  const libraryTitles = report.issues.filter(issue => issue.code === 'missingTitle' && issue.target.kind === 'library');
  assert.equal(libraryTitles.length, 11);
  assert.ok(libraryTitles.every(issue => issue.languages?.join() === 'en'));
  assert.equal(report.issues.filter(issue => issue.code === 'missingDescription' && issue.target.kind === 'collection').length, 9);
  assert.equal(report.issues.filter(issue => issue.code === 'invalidEmail').length, 0);
});
