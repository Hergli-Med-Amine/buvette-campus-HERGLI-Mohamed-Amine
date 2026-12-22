/**
 * fakes.js : doubles de test pour le service.
 *
 * createFakeRepository() : faux dépôt en mémoire, même contrat que pgCafeRepository.js
 *   (montants en centimes), avec le menu de départ de la spécification.
 * createFakeMailer()     : faux envoi d'e-mail qui enregistre les messages envoyés ;
 *   createFakeMailer({ fail: true }) simule une panne d'envoi.
 */

const MENU = [
  { id: 1, name: 'Sandwich thon', type: 'plat', priceCents: 400, stock: 20 },
  { id: 2, name: 'Pizza', type: 'plat', priceCents: 650, stock: 10 },
  { id: 3, name: 'Salade', type: 'plat', priceCents: 500, stock: 8 },
  { id: 4, name: 'Café', type: 'boisson', priceCents: 150, stock: 50 },
];

function createFakeRepository() {
  const dishes = new Map(MENU.map((dish) => [dish.id, { ...dish }]));
  const cards = new Map();
  const orders = new Map();
  let nextOrderId = 1;

  return {
    dishes,
    cards,
    orders,

    async listDishes() {
      return [...dishes.values()].map((dish) => ({ ...dish }));
    },

    async findDish(id) {
      const dish = dishes.get(id);
      return dish ? { ...dish } : null;
    },

    async findCard(email) {
      const card = cards.get(email);
      return card ? { ...card } : null;
    },

    async saveCard({ email, balanceCents, promoUsed }) {
      cards.set(email, { email, balanceCents, promoUsed });
    },

    async placeOrder({ email, lines, totalCents, promoUsed }) {
      const card = cards.get(email);
      card.balanceCents -= totalCents;
      card.promoUsed = card.promoUsed || promoUsed;
      for (const line of lines) {
        dishes.get(line.dishId).stock -= line.quantity;
      }
      const id = nextOrderId++;
      orders.set(id, { id, email, totalCents, status: 'preparing', lines });
      return { id };
    },

    async findOrder(id) {
      const order = orders.get(id);
      return order ? { id: order.id, email: order.email, totalCents: order.totalCents, status: order.status } : null;
    },

    async setStatus(id, status) {
      orders.get(id).status = status;
    },

    async cancelOrder(id) {
      const order = orders.get(id);
      cards.get(order.email).balanceCents += order.totalCents;
      for (const line of order.lines) {
        dishes.get(line.dishId).stock += line.quantity;
      }
      order.status = 'cancelled';
    },

    async listOrdersByCard(email) {
      return [...orders.values()]
        .filter((order) => order.email === email)
        .sort((a, b) => b.id - a.id)
        .map((order) => ({ id: order.id, totalCents: order.totalCents, status: order.status }));
    },
  };
}

function createFakeMailer({ fail = false } = {}) {
  const sent = [];
  return {
    sent,
    async send(message) {
      if (fail) {
        throw new Error('Serveur de messagerie indisponible');
      }
      sent.push(message);
    },
  };
}

module.exports = { createFakeRepository, createFakeMailer, MENU };
