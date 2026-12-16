// Локальный файл необязателен. Vite встраивает его в HTML без запросов из браузера.
const files = import.meta.env.MODE === 'compact'
  ? {}
  : import.meta.glob('../../local/sto-scans.json', { eager: true, import: 'default' });
const scans = files['../../local/sto-scans.json'];

// Видимые полосы исходных страниц шириной 1850 пикселей. Страницы не перекодируются.
// Номер источника, индекс фрагмента, верх и низ полосы, описание.
const pages = {
  1: [
    [1, 0, 268, 1790, 'Стр. 4. Пункт 5.1 и начало таблицы 1'],
    [1, 1, 99, 1244, 'Стр. 5. Окончание таблицы 1, сноски и пункты 5.1.1–5.1.2'],
  ],
  2: [
    [2, 0, 147, 1442, 'Стр. 5. Пункт 5.1.3 и начало таблицы 2'],
    [2, 1, 102, 1266, 'Стр. 6. Окончание таблицы 2, примечания и пункты 5.1.3.1–5.1.3.2'],
  ],
  3: [
    // Полный пункт 5.2 находится под окончанием второй таблицы.
    [2, 1, 1266, 1480, 'Стр. 6. Пункт 5.2'],
    [3, 0, 105, 1046, 'Стр. 6. Начало таблицы 3'],
    [3, 1, 99, 2022, 'Стр. 7. Окончание таблицы 3, примечание и пункты 5.2.1–5.2.3'],
  ],
  6: [
    [6, 0, 0, 1499, 'Стр. 10. Пункт 6.1 и начало таблицы 6'],
    [6, 1, 99, 1844, 'Стр. 11. Окончание таблицы 6, сноски и пункты 6.1.1–6.1.4'],
  ],
  7: [
    [7, 0, 102, 766, 'Стр. 11. Пункты 6.2–6.2.1'],
    [7, 1, 99, 1585, 'Стр. 12. Таблица 7, сноски и пункт 6.2.2'],
  ],
};

function fragment([source, index, top, bottom, description]) {
  const strip = document.createElement('div');
  strip.className = 'scan-strip';
  strip.style.aspectRatio = '1850 / ' + (bottom - top);
  const image = document.createElement('img');
  image.alt = description;
  image.style.marginTop = -(top / 1850 * 100) + '%';
  image.src = scans[source][index];
  strip.append(image);
  return strip;
}

export function attachScans(details, number, limits) {
  if (!scans) {
    details.append('Наружный диаметр × стенка, мм');
    return;
  }
  const view = document.createElement('div');
  view.className = 'scan-view';
  view.id = 'scan-' + number;
  view.setAttribute('aria-label', 'Таблица ' + number + ' с примечаниями');
  view.setAttribute('role', 'region');
  const zoom = document.createElement('button');
  zoom.type = 'button';
  zoom.textContent = 'Увеличить';
  zoom.setAttribute('aria-controls', view.id);
  zoom.setAttribute('aria-pressed', 'false');
  zoom.onclick = () => {
    const expanded = view.classList.toggle('zoomed');
    zoom.setAttribute('aria-pressed', String(expanded));
    zoom.textContent = expanded ? 'По ширине' : 'Увеличить';
    view.tabIndex = expanded ? 0 : -1;
    view.scrollLeft = view.scrollTop = 0;
  };
  limits.className = 'scan-tools';
  limits.append(zoom);
  details.append(view);
  details.addEventListener('toggle', () => {
    if (details.open && !view.childElementCount) view.append(...pages[number].map(fragment));
  });
}
