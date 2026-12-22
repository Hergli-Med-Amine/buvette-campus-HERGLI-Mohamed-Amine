const { computeTotal } = require('../../src/domain/pricing');

const sandwich = (quantity = 1) => ({ dishId: 1, type: 'plat', priceCents: 400, quantity });
const pizza = (quantity = 1) => ({ dishId: 2, type: 'plat', priceCents: 650, quantity });
const coffee = (quantity = 1) => ({ dishId: 4, type: 'boisson', priceCents: 150, quantity });

describe('computeTotal (RG-05 formule café, RG-06 code promo)', () => {
  test('RG-05 : sans café, aucune réduction', () => {
    expect(computeTotal({ lines: [sandwich(2)], promoApplied: false }).total).toBe(800);
  });

  test('RG-05 : un plat et un café, le café est offert', () => {
    const result = computeTotal({ lines: [sandwich(), coffee()], promoApplied: false });
    expect(result.coffeeDiscount).toBe(150);
    expect(result.total).toBe(400);
  });

  test('RG-05 : un plat et deux cafés, seul le premier café est offert', () => {
    const result = computeTotal({ lines: [sandwich(), coffee(2)], promoApplied: false });
    expect(result.coffeeDiscount).toBe(150);
    expect(result.total).toBe(550);
  });

  test('RG-05 : des cafés sans plat sont tous payés', () => {
    expect(computeTotal({ lines: [coffee(2)], promoApplied: false }).total).toBe(300);
  });

  test('RG-06 : 10 % de réduction appliqués après la formule café (pizza + café = 5.85)', () => {
    const result = computeTotal({ lines: [pizza(), coffee()], promoApplied: true });
    expect(result.promoDiscount).toBe(65);
    expect(result.total).toBe(585);
  });

  test('RG-06 : sans code promo, pas de réduction', () => {
    const result = computeTotal({ lines: [pizza()], promoApplied: false });
    expect(result.promoDiscount).toBe(0);
    expect(result.total).toBe(650);
  });
});
