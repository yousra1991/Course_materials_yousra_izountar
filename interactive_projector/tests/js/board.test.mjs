// Board document tests: strokes, partial erasing, undo / redo, pages, save / load.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardModel, makeStroke, makeShape, makeText, eraseSegment, densify } from '../../app/js/boardmodel.js';

const line = (x0, y0, x1, y1, n = 50) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);

test('densify keeps points at most 3 units apart', () => {
  const d = densify([[0, 0], [30, 0]], 3);
  assert.equal(d.length, 11);
  assert.deepEqual(d[d.length - 1], [30, 0]);
});

test('erasing the middle of a line cuts it in two', () => {
  const s = makeStroke(line(100, 100, 500, 100), { width: 6 });
  const out = eraseSegment([s], [300, 60], [300, 140], 20);
  assert.equal(out.length, 2);
  const [a, b] = out;
  assert.ok(Math.max(...a.pts.map((p) => p[0])) < 280);
  assert.ok(Math.min(...b.pts.map((p) => p[0])) > 320);
  assert.equal(s.pts.length > 100, true, 'original untouched');
});

test('erasing away from objects changes nothing (same array)', () => {
  const objs = [makeStroke(line(100, 100, 500, 100))];
  assert.equal(eraseSegment(objs, [800, 800], [820, 800], 20), objs);
});

test('shapes and texts are erased whole', () => {
  const r = makeShape('rect', [100, 100], [300, 200]);
  const t = makeText(600, 400, [{ text: '12 + 7 = 19', color: '#000' }]);
  let out = eraseSegment([r, t], [300, 150], [305, 150], 10);
  assert.deepEqual(out.map((o) => o.type), ['text']);
  out = eraseSegment(out, [650, 380], [660, 380], 10);
  assert.equal(out.length, 0);
});

test('undo / redo of add, erase and clear', () => {
  const b = new BoardModel();
  b.add(makeStroke(line(100, 100, 500, 100)));
  b.add(makeStroke(line(100, 300, 500, 300)));
  assert.equal(b.page.objects.length, 2);
  b.eraseBegin();
  for (let x = 250; x <= 350; x += 10) b.eraseMove([x, 80], [x + 10, 320], 12);
  b.eraseEnd();
  assert.ok(b.page.objects.length >= 4, 'both lines cut');
  b.undo();
  assert.equal(b.page.objects.length, 2, 'one undo restores the whole eraser move');
  b.redo();
  assert.ok(b.page.objects.length >= 4);
  b.clearPage();
  assert.equal(b.page.objects.length, 0);
  b.undo();
  assert.ok(b.page.objects.length >= 4);
  b.undo();
  b.undo();
  b.undo();
  assert.equal(b.page.objects.length, 0);
  assert.equal(b.undo(), false);
});

test('pages: add, navigate, delete, undo goes back to the right page', () => {
  const b = new BoardModel();
  b.add(makeStroke(line(0, 0, 100, 100)));
  b.addPage();
  assert.equal(b.pages.length, 2);
  assert.equal(b.current, 1);
  b.add(makeStroke(line(0, 0, 50, 50)));
  b.prev();
  assert.equal(b.current, 0);
  b.undo(); // undoes the stroke of page 2 and shows page 2
  assert.equal(b.current, 1);
  assert.equal(b.page.objects.length, 0);
  b.deletePage();
  assert.equal(b.pages.length, 1);
  b.undo();
  assert.equal(b.pages.length, 2);
});

test('background change is undoable', () => {
  const b = new BoardModel();
  b.setBackground('seyes');
  assert.equal(b.page.bg.type, 'seyes');
  b.undo();
  assert.equal(b.page.bg.type, 'white');
});

test('save and load', () => {
  const b = new BoardModel();
  b.add(makeStroke(line(0, 0, 100, 100), { color: '#dc2626' }));
  b.addPage('grid');
  const data = JSON.parse(JSON.stringify(b.toJSON()));
  const c = new BoardModel();
  assert.ok(c.load(data));
  assert.equal(c.pages.length, 2);
  assert.equal(c.pages[0].objects[0].color, '#dc2626');
  assert.equal(c.pages[1].bg.type, 'grid');
  assert.equal(c.current, 1);
});
