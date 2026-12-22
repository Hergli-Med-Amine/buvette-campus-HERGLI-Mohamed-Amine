/**
 * pgCafeRepository.js : accès à PostgreSQL pour les plats, les cartes et les commandes.
 *
 * Les montants sortent de la base en centimes (nombres entiers).
 *
 * listDishes()                     tous les plats, triés par id
 * findDish(id)                     un plat ou null
 * findCard(email)                  { email, balanceCents, promoUsed } ou null
 * saveCard({ email, balanceCents, promoUsed })   crée ou met à jour la carte
 * placeOrder({ email, lines, totalCents, promoUsed })
 *                                  enregistre la commande, débite la carte, baisse le stock,
 *                                  marque le code promo comme utilisé si promoUsed ; renvoie { id }
 * findOrder(id)                    { id, email, totalCents, status } ou null
 * setStatus(id, status)            change le statut d'une commande
 * cancelOrder(id)                  rend l'argent à la carte, remet le stock, statut « cancelled »
 * listOrdersByCard(email)          les commandes de cette carte, la plus récente d'abord
 */

const DISH_COLUMNS = 'id, name, type, (price * 100)::int AS "priceCents", stock';
const CARD_COLUMNS = 'email, (balance * 100)::int AS "balanceCents", promo_used AS "promoUsed"';

function createPgCafeRepository(pool) {
  async function inTransaction(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // La connexion est peut-être déjà fermée : l'erreur d'origine est la seule qui compte.
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async function listDishes() {
    const { rows } = await pool.query(`SELECT ${DISH_COLUMNS} FROM dishes ORDER BY id`);
    return rows;
  }

  async function findDish(id) {
    if (!Number.isInteger(id)) {
      return null;
    }
    const { rows } = await pool.query(`SELECT ${DISH_COLUMNS} FROM dishes WHERE id = $1`, [id]);
    return rows[0] || null;
  }

  async function findCard(email) {
    const { rows } = await pool.query(`SELECT ${CARD_COLUMNS} FROM cards WHERE email = $1`, [email]);
    return rows[0] || null;
  }

  async function saveCard({ email, balanceCents, promoUsed }) {
    await pool.query(
      `INSERT INTO cards (email, balance, promo_used) VALUES ($1, $2::numeric / 100, $3)
       ON CONFLICT (email) DO UPDATE SET balance = EXCLUDED.balance, promo_used = EXCLUDED.promo_used`,
      [email, balanceCents, promoUsed],
    );
  }

  async function placeOrder({ email, lines, totalCents, promoUsed }) {
    return inTransaction(async (client) => {
      await client.query(
        'UPDATE cards SET balance = balance - $1::numeric / 100, promo_used = promo_used OR $2 WHERE email = $3',
        [totalCents, promoUsed, email],
      );
      const { rows } = await client.query(
        'INSERT INTO orders (card_email, total) VALUES ($1, $2::numeric / 100) RETURNING id',
        [email, totalCents],
      );
      const orderId = rows[0].id;
      for (const line of lines) {
        await client.query(
          'INSERT INTO order_items (order_id, dish_id, quantity, unit_price) VALUES ($1, $2, $3, $4::numeric / 100)',
          [orderId, line.dishId, line.quantity, line.priceCents],
        );
        await client.query('UPDATE dishes SET stock = stock - $1 WHERE id = $2', [line.quantity, line.dishId]);
      }
      return { id: orderId };
    });
  }

  async function findOrder(id) {
    if (!Number.isInteger(id)) {
      return null;
    }
    const { rows } = await pool.query(
      'SELECT id, card_email AS email, (total * 100)::int AS "totalCents", status FROM orders WHERE id = $1',
      [id],
    );
    return rows[0] || null;
  }

  async function setStatus(id, status) {
    await pool.query('UPDATE orders SET status = $1 WHERE id = $2', [status, id]);
  }

  async function cancelOrder(id) {
    return inTransaction(async (client) => {
      const { rows } = await client.query('SELECT card_email, total FROM orders WHERE id = $1', [id]);
      await client.query('UPDATE cards SET balance = balance + $1 WHERE email = $2', [rows[0].total, rows[0].card_email]);
      await client.query(
        `UPDATE dishes SET stock = dishes.stock + items.quantity
         FROM order_items AS items WHERE items.order_id = $1 AND items.dish_id = dishes.id`,
        [id],
      );
      await client.query("UPDATE orders SET status = 'cancelled' WHERE id = $1", [id]);
    });
  }

  async function listOrdersByCard(email) {
    const { rows } = await pool.query(
      `SELECT id, (total * 100)::int AS "totalCents", status FROM orders WHERE card_email = $1 ORDER BY id DESC`,
      [email],
    );
    return rows;
  }

  return { listDishes, findDish, findCard, saveCard, placeOrder, findOrder, setStatus, cancelOrder, listOrdersByCard };
}

module.exports = { createPgCafeRepository };
