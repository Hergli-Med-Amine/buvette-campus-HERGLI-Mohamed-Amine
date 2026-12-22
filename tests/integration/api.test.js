/**
 * Tests d'intégration de l'API avec une vraie base PostgreSQL.
 *
 * La base utilisée est celle de DATABASE_URL (service « db » du docker-compose, ou service
 * PostgreSQL de GitHub Actions). Sans DATABASE_URL, un conteneur PostgreSQL est démarré
 * avec Testcontainers. Chaque test repart d'une base neuve (initDb).
 */

const { Pool } = require('pg');
const request = require('supertest');
const { createApp } = require('../../src/app');
const { initDb } = require('../../src/db/init');

jest.setTimeout(120000);

let container;
let pool;
let app;
let sentMails;

beforeAll(async () => {
  let connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    const { PostgreSqlContainer } = require('@testcontainers/postgresql');
    container = await new PostgreSqlContainer('postgres:16-alpine').start();
    connectionString = container.getConnectionUri();
  }
  pool = new Pool({ connectionString });
});

afterAll(async () => {
  await pool.end();
  if (container) {
    await container.stop();
  }
});

beforeEach(async () => {
  await initDb(pool);
  sentMails = [];
  app = createApp({ pool, mailer: { send: async (mail) => { sentMails.push(mail); } } });
});

async function topUp(email, amount) {
  return request(app).post(`/cards/${encodeURIComponent(email)}/topups`).send({ amount });
}

async function balanceInDb(email) {
  const { rows } = await pool.query('SELECT balance FROM cards WHERE email = $1', [email]);
  return Number(rows[0].balance);
}

async function stockInDb(dishId) {
  const { rows } = await pool.query('SELECT stock FROM dishes WHERE id = $1', [dishId]);
  return rows[0].stock;
}

test('GET /menu renvoie les 4 plats du menu de départ, prix en TND', async () => {
  const response = await request(app).get('/menu');
  expect(response.status).toBe(200);
  expect(response.body).toEqual([
    { id: 1, name: 'Sandwich thon', type: 'plat', price: 4, stock: 20 },
    { id: 2, name: 'Pizza', type: 'plat', price: 6.5, stock: 10 },
    { id: 3, name: 'Salade', type: 'plat', price: 5, stock: 8 },
    { id: 4, name: 'Café', type: 'boisson', price: 1.5, stock: 50 },
  ]);
});

test('RG-01 / RG-02 : recharge, e-mail en minuscules, plafond de 50 TND', async () => {
  expect((await topUp('Sara@Test.tn', 20)).body).toEqual({ email: 'sara@test.tn', balance: 20 });
  await topUp('sara@test.tn', 20);
  const exact = await topUp('sara@test.tn', 10);
  expect(exact.status).toBe(200);
  expect(exact.body).toEqual({ email: 'sara@test.tn', balance: 50 });

  const over = await topUp('sara@test.tn', 5);
  expect(over.status).toBe(409);
  expect(over.body).toHaveProperty('error');
  expect(await balanceInDb('sara@test.tn')).toBe(50);

  const card = await request(app).get('/cards/SARA@TEST.TN');
  expect(card.status).toBe(200);
  expect(card.body).toEqual({ email: 'sara@test.tn', balance: 50 });

  expect((await request(app).get('/cards/inconnu@test.tn')).status).toBe(404);
  expect((await request(app).get('/cards/pas-un-email')).status).toBe(400);
});

test('RG-05 / RG-06 / RG-07 / RG-08 : commande avec ETU10, débit, stock et reçu', async () => {
  await topUp('sara@test.tn', 10);

  const response = await request(app).post('/orders').send({
    email: 'sara@test.tn',
    items: [{ dishId: 2, quantity: 1 }, { dishId: 4, quantity: 1 }],
    promoCode: 'ETU10',
  });
  expect(response.status).toBe(201);
  expect(response.body).toEqual({
    id: expect.any(Number), email: 'sara@test.tn', total: 5.85, status: 'preparing', emailSent: true,
  });
  expect(await balanceInDb('sara@test.tn')).toBe(4.15);
  expect(await stockInDb(2)).toBe(9);
  expect(await stockInDb(4)).toBe(49);

  expect(sentMails).toHaveLength(1);
  expect(sentMails[0].subject).toBe(`Commande ${response.body.id} confirmée`);
  expect(sentMails[0].text).toContain('Total payé : 5.85 TND');
  expect(sentMails[0].text).toContain('Solde faible');

  const again = await request(app).post('/orders').send({
    email: 'sara@test.tn', items: [{ dishId: 4, quantity: 1 }], promoCode: 'ETU10',
  });
  expect(again.status).toBe(400);
  expect(again.body).toEqual({ error: expect.any(String) });
});

test('RG-07 : solde insuffisant, 409 et rien n’est débité ni retiré du stock', async () => {
  await topUp('sara@test.tn', 5);
  const response = await request(app).post('/orders').send({ email: 'sara@test.tn', items: [{ dishId: 2, quantity: 1 }] });
  expect(response.status).toBe(409);
  expect(await balanceInDb('sara@test.tn')).toBe(5);
  expect(await stockInDb(2)).toBe(10);
});

test('RG-03 / RG-04 : refus de la commande (carte, articles, plat inconnu, stock)', async () => {
  await topUp('sara@test.tn', 20);
  const order = (body) => request(app).post('/orders').send({ email: 'sara@test.tn', ...body });

  expect((await request(app).post('/orders').send({ email: 'ali@test.tn', items: [{ dishId: 1, quantity: 1 }] })).status).toBe(404);
  expect((await order({ items: [] })).status).toBe(400);
  expect((await order({ items: [{ dishId: 1, quantity: 6 }] })).status).toBe(400);
  expect((await order({ items: [{ dishId: 99, quantity: 1 }] })).status).toBe(404);

  await pool.query('UPDATE dishes SET stock = 2 WHERE id = 3');
  expect((await order({ items: [{ dishId: 3, quantity: 3 }] })).status).toBe(409);
  expect((await order({ items: [{ dishId: 3, quantity: 2 }] })).status).toBe(201);
  expect(await stockInDb(3)).toBe(0);
});

test('RG-09 / RG-10 : servir et annuler une commande, remboursement et stock remis', async () => {
  await topUp('sara@test.tn', 20);
  const placed = await request(app).post('/orders').send({ email: 'sara@test.tn', items: [{ dishId: 2, quantity: 2 }] });
  const id = placed.body.id;
  expect(await balanceInDb('sara@test.tn')).toBe(7);

  const cancelled = await request(app).delete(`/orders/${id}`);
  expect(cancelled.status).toBe(200);
  expect(cancelled.body).toEqual({ id, status: 'cancelled', refund: 13 });
  expect(await balanceInDb('sara@test.tn')).toBe(20);
  expect(await stockInDb(2)).toBe(10);

  expect((await request(app).delete(`/orders/${id}`)).status).toBe(409);
  expect((await request(app).patch(`/orders/${id}/serve`)).status).toBe(409);

  const other = await request(app).post('/orders').send({ email: 'sara@test.tn', items: [{ dishId: 1, quantity: 1 }] });
  const served = await request(app).patch(`/orders/${other.body.id}/serve`);
  expect(served.status).toBe(200);
  expect(served.body).toEqual({ id: other.body.id, status: 'served' });
  expect((await request(app).delete(`/orders/${other.body.id}`)).status).toBe(409);

  expect((await request(app).patch('/orders/9999/serve')).status).toBe(404);
  expect((await request(app).delete('/orders/9999')).status).toBe(404);
});

test('RG-11 : historique de la carte seulement, la plus récente d’abord', async () => {
  await topUp('sara@test.tn', 20);
  await topUp('ali@test.tn', 20);
  const first = await request(app).post('/orders').send({ email: 'sara@test.tn', items: [{ dishId: 1, quantity: 1 }] });
  await request(app).post('/orders').send({ email: 'ali@test.tn', items: [{ dishId: 2, quantity: 1 }] });
  const last = await request(app).post('/orders').send({ email: 'sara@test.tn', items: [{ dishId: 3, quantity: 1 }] });

  const history = await request(app).get('/cards/sara@test.tn/orders');
  expect(history.status).toBe(200);
  expect(history.body).toEqual([
    { id: last.body.id, total: 5, status: 'preparing' },
    { id: first.body.id, total: 4, status: 'preparing' },
  ]);
  expect((await request(app).get('/cards/inconnu@test.tn/orders')).status).toBe(404);
});
