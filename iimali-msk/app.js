// Общий скрипт шаблона. Сайт работает и без него: всё содержимое уже в HTML.
const site = window.SITE || {};

const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(pointer: fine) and (min-width: 900px)').matches;

// Плавное появление блоков и фото при прокрутке (отключается при prefers-reduced-motion в CSS)
const revealed = document.querySelectorAll('.reveal, .photo-reveal');
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px' });
  revealed.forEach(el => io.observe(el));
} else revealed.forEach(el => el.classList.add('in'));

// До/после: ползунок двигает границу, по картинке можно тянуть пальцем или мышью
for (const figure of document.querySelectorAll('.comparison')) {
  const surface = figure.querySelector('.comparison-surface');
  const range = figure.querySelector('input');
  const set = v => figure.style.setProperty('--reveal', v + '%');
  let touched = false;
  range.addEventListener('input', () => { touched = true; set(range.value); });
  figure.hint = () => {
    // Подсказка: граница один раз сама проезжает влево-вправо, пока посетитель её не трогал
    if (touched || !motion) return;
    const t0 = performance.now(), dur = 1800;
    const step = now => {
      if (touched) return;
      const t = Math.min(1, (now - t0) / dur);
      const v = 50 + 20 * Math.sin(t * Math.PI * 2) * (1 - t);
      range.value = Math.round(v); set(v.toFixed(1));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const move = e => {
    const b = surface.getBoundingClientRect();
    range.value = Math.round(Math.min(100, Math.max(0, 100 * (e.clientX - b.left) / b.width)));
    set(range.value);
  };
  surface.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    touched = true;
    surface.setPointerCapture(e.pointerId);
    move(e);
  });
  surface.addEventListener('pointermove', e => { if (surface.hasPointerCapture(e.pointerId)) move(e); });
}

// Просмотр фото истории
const viewer = document.getElementById('viewer');
let frames = [], current = 0, opener = null;
function show(i) {
  current = (i + frames.length) % frames.length;
  const img = viewer.querySelector('img');
  img.src = frames[current].src;
  img.alt = frames[current].alt;
  viewer.querySelector('figcaption').textContent = `${current + 1} / ${frames.length}`;
  viewer.querySelectorAll('[data-step]').forEach(b => { b.hidden = frames.length < 2; });
}
for (const btn of document.querySelectorAll('[data-photos]')) {
  btn.addEventListener('click', () => {
    frames = JSON.parse(btn.dataset.photos);
    opener = btn;
    show(0);
    viewer.showModal();
  });
}
viewer?.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => show(current + Number(b.dataset.step))));
viewer?.querySelector('.viewer-close').addEventListener('click', () => viewer.close());
viewer?.addEventListener('click', e => { if (e.target === viewer) viewer.close(); });
viewer?.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft') show(current - 1);
  if (e.key === 'ArrowRight') show(current + 1);
});
viewer?.addEventListener('close', () => opener?.focus());

// Кнопка «Выбрать» у пакета подставляет пакет в форму
for (const a of document.querySelectorAll('[data-package]')) {
  a.addEventListener('click', () => {
    const select = document.querySelector('.form select[name="package"]');
    if (select) select.value = a.dataset.package;
  });
}

// Проверка даты. Демо: занятость считается по правилу, а не по настоящему календарю
const busyDates = new Set(site.busyDates || []);
function isBusy(iso) {
  const d = new Date(iso + 'T12:00:00');
  const weekend = d.getDay() === 6 || d.getDay() === 5;
  const season = d.getMonth() >= 4 && d.getMonth() <= 8;
  return busyDates.has(iso) || (weekend && season && (d.getDate() * 7 + d.getMonth()) % 3 !== 0);
}
for (const input of document.querySelectorAll('[data-date-check]')) {
  input.min = new Date().toLocaleDateString('sv'); // локальная дата в виде ГГГГ-ММ-ДД
  const out = input.parentElement.querySelector('.date-status');
  if (!out) continue;
  input.addEventListener('change', () => {
    if (!input.value) { out.textContent = ''; return; }
    if (input.value < input.min) { out.textContent = 'Эта дата уже прошла.'; out.dataset.state = 'busy'; out.classList.remove('is-new'); void out.offsetWidth; out.classList.add('is-new'); return; }
    const busy = isBusy(input.value);
    out.dataset.state = busy ? 'busy' : 'free';
    out.classList.remove('is-new'); void out.offsetWidth; out.classList.add('is-new');
    out.textContent = busy ? (site.dateBusy || 'Эта дата занята. Напишите, подскажу ближайшие свободные.') : (site.dateFree || 'Дата свободна. Оставьте заявку, и я её придержу.');
  });
}

// Отправка формы. В демо ничего не отправляется: показываем сообщение.
for (const form of document.querySelectorAll('.form')) {
  const status = form.querySelector('.form-status');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!site.telegram) {
      status.textContent = 'Это концепт: здесь заявка пришла бы вам в Telegram.';
      form.reset();
      return;
    }
    // Включается флагом form.sendToTelegram в site.json.
    // shortcut: токен бота виден в коде страницы, для настоящего клиента отправлять через свой сервер или Cloudflare Worker
    const lines = [...new FormData(form)].filter(([, v]) => v).map(([k, v]) => `${form.querySelector(`[name="${k}"]`)?.labels?.[0]?.textContent || k}: ${v}`);
    try {
      const res = await fetch(`https://api.telegram.org/bot${site.telegram.botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: site.telegram.chatId, text: `Заявка с сайта\n${lines.join('\n')}` }),
      });
      if (!res.ok) throw new Error(res.status);
      status.textContent = 'Спасибо! Заявка отправлена, скоро отвечу.';
      form.reset();
    } catch {
      status.textContent = 'Не получилось отправить. Напишите мне напрямую, контакты выше.';
    }
  });
}

// ---------- Движение ----------

// Первый экран: кадры медленно сменяют друг друга
const slides = [...document.querySelectorAll('.hero-slide')];
if (motion && slides.length > 1) {
  let k = 0;
  setInterval(() => {
    if (document.hidden) return;
    const next = slides[(k + 1) % slides.length];
    if (!next.complete) { next.loading = 'eager'; return; } // ждём, пока следующий кадр загрузится
    slides[k].classList.remove('is-current');
    k = (k + 1) % slides.length;
    slides[k].classList.add('is-current');
  }, 6500);
  slides.slice(1).forEach(img => { img.loading = 'eager'; });
}

// Цифры на первом экране отсчитываются от нуля, когда видны
function countUp(el) {
  const m = el.textContent.match(/^(\d+)(.*)$/);
  if (!m || !motion) return;
  const end = Number(m[1]), tail = m[2], t0 = performance.now(), dur = 1600;
  const step = now => {
    const t = Math.min(1, (now - t0) / dur);
    el.textContent = Math.round(end * (1 - Math.pow(1 - t, 3))) + tail;
    if (t < 1) requestAnimationFrame(step);
  };
  el.textContent = '0' + tail;
  requestAnimationFrame(step);
}

if ('IntersectionObserver' in window) {
  const once = (els, fn, opts) => {
    const o = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { fn(e.target); o.unobserve(e.target); } }), opts);
    els.forEach(el => o.observe(el));
  };
  // небольшая задержка: цифры стартуют, когда первый экран уже проявился
  once(document.querySelectorAll('.stats b'), el => setTimeout(() => countUp(el), 1200));
  once(document.querySelectorAll('.comparison'), f => setTimeout(() => f.hint?.(), 500), { threshold: 0.6 });

  // Пункт меню текущего раздела
  const links = new Map([...document.querySelectorAll('.topbar nav a')].map(a => [a.hash.slice(1), a]));
  const spy = new IntersectionObserver(es => {
    for (const e of es) {
      const a = links.get(e.target.id);
      if (a && e.isIntersecting) { links.forEach(l => l.removeAttribute('aria-current')); a.setAttribute('aria-current', 'true'); }
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  links.forEach((a, id) => { const sec = document.getElementById(id); if (sec) spy.observe(sec); });
}

// Шапка прячется при прокрутке вниз и возвращается вверх; полоса прогресса под ней
const topbar = document.querySelector('.topbar');
let lastY = scrollY, ticking = false;
const parallax = motion && finePointer ? [...document.querySelectorAll('.about-photo, .story-open')] : [];
parallax.forEach(el => el.classList.add('parallax'));
function onScroll() {
  ticking = false;
  const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
  topbar.style.setProperty('--progress', max > 0 ? (y / max).toFixed(4) : 0);
  if (motion) topbar.classList.toggle('is-hidden', y > lastY && y > 400 && !topbar.contains(document.activeElement));
  lastY = y;
  for (const el of parallax) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) continue;
    const p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight; // -1..1 вокруг центра экрана
    el.style.setProperty('--py', (p * -30).toFixed(1) + 'px');
  }
}
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
onScroll();

// Курсор-подсказка над фото (только мышь на широком экране)
const cursor = document.querySelector('.cursor');
if (cursor && finePointer) {
  document.documentElement.classList.add('has-cursor');
  const label = cursor.querySelector('span');
  addEventListener('pointermove', e => {
    cursor.style.setProperty('--cx', e.clientX + 'px');
    cursor.style.setProperty('--cy', e.clientY + 'px');
    const target = e.target.closest?.('[data-cursor]');
    if (target) label.textContent = target.dataset.cursor;
    cursor.classList.toggle('is-on', !!target && !viewer?.open);
  }, { passive: true });
  document.addEventListener('pointerleave', () => cursor.classList.remove('is-on'));
}

// Вопросы раскрываются плавно по высоте
if (motion) {
  for (const d of document.querySelectorAll('.faq details')) {
    const summary = d.querySelector('summary');
    summary.addEventListener('click', e => {
      e.preventDefault();
      const start = d.offsetHeight;
      if (d.open) {
        d.classList.add('closing');
        const end = summary.offsetHeight;
        d.animate({ height: [start + 'px', end + 'px'] }, { duration: 350, easing: 'cubic-bezier(.65,0,.25,1)' }).onfinish = () => { d.open = false; d.classList.remove('closing'); };
      } else {
        d.open = true;
        const end = d.offsetHeight;
        d.animate({ height: [start + 'px', end + 'px'] }, { duration: 420, easing: 'cubic-bezier(.65,0,.25,1)' });
      }
    });
  }
}
