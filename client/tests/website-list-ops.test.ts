import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Entity } from '../../contracts/website-content.ts';
import { duplicateEntity, filterEntities, isUntranslated, moveToEdge, setVisibility, uniqueId } from '../src/modules/website/list-ops.ts';

const t = (vi: string, en: string) => ({ vi, en });
const item = (id: string, over: Partial<Entity> = {}): Entity => ({ id, title: t(`Tiêu đề ${id}`, `Title ${id}`), description: t('Mô tả', 'Desc'), ...over });
const ID_RULE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;

test('filterEntities: từ khóa, ẩn/hiện và thiếu bản dịch, giữ thứ tự', () => {
  const items = [item('a'), item('b', { visible: false }), item('c', { description: t('Mô tả', '') })];
  assert.deepEqual(filterEntities(items, '', 'all').map(x => x.id), ['a', 'b', 'c']);
  assert.deepEqual(filterEntities(items, '', 'visible').map(x => x.id), ['a', 'c']);
  assert.deepEqual(filterEntities(items, '', 'hidden').map(x => x.id), ['b']);
  assert.deepEqual(filterEntities(items, '', 'untranslated').map(x => x.id), ['c']);
  assert.deepEqual(filterEntities(items, ' tiêu đề B ', 'all').map(x => x.id), ['b']);
  assert.equal(isUntranslated(item('x')), false);
});

test('moveToEdge: lên đầu / xuống cuối, id lạ giữ nguyên', () => {
  const items = [item('a'), item('b'), item('c')];
  assert.deepEqual(moveToEdge(items, 'c', 'top').map(x => x.id), ['c', 'a', 'b']);
  assert.deepEqual(moveToEdge(items, 'a', 'bottom').map(x => x.id), ['b', 'c', 'a']);
  assert.equal(moveToEdge(items, 'zzz', 'top'), items);
});

test('setVisibility: chỉ đổi id được chọn, không sửa mảng gốc', () => {
  const items = [item('a'), item('b', { visible: false })];
  const next = setVisibility(items, new Set(['a', 'b']), false);
  assert.deepEqual(next.map(x => x.visible), [false, false]);
  assert.equal(items[0].visible, undefined);
  assert.deepEqual(setVisibility(items, new Set(['b']), true).map(x => x.visible), [undefined, true]);
});

test('uniqueId: tránh trùng và luôn khớp quy tắc id của server', () => {
  assert.equal(uniqueId('abc', new Set()), 'abc-copy');
  assert.equal(uniqueId('abc', new Set(['abc-copy'])), 'abc-copy2');
  const long = 'x'.repeat(80);
  const taken = new Set<string>();
  for (let i = 0; i < 12; i++) { const id = uniqueId(long, taken); assert.match(id, ID_RULE); taken.add(id); }
  assert.equal(taken.size, 12);
});

test('duplicateEntity: id mới, hậu tố tiêu đề, ẩn, bỏ userId/labId, không đụng bản gốc', () => {
  const member = { ...item('m1'), userId: 7, labId: 3, role: 'Core Member', scholarProfile: { url: 'u' } };
  const copy = duplicateEntity(member, new Set(['m1']));
  assert.equal(copy.id, 'm1-copy');
  assert.deepEqual(copy.title, t('Tiêu đề m1 (bản sao)', 'Title m1 (copy)'));
  assert.equal(copy.visible, false);
  assert.equal('userId' in copy, false);
  assert.equal('labId' in copy, false);
  assert.deepEqual(copy.scholarProfile, { url: 'u' });
  assert.notEqual(copy.scholarProfile, member.scholarProfile);
  assert.equal(member.userId, 7);
});
