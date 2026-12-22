const { createCafeService } = require('../../src/cafeteria/cafeService');
const { createFakeRepository, createFakeMailer } = require('./fakes');

const EMAIL = 'sara@test.tn';

function setup({ mailerFails = false } = {}) {
  const repository = createFakeRepository();
  const mailer = createFakeMailer({ fail: mailerFails });
  const service = createCafeService({ repository, mailer });
  return { repository, mailer, service };
}

// Crée directement une carte dans le faux dépôt (sans passer par la recharge).
async function givenCard(repository, balanceCents, promoUsed = false) {
  await repository.saveCard({ email: EMAIL, balanceCents, promoUsed });
}

describe('RG-01 E-mail', () => {
  test("RG-01 : l'e-mail est mis en minuscules (Sara@Test.tn = sara@test.tn)", async () => {
    const { service } = setup();
    await service.topUp({ email: 'Sara@Test.tn', amount: 10 });
    await expect(service.getCard({ email: EMAIL })).resolves.toEqual({ email: EMAIL, balance: 10 });
  });

  test('RG-01 : un e-mail sans @ est refusé (400)', async () => {
    const { service } = setup();
    await expect(service.getCard({ email: 'sara.test.tn' })).rejects.toMatchObject({ status: 400 });
  });

  test('RG-01 : consulter une carte inexistante est refusé (404)', async () => {
    const { service } = setup();
    await expect(service.getCard({ email: 'inconnu@test.tn' })).rejects.toMatchObject({ status: 404 });
  });
});

describe('RG-02 Recharge', () => {
  test('RG-02 : une recharge de 5 TND (minimum inclus) est acceptée', async () => {
    const { service } = setup();
    await expect(service.topUp({ email: EMAIL, amount: 5 })).resolves.toEqual({ email: EMAIL, balance: 5 });
  });

  test('RG-02 : une recharge de 20 TND (maximum inclus) est acceptée', async () => {
    const { service } = setup();
    await expect(service.topUp({ email: EMAIL, amount: 20 })).resolves.toEqual({ email: EMAIL, balance: 20 });
  });

  test.each([4, 21, 10.5, '10', undefined])('RG-02 : un montant invalide (%p) est refusé (400)', async (amount) => {
    const { service } = setup();
    await expect(service.topUp({ email: EMAIL, amount })).rejects.toMatchObject({ status: 400 });
  });

  test('RG-02 : un solde de exactement 50 TND est accepté', async () => {
    const { service } = setup();
    await service.topUp({ email: EMAIL, amount: 20 });
    await service.topUp({ email: EMAIL, amount: 20 });
    await expect(service.topUp({ email: EMAIL, amount: 10 })).resolves.toEqual({ email: EMAIL, balance: 50 });
  });

  test('RG-02 : une recharge qui dépasserait 50 TND est refusée (409) et le solde ne change pas', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 4500);
    await expect(service.topUp({ email: EMAIL, amount: 6 })).rejects.toMatchObject({ status: 409 });
    expect(repository.cards.get(EMAIL).balanceCents).toBe(4500);
  });
});

describe('RG-03 Commande', () => {
  test("RG-03 : la carte de l'étudiant doit exister (404)", async () => {
    const { service } = setup();
    const order = { email: 'inconnu@test.tn', items: [{ dishId: 1, quantity: 1 }] };
    await expect(service.placeOrder(order)).rejects.toMatchObject({ status: 404 });
  });

  test('RG-03 : une commande vide est refusée (400)', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 2000);
    await expect(service.placeOrder({ email: EMAIL, items: [] })).rejects.toMatchObject({ status: 400 });
  });

  test('RG-03 : une quantité nulle ou non entière est refusée (400)', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 2000);
    await expect(service.placeOrder({ email: EMAIL, items: [{ dishId: 1, quantity: 0 }] }))
      .rejects.toMatchObject({ status: 400 });
    await expect(service.placeOrder({ email: EMAIL, items: [{ dishId: 1, quantity: 1.5 }] }))
      .rejects.toMatchObject({ status: 400 });
  });

  test('RG-03 : 5 articles au total sont acceptés', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 5000);
    const items = [{ dishId: 1, quantity: 3 }, { dishId: 4, quantity: 2 }];
    await expect(service.placeOrder({ email: EMAIL, items })).resolves.toMatchObject({ status: 'preparing' });
  });

  test('RG-03 : 6 articles au total sont refusés (400)', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 5000);
    const items = [{ dishId: 1, quantity: 3 }, { dishId: 4, quantity: 3 }];
    await expect(service.placeOrder({ email: EMAIL, items })).rejects.toMatchObject({ status: 400 });
  });

  test('RG-03 : un plat en double est refusé (400)', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 5000);
    const items = [{ dishId: 1, quantity: 1 }, { dishId: 1, quantity: 1 }];
    await expect(service.placeOrder({ email: EMAIL, items })).rejects.toMatchObject({ status: 400 });
  });

  test("Ordre des contrôles : l'e-mail est vérifié avant la carte et la commande", async () => {
    const { service } = setup();
    await expect(service.placeOrder({ email: 'pas-un-email', items: [] }))
      .rejects.toMatchObject({ status: 400, message: 'E-mail invalide' });
  });

  test('Ordre des contrôles : la carte est vérifiée avant la commande vide', async () => {
    const { service } = setup();
    await expect(service.placeOrder({ email: 'inconnu@test.tn', items: [] })).rejects.toMatchObject({ status: 404 });
  });
});

describe('RG-04 Stock', () => {
  test('RG-04 : commander exactement le stock restant est accepté', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 5000);
    repository.dishes.get(3).stock = 2;
    await expect(service.placeOrder({ email: EMAIL, items: [{ dishId: 3, quantity: 2 }] }))
      .resolves.toMatchObject({ total: 10 });
    expect(repository.dishes.get(3).stock).toBe(0);
  });

  test('RG-04 : une quantité supérieure au stock est refusée (409)', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 5000);
    repository.dishes.get(3).stock = 2;
    await expect(service.placeOrder({ email: EMAIL, items: [{ dishId: 3, quantity: 3 }] }))
      .rejects.toMatchObject({ status: 409 });
  });

  test('RG-04 : un plat inconnu est refusé (404)', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 5000);
    await expect(service.placeOrder({ email: EMAIL, items: [{ dishId: 99, quantity: 1 }] }))
      .rejects.toMatchObject({ status: 404 });
  });
});

describe('RG-05 / RG-06 / RG-07 Prix et paiement', () => {
  test('RG-05 : plat + 2 cafés, seul le premier café est offert (total 5.50)', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 2000);
    const items = [{ dishId: 1, quantity: 1 }, { dishId: 4, quantity: 2 }];
    await expect(service.placeOrder({ email: EMAIL, items })).resolves.toMatchObject({ total: 5.5 });
  });

  test('RG-06 : ETU10 donne 10 % après la formule café (pizza + café = 5.85)', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 2000);
    const items = [{ dishId: 2, quantity: 1 }, { dishId: 4, quantity: 1 }];
    await expect(service.placeOrder({ email: EMAIL, items, promoCode: 'ETU10' })).resolves.toMatchObject({ total: 5.85 });
    expect(repository.cards.get(EMAIL).balanceCents).toBe(1415);
  });

  test('RG-06 : un code promo inconnu refuse la commande (400)', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 2000);
    await expect(service.placeOrder({ email: EMAIL, items: [{ dishId: 1, quantity: 1 }], promoCode: 'PROMO' }))
      .rejects.toMatchObject({ status: 400 });
  });

  test('RG-06 : le code ne sert qu’une fois par carte, même si la commande est annulée (400)', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 2000);
    const first = await service.placeOrder({ email: EMAIL, items: [{ dishId: 1, quantity: 1 }], promoCode: 'ETU10' });
    await service.cancelOrder({ id: first.id });
    await expect(service.placeOrder({ email: EMAIL, items: [{ dishId: 1, quantity: 1 }], promoCode: 'ETU10' }))
      .rejects.toMatchObject({ status: 400 });
  });

  test('RG-07 : solde insuffisant, commande refusée (409) et rien n’est débité', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 600);
    await expect(service.placeOrder({ email: EMAIL, items: [{ dishId: 2, quantity: 1 }] }))
      .rejects.toMatchObject({ status: 409 });
    expect(repository.cards.get(EMAIL).balanceCents).toBe(600);
    expect(repository.orders.size).toBe(0);
  });

  test('RG-07 : un solde exactement égal au total est accepté', async () => {
    const { service, repository } = setup();
    await givenCard(repository, 500);
    await expect(service.placeOrder({ email: EMAIL, items: [{ dishId: 3, quantity: 1 }] }))
      .resolves.toMatchObject({ total: 5 });
    expect(repository.cards.get(EMAIL).balanceCents).toBe(0);
  });
});

describe('RG-08 Reçu', () => {
  test('RG-08 : le reçu indique le total payé, le solde restant et « Solde faible »', async () => {
    const { service, repository, mailer } = setup();
    await givenCard(repository, 1000);
    const items = [{ dishId: 2, quantity: 1 }, { dishId: 4, quantity: 1 }];
    const order = await service.placeOrder({ email: EMAIL, items, promoCode: 'ETU10' });

    expect(order.emailSent).toBe(true);
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0].to).toBe(EMAIL);
    expect(mailer.sent[0].subject).toBe(`Commande ${order.id} confirmée`);
    expect(mailer.sent[0].text).toContain('Total payé : 5.85 TND');
    expect(mailer.sent[0].text).toContain('4.15');
    expect(mailer.sent[0].text).toContain('Solde faible');
  });

  test("RG-08 : si l'envoi échoue, la commande reste valide et emailSent vaut false", async () => {
    const { service, repository } = setup({ mailerFails: true });
    await givenCard(repository, 1000);
    const order = await service.placeOrder({ email: EMAIL, items: [{ dishId: 1, quantity: 1 }] });
    expect(order).toMatchObject({ status: 'preparing', emailSent: false });
    expect(repository.orders.get(order.id).status).toBe('preparing');
  });
});

describe('RG-09 Statut et RG-10 Annulation', () => {
  async function givenOrder() {
    const context = setup();
    await givenCard(context.repository, 2000);
    const order = await context.service.placeOrder({ email: EMAIL, items: [{ dishId: 2, quantity: 2 }] });
    return { ...context, order };
  }

  test('RG-09 : une commande créée est en préparation et peut être servie', async () => {
    const { service, order } = await givenOrder();
    expect(order.status).toBe('preparing');
    await expect(service.serveOrder({ id: order.id })).resolves.toEqual({ id: order.id, status: 'served' });
  });

  test('RG-09 : une commande servie ou annulée ne peut plus changer de statut (409)', async () => {
    const { service, order } = await givenOrder();
    await service.serveOrder({ id: order.id });
    await expect(service.serveOrder({ id: order.id })).rejects.toMatchObject({ status: 409 });

    const other = await service.placeOrder({ email: EMAIL, items: [{ dishId: 1, quantity: 1 }] });
    await service.cancelOrder({ id: other.id });
    await expect(service.serveOrder({ id: other.id })).rejects.toMatchObject({ status: 409 });
  });

  test('RG-09 : servir une commande inconnue est refusé (404)', async () => {
    const { service } = setup();
    await expect(service.serveOrder({ id: 42 })).rejects.toMatchObject({ status: 404 });
  });

  test('RG-10 : annuler rend le montant payé et remet le stock', async () => {
    const { service, repository, order } = await givenOrder();
    await expect(service.cancelOrder({ id: order.id })).resolves.toEqual({ id: order.id, status: 'cancelled', refund: 13 });
    expect(repository.cards.get(EMAIL).balanceCents).toBe(2000);
    expect(repository.dishes.get(2).stock).toBe(10);
  });

  test('RG-10 : une commande servie ou déjà annulée ne peut pas être annulée (409)', async () => {
    const { service, order } = await givenOrder();
    await service.cancelOrder({ id: order.id });
    await expect(service.cancelOrder({ id: order.id })).rejects.toMatchObject({ status: 409 });

    const other = await service.placeOrder({ email: EMAIL, items: [{ dishId: 1, quantity: 1 }] });
    await service.serveOrder({ id: other.id });
    await expect(service.cancelOrder({ id: other.id })).rejects.toMatchObject({ status: 409 });
  });

  test('RG-10 : annuler une commande inconnue est refusé (404)', async () => {
    const { service } = setup();
    await expect(service.cancelOrder({ id: 42 })).rejects.toMatchObject({ status: 404 });
  });
});

describe('RG-11 Historique', () => {
  test("RG-11 : l'historique d'une carte inconnue est refusé (404)", async () => {
    const { service } = setup();
    await expect(service.listOrders({ email: 'inconnu@test.tn' })).rejects.toMatchObject({ status: 404 });
  });

  test("RG-11 : l'historique ne contient que les commandes de la carte, en TND", async () => {
    const { service, repository } = setup();
    await givenCard(repository, 2000);
    await repository.saveCard({ email: 'ali@test.tn', balanceCents: 2000, promoUsed: false });
    const first = await service.placeOrder({ email: EMAIL, items: [{ dishId: 1, quantity: 1 }] });
    await service.placeOrder({ email: 'ali@test.tn', items: [{ dishId: 1, quantity: 1 }] });
    const last = await service.placeOrder({ email: EMAIL, items: [{ dishId: 3, quantity: 1 }] });

    await expect(service.listOrders({ email: 'SARA@test.tn' })).resolves.toEqual([
      { id: last.id, total: 5, status: 'preparing' },
      { id: first.id, total: 4, status: 'preparing' },
    ]);
  });
});
