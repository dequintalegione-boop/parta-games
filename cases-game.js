import { CASES, caseSkin, RARITIES } from './cases-engine.js';
import { balance, buyCaseAsset, casesInventory, coins, openCase, sellCaseSkin } from './wallet.js';

const byId = (id) => document.getElementById(id);
const coinText = (n) => coins.format(n) + ' монет';
const percent = (weight) => (weight / 100).toLocaleString('ru-RU') + '%';

function make(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

export function setupCasesGame() {
  const root = byId('cases-game');
  const shop = byId('cases-shop');
  const inventory = byId('cases-inventory');
  const status = byId('cases-status');
  const drop = byId('cases-drop');
  let busy = false;

  function action(label, type, data, disabled = false) {
    const btn = make('button', label, 'button outline');
    btn.type = 'button';
    btn.dataset.action = type;
    btn.dataset.key = data;
    btn.disabled = disabled || busy;
    return btn;
  }
  function skinStyle(node, color, variant) {
    node.style.setProperty('--swatch', color);
    node.dataset.pattern = String(variant);
    return node;
  }
  function refresh(restore = document.activeElement) {
    const bag = casesInventory();
    const restoreAction = restore?.dataset?.action;
    const restoreKey = restore?.dataset?.key;
    shop.replaceChildren(...Object.entries(CASES).map(([key, box]) => {
      const card = make('article', '', 'cases-card');
      const art = skinStyle(make('div', '▣', 'cases-box'), box.tint, 0);
      art.setAttribute('aria-hidden', 'true');
      const title = make('h3', box.name);
      const owned = make('p', 'Кейсов: ' + (bag.boxes[key] ?? 0) + ' · Ключей: ' + (bag.keys[key] ?? 0));
      const buttons = make('div', '', 'cases-actions');
      buttons.append(action('Кейс: ' + coinText(box.price), 'case', key, balance() < box.price),
        action('Ключ: ' + coinText(box.key), 'key', key, balance() < box.key),
        action('Открыть кейс', 'open', key, !bag.boxes[key] || !bag.keys[key] || bag.skins.length >= 100));
      const contents = make('details');
      if (shop.querySelector('details[data-box="' + key + '"]')?.open) contents.open = true;
      contents.dataset.box = key;
      contents.append(make('summary', 'Содержимое кейса'));
      const list = make('ul');
      box.names.forEach((names, i) => list.append(make('li',
        RARITIES[i].name + ' · ' + percent(RARITIES[i].weight) + ': ' + names.join(', '))));
      contents.append(list);
      card.append(art, title, owned, buttons, contents);
      return card;
    }));
    byId('cases-count').textContent = bag.skins.length + ' / 100';
    inventory.replaceChildren(...bag.skins.flatMap((item) => {
      const skin = caseSkin(item);
      if (!skin) return [];
      const row = skinStyle(make('li', '', 'cases-item'), skin.color, item.variant);
      const info = make('div');
      info.append(make('strong', skin.name), make('small', skin.caseName + ' · ' + skin.rarity + ' · ' + skin.wear));
      row.append(make('span', '◆', 'cases-gem'), info, action('Продать: ' + coinText(skin.value), 'sell', item.id));
      return [row];
    }));
    byId('cases-empty').hidden = inventory.childElementCount > 0;
    if (restoreAction && restoreKey) {
      const next = [...root.querySelectorAll('button[data-action]')].find((b) =>
        b.dataset.action === restoreAction && b.dataset.key === restoreKey && !b.disabled);
      next?.focus({ preventScroll: true });
    }
  }

  root.addEventListener('click', async (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn || btn.disabled || busy) return;
    const { action: move, key } = btn.dataset;
    busy = true;
    root.setAttribute('aria-busy', 'true');
    try {
      if (move === 'sell') {
        const skin = await sellCaseSkin(key);
        status.textContent = 'Продано: ' + skin.name + '. Зачислено ' + coinText(skin.value);
      } else if (move === 'open') {
        const item = await openCase(key);
        const skin = caseSkin(item);
        drop.classList.remove('cases-reveal');
        void drop.offsetWidth;
        skinStyle(drop, skin.color, item.variant);
        drop.textContent = skin.name + ' · ' + skin.rarity + ' · ' + skin.wear;
        drop.hidden = false;
        drop.classList.add('cases-reveal');
        status.textContent = 'Новый скин добавлен в инвентарь';
      } else {
        const cost = await buyCaseAsset(key, move);
        status.textContent = (move === 'case' ? 'Куплен кейс «' : 'Куплен ключ для кейса «') + CASES[key].name + '». Списано ' + coinText(cost);
      }
    } catch (error) {
      status.textContent = error.message || 'Не удалось сохранить изменение';
    } finally {
      busy = false;
      root.setAttribute('aria-busy', 'false');
      refresh(btn);
    }
  });
  window.addEventListener('parta-wallet', () => { if (!root.hidden && !busy) refresh(); });
  return { show(visible) {
    root.hidden = !visible;
    if (visible && !busy) refresh();
  } };
}
