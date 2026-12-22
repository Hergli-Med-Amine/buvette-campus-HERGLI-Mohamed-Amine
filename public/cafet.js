const messageEl = document.getElementById('message');
const balanceEl = document.getElementById('balance');
const menuEl = document.getElementById('menu');

function showMessage(text, kind) {
  messageEl.textContent = text;
  messageEl.className = kind;
}

function money(value) {
  return `${Number(value).toFixed(2)} TND`;
}

function currentEmail() {
  return document.getElementById('email').value.trim();
}

async function loadMenu() {
  const response = await fetch('/menu');
  const dishes = await response.json();
  menuEl.innerHTML = '';
  for (const dish of dishes) {
    const item = document.createElement('li');
    item.dataset.dishId = dish.id;
    item.append(`${dish.name} : ${money(dish.price)} (stock : ${dish.stock})`);

    const input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.value = '0';
    input.setAttribute('aria-label', `Quantité ${dish.name}`);
    item.appendChild(input);
    menuEl.appendChild(item);
  }
}

async function refreshBalance() {
  const email = currentEmail();
  if (email === '') {
    return;
  }
  const response = await fetch(`/cards/${encodeURIComponent(email)}`);
  const body = await response.json();
  balanceEl.textContent = response.ok ? `Solde : ${money(body.balance)}` : 'Solde : aucune carte';
}

async function topUp() {
  const response = await fetch(`/cards/${encodeURIComponent(currentEmail())}/topups`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: Number(document.getElementById('amount').value) }),
  });
  const body = await response.json();
  if (!response.ok) {
    showMessage(body.error, 'error');
    return;
  }
  showMessage(`Recharge effectuée : ${money(document.getElementById('amount').value)}`, 'ok');
  await refreshBalance();
}

async function order() {
  const items = [];
  for (const item of menuEl.querySelectorAll('li')) {
    const quantity = Number(item.querySelector('input').value);
    if (quantity > 0) {
      items.push({ dishId: Number(item.dataset.dishId), quantity });
    }
  }
  const promoCode = document.getElementById('promo').value.trim();
  const response = await fetch('/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: currentEmail(), items, promoCode: promoCode === '' ? undefined : promoCode }),
  });
  const body = await response.json();
  if (!response.ok) {
    showMessage(body.error, 'error');
    return;
  }
  showMessage(`Commande ${body.id} confirmée, total ${money(body.total)}`, 'ok');
  await Promise.all([loadMenu(), refreshBalance()]);
}

document.getElementById('show-balance').addEventListener('click', refreshBalance);
document.getElementById('topup').addEventListener('click', topUp);
document.getElementById('order').addEventListener('click', order);

loadMenu();
