// Для мыши используется обычный title, для клавиатуры — подсказка при фокусе.
const bubble = document.createElement('div');
bubble.className = 'hint-bubble';
bubble.setAttribute('role', 'tooltip');
let timer;
function hide() {
  clearTimeout(timer);
  bubble.remove();
}
function show(element) {
  hide();
  if (!element?.title || !element.isConnected) return;
  bubble.textContent = element.title;
  (element.closest('dialog') ?? document.body).append(bubble);
  const rect = element.getBoundingClientRect();
  bubble.style.left = Math.max(4, Math.min(rect.left, innerWidth - bubble.offsetWidth - 5)) + 'px';
  bubble.style.top = (rect.bottom + bubble.offsetHeight + 8 < innerHeight
    ? rect.bottom + 5 : Math.max(4, rect.top - bubble.offsetHeight - 5)) + 'px';
  timer = setTimeout(hide, 4500);
}
document.addEventListener('focusin', event => {
  if (event.target.matches(':focus-visible')) show(event.target.closest('[title]'));
});
document.addEventListener('pointerdown', event => {
  hide();
  if (event.pointerType !== 'touch') return;
  const element = event.target.closest('[title]');
  if (element) timer = setTimeout(() => show(element), 550);
});
document.addEventListener('pointerup', () => { if (!bubble.isConnected) clearTimeout(timer); });
for (const type of ['focusout', 'keydown', 'pointercancel', 'scroll']) document.addEventListener(type, hide, true);
