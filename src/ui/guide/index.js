import './guide.css';
import { matches, searchTopics, topics } from './topics.js';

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
  picture.style.width = '100%';
  picture.style.left = -x / width * 100 + '%';
  picture.style.top = -y / height * 100 + '%';
  shot.style.aspectRatio = width + ' / ' + height;
  shot.replaceChildren(picture);
  list.replaceChildren();
  picture.onclick = () => body.querySelector('#guideExpand').click();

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

const byId = id => document.getElementById(id);

function renderGroups(groups = [], query) {
  const byTitle = groups.some(([label]) => matches(label, query));
  byId('guideGroups').replaceChildren(...groups.map(([label, text]) => {
    const group = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = label;
    group.append(summary);
    if (Array.isArray(text)) {
      const steps = document.createElement('ol');
      for (const step of text) {
        const item = document.createElement('li');
        item.textContent = step;
        steps.append(item);
      }
      group.append(steps);
    } else {
      group.append(text);
    }
    group.open = Boolean(query.trim()) && matches(byTitle ? label : [label, text].flat().join(' '), query);
    return group;
  }));
}

function renderReferences(refs = []) {
  byId('guideRefs').replaceChildren(...refs.map(id => {
    const tab = document.querySelector('#referenceDialog [data-topic="' + id + '"]');
    return button('Справка · ' + tab.textContent, () => {
      byId('reference').click();
      tab.click();
    });
  }));
}

export function initGuide() {
  const dialog = byId('guideDialog');
  const body = byId('guideBody');
  const back = byId('guideBack');
  const next = byId('guideNext');
  const zoom = byId('guideZoom');
  const search = byId('guideSearch');
  const select = byId('guideSelect');
  let pages = topics;
  let page = 0;
  const tabs = topics.map((topic, index) => {
    const label = String(index + 1).padStart(2, '0') + ' · ' + topic.label;
    return button(label, () => show(pages.indexOf(topic)));
  });
  dialog.querySelector('nav').append(...tabs);

  function show(index) {
    page = index;
    const topic = pages[index];
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(topics[i] === topic)));
    select.selectedIndex = topic ? index : -1;
    body.querySelector('h3').textContent = topic?.title ?? 'Разделов по этому запросу нет';
    body.querySelector('article').hidden = !topic;
    byId('guideReset').hidden = Boolean(topic);
    back.disabled = index === 0;
    next.disabled = pages.length < 2;
    next.textContent = index === pages.length - 1 ? 'К началу ↑' : 'Далее →';
    dialog.querySelector('footer span').textContent = topic ? (index + 1) + ' из ' + pages.length : '';
    if (topic) {
      body.querySelector('p').textContent = topic.intro;
      body.querySelector('aside').textContent = topic.tip;
      body.classList.toggle('portrait', topic.crop[2] < topic.crop[3]);
      renderGroups(topic.groups, search.value);
      renderReferences(topic.refs);
      renderNotes(body, topic);
      const active = tabs[topics.indexOf(topic)];
      if (active.offsetWidth) active.scrollIntoView({ block: 'nearest' });
    }
    body.scrollTop = 0;
  }

  function filter() {
    pages = searchTopics(search.value);
    tabs.forEach((tab, i) => { tab.hidden = !pages.includes(topics[i]); });
    select.replaceChildren(...pages.map(topic => new Option(tabs[topics.indexOf(topic)].textContent)));
    select.disabled = !pages.length;
    show(0);
  }

  search.oninput = filter;
  select.onchange = () => show(select.selectedIndex);
  byId('guideReset').onclick = () => {
    search.value = '';
    filter();
    search.focus();
  };
  byId('guideExpand').onclick = () => {
    const topic = pages[page];
    byId('guideZoomTitle').textContent = topic.label;
    const img = zoom.querySelector('img');
    img.src = topic.image;
    img.alt = topic.title;
    img.style.width = Math.max(topic.crop[2], body.querySelector('.guide-shot').clientWidth * 1.4) + 'px';
    zoom.showModal();
    img.parentElement.scrollTo(0, topic.crop[1] * img.width / topic.crop[2]);
  };
  byId('closeZoom').onclick = () => zoom.close();
  byId('guide').onclick = () => {
    dialog.showModal();
    if (!select.options.length) {
      search.value = '';
      filter();
    } else {
      show(page);
    }
  };
  byId('closeGuide').onclick = () => dialog.close();
  back.onclick = () => show(page - 1);
  next.onclick = () => show((page + 1) % pages.length);
}
