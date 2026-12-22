const { formatAmount, receiptText } = require('../../src/domain/format');

describe('formatAmount', () => {
  test('affiche le montant en TND avec 2 décimales', () => {
    expect(formatAmount(585)).toBe('5.85');
    expect(formatAmount(500)).toBe('5.00');
    expect(formatAmount(0)).toBe('0.00');
  });
});

describe('receiptText (RG-08 reçu)', () => {
  test('RG-08 : contient le total payé et le solde restant', () => {
    const text = receiptText({ totalCents: 585, balanceCents: 1415 });
    expect(text).toContain('Total payé : 5.85 TND');
    expect(text).toContain('14.15');
    expect(text).not.toContain('Solde faible');
  });

  test('RG-08 : mention « Solde faible » si le solde restant est inférieur à 5 TND', () => {
    expect(receiptText({ totalCents: 400, balanceCents: 499 })).toContain('Solde faible');
  });

  test('RG-08 : pas de « Solde faible » pour un solde restant de exactement 5 TND', () => {
    expect(receiptText({ totalCents: 400, balanceCents: 500 })).not.toContain('Solde faible');
  });
});
