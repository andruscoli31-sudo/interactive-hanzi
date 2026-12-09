const kit = document.getElementById('kit');
for (const host of document.querySelectorAll('.demo-theme')) {
  host.append(kit.content.cloneNode(true));
  host.querySelector('[data-theme-name]').textContent =
    host.dataset.theme === 'dark' ? 'Tema scuro (predefinito)' : 'Tema chiaro';
}

const flip = (el) =>
  el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');

document.addEventListener('click', (e) => {
  const t = e.target.closest('button, a');
  if (!t) return;
  if (t.matches('[data-demo-link]')) e.preventDefault();
  if (t.closest('[data-pills]') && t.matches('.pill:not(:disabled)[aria-pressed]')) flip(t);
  if (t.matches('[data-toggle]')) flip(t);
  if (t.matches('[data-play]')) {
    const playing = t.dataset.playing !== 'true';
    t.dataset.playing = String(playing);
    t.setAttribute('aria-label', playing ? 'Pausa' : 'Riproduci');
    t.querySelector('use').setAttribute(
      'href',
      `../src/design/icons.svg#${playing ? 'pause' : 'play'}`,
    );
  }
  if (t.matches('[data-add]')) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.innerHTML =
      '<svg class="icon"><use href="../src/design/icons.svg#check"/></svg><span>Parola salvata in Hanzi</span>';
    t.closest('.demo-theme').append(toast);
    setTimeout(() => toast.remove(), 2400);
  }
});

document.getElementById('scale').addEventListener('input', (e) => {
  document.documentElement.style.fontSize = `${Number(e.target.value) * 100}%`;
});
const motion = document.getElementById('motion');
motion.addEventListener('click', () => {
  flip(motion);
  const off = motion.getAttribute('aria-pressed') === 'true';
  if (off) document.documentElement.setAttribute('data-motion', 'off');
  else document.documentElement.removeAttribute('data-motion');
});
