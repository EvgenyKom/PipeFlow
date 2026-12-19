import './guide.css';
import { topics } from './topics.js';

function button(text, action) {
  const item = document.createElement('button');
  item.textContent = text;
  item.onclick = action;
  return item;
}

function renderNotes(body, { image, crop, notes }) {
  const shot = body.querySelector('.guide-shot');
  const list = body.querySelector('.guide-notes');
  const [x, y, width, height] = crop;
  const picture = document.createElement('img');
  picture.alt = '';
  picture.src = image;
  picture.style.width = 1440 / width * 100 + '%';
  picture.style.left = -x / width * 100 + '%';
  picture.style.top = -y / height * 100 + '%';
  shot.style.aspectRatio = width + ' / ' + height;
  shot.replaceChildren(picture);
  list.replaceChildren();
  shot.parentElement.scrollLeft = 0;

  notes.forEach(({ title, text, boxes }, index) => {
    const number = String(index + 1);
    const note = button('', select);
    const heading = document.createElement('strong');
    heading.textContent = title;
    note.dataset.number = number;
    note.append(heading, text);
    list.append(note);
    const marks = boxes.map(([left, top, w, h]) => {
      const mark = button('', select);
      mark.setAttribute('aria-label', number + '. ' + title);
      mark.dataset.number = number;
      mark.style.left = (left - x) / width * 100 + '%';
      mark.style.top = (top - y) / height * 100 + '%';
      mark.style.width = w / width * 100 + '%';
      mark.style.height = h / height * 100 + '%';
      shot.append(mark);
      return mark;
    });

    function select(event) {
      for (const item of body.querySelectorAll('[data-number]')) {
        item.setAttribute('aria-pressed', String(item.dataset.number === number));
      }
      const target = event.currentTarget === note ? marks[0] : note;
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  });
}

export function initGuide() {
  const dialog = document.getElementById('guideDialog');
  const body = dialog.querySelector('#guideBody');
  const back = dialog.querySelector('#guideBack');
  const next = dialog.querySelector('#guideNext');
  let page = 0;
  const tabs = topics.map((topic, index) => button(topic.label, () => show(index)));
  body.querySelector('nav').append(...tabs);

  function show(index) {
    page = index;
    const topic = topics[index];
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)));
    body.querySelector('h3').textContent = topic.title;
    body.querySelector('p').textContent = topic.intro;
    body.querySelector('aside').textContent = topic.tip;
    body.classList.toggle('portrait', topic.crop[2] < topic.crop[3]);
    renderNotes(body, topic);
    back.disabled = index === 0;
    next.textContent = index === topics.length - 1 ? 'К началу ↑' : 'Далее →';
    dialog.querySelector('footer span').textContent = (index + 1) + ' из ' + topics.length;
    body.scrollTop = 0;
  }

  document.getElementById('guide').onclick = () => {
    dialog.showModal();
    show(page);
  };
  dialog.querySelector('#closeGuide').onclick = () => dialog.close();
  back.onclick = () => show(page - 1);
  next.onclick = () => show((page + 1) % topics.length);
}
