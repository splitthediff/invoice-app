import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineCents, fmt, sentence, totals, addDays, fmtDate, termsFor, pdfName } from '../js/money.js';

test('line amounts round to the cent', () => {
  assert.equal(lineCents({ qty: 17.5, rate: 1000 }), 1750000);
  assert.equal(lineCents({ qty: 1.25, rate: 333.33 }), 41666);
  assert.equal(lineCents({ qty: '0.5', rate: '975' }), 48750);
  assert.equal(lineCents({ qty: '', rate: 100 }), null);
  assert.equal(fmt(1750000), '17,500.00');
});

test('item sentences', () => {
  assert.equal(
    sentence({ item: 'Animation & Design Work', qty: 17.5, unit: 'day', rate: 1000 }),
    'Animation & Design Work @ 1,000.00 each/day for 17.5 days',
  );
  assert.equal(sentence({ item: 'Storyboards', qty: 1, unit: 'day', rate: 500 }), 'Storyboards @ 500.00 each/day for 1 day');
  assert.equal(sentence({ item: 'Stock footage', qty: 2, unit: '', rate: 250 }), 'Stock footage @ 250.00 for 2');
  assert.equal(sentence({ item: 'Misc', qty: '', rate: '' }), 'Misc');
  assert.equal(sentence({ item: '  ', qty: 1, rate: 1 }), '');
});

test('totals: sections, discount, tax, deposit', () => {
  const inv = {
    sections: [
      { title: 'Animation', items: [{ item: 'A', qty: 17.5, rate: 1000 }] },
      { title: 'Expenses', items: [{ item: 'B', qty: 2, rate: 250 }] },
    ],
    discount: '500',
    deposit: '1000',
  };
  const t = totals(inv, { taxRate: 5 });
  assert.deepEqual(t.sections.map((s) => s.cents), [1750000, 50000]);
  assert.equal(t.sub, 1800000);
  assert.equal(t.discount, 50000);
  assert.equal(t.tax, 87500);
  assert.equal(t.total, 1837500);
  assert.equal(t.balance, 1737500);

  const plain = totals({ sections: [{ title: 'A', items: [{ item: 'x', qty: 1, rate: 10 }] }] }, { taxRate: 0 });
  assert.equal(plain.tax, 0);
  assert.equal(plain.total, 1000);
  assert.equal(plain.balance, 1000);
});

test('dates and terms', () => {
  assert.equal(addDays('2026-05-05', 30), '2026-06-04');
  assert.equal(addDays('2026-12-15', 30), '2027-01-14');
  assert.equal(fmtDate('2026-05-05'), 'May 5, 2026');
  assert.equal(termsFor({ terms: '' }, { terms: 30 }), 30);
  assert.equal(termsFor({ terms: 15 }, { terms: 30 }), 15);
  assert.equal(pdfName({ job: 'Ocrevus Zunovo GFX', date: '2026-05-05', number: 1043 }), 'Ocrevus Zunovo GFX_20260505_invoice_1043');
});
