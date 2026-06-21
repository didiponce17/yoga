/* ===========================================================
 * Krama Yoga · Study app (vanilla JS, no backend)
 * Modes: estudio · practica · quiz · repaso
 * Persists progress in localStorage.
 * =========================================================== */

(() => {
  'use strict';

  const STORAGE_KEY = 'krama-yoga-v1';
  const MOTIVATION = {
    start:   ['Un paso a la vez. 🌿', 'Respira. Empieza. 🧘', 'Tu mente se entrena como un músculo.'],
    correct: ['¡Muy bien! ✨', '¡Excelente! 🌟', 'Sigue así. 💪', '¡Perfecto! 🎉'],
    wrong:   ['Sin problema, repasamos. 🌱', 'Lo importante es entender. 🤍', 'Cada error te enseña.'],
    streak3: ['¡3 seguidas! 🔥', '¡Vas en racha! 🚀'],
    finish:  ['¡Tema completado! 🏆', '¡Lo lograste! 🌸', 'Buen trabajo. 💚']
  };

  /* ---------- State ---------- */
  const state = {
    data: null,
    topics: [],
    currentId: null,
    mode: 'estudio',
    quiz: null,             // { idx, score, total, answered, results }
    progress: load() || { topics: {}, totals: { right: 0, wrong: 0 } }
  };

  function save()  { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress)); }
  function load()  { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { return null; } }

  /* ---------- DOM helpers ---------- */
  const $  = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const el = (tag, attrs = {}, ...children) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k === 'html') n.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, '');
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      n.append(c.nodeType ? c : document.createTextNode(c));
    }
    return n;
  };
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];

  /* ---------- Boot ---------- */
  document.addEventListener('DOMContentLoaded', boot);

  async function boot() {
    bindUI();
    setMotivation(pick(MOTIVATION.start));
    try {
      const res = await fetch('data.json', { cache: 'no-store' });
      if (!res.ok) throw new Error('No se pudo cargar data.json (status ' + res.status + ')');
      state.data = await res.json();
      state.topics = state.data.temas || [];
    } catch (err) {
      $('#content').innerHTML =
        '<div class="card-soft"><h3>Error al cargar</h3>' +
        '<p>' + escapeHtml(err.message) + '</p>' +
        '<p class="text-muted small">Ejecuta esta app desde un servidor estático (no <code>file://</code>). Ver README.</p></div>';
      return;
    }
    renderSidebar();
    showEmpty();
    updateProgress();
    // Restore last topic if any
    const last = state.progress.lastTopic;
    if (last && state.topics.find(t => t.id === last)) selectTopic(last);
  }

  /* ---------- UI bindings ---------- */
  function bindUI() {
    $('#btnMenu').addEventListener('click', toggleSidebar);
    $('#btnCloseSidebar').addEventListener('click', () => toggleSidebar(false));
    $('#sidebarOverlay').addEventListener('click', () => toggleSidebar(false));
    $('#btnReset').addEventListener('click', resetProgress);
    $('#topicFilter').addEventListener('input', e => filterTopics(e.target.value));
    $$('.mode-btn').forEach(btn => btn.addEventListener('click', () => setMode(btn.dataset.mode)));
  }

  function toggleSidebar(force) {
    const open = force == null
      ? !$('#topicSidebar').classList.contains('open')
      : !!force;
    $('#topicSidebar').classList.toggle('open', open);
    $('#topicSidebar').setAttribute('aria-hidden', String(!open));
    $('#sidebarOverlay').hidden = !open;
    $('#btnMenu').setAttribute('aria-expanded', String(open));
  }

  function resetProgress() {
    if (!confirm('¿Reiniciar todo tu progreso?')) return;
    state.progress = { topics: {}, totals: { right: 0, wrong: 0 } };
    save();
    renderSidebar();
    updateProgress();
    setMotivation('Empezamos de nuevo. 🌱');
    if (state.currentId) renderCurrent();
  }

  function filterTopics(q) {
    const term = (q || '').trim().toLowerCase();
    $$('.topic-item', $('#topicList')).forEach(btn => {
      const text = btn.textContent.toLowerCase();
      btn.style.display = !term || text.includes(term) ? '' : 'none';
    });
  }

  /* ---------- Sidebar (topic list) ---------- */
  function renderSidebar() {
    const nav = $('#topicList');
    nav.innerHTML = '';
    const byCh = new Map();
    state.topics.forEach(t => {
      const k = String(t.chapter || '?');
      if (!byCh.has(k)) byCh.set(k, []);
      byCh.get(k).push(t);
    });
    const chTitles = {
      '1': 'Cap. 1 · El Yoga',
      '2': 'Cap. 2 · Asana',
      '3': 'Cap. 3 · Prana',
      '4': 'Cap. 4 · Mantras y Meditación',
      '5': 'Cap. 5 · Yoga Terapéutico',
      '6': 'Cap. 6 · Cátedra del Yoga'
    };
    for (const [ch, list] of [...byCh.entries()].sort()) {
      nav.append(el('div', { class: 'chapter' }, chTitles[ch] || `Capítulo ${ch}`));
      for (const t of list) {
        const p = state.progress.topics[t.id] || {};
        const dotClass = p.completed ? 'done' : p.attempted ? 'partial' : '';
        const btn = el('button', { class: 'topic-item', type: 'button', 'data-id': t.id,
          onclick: () => { selectTopic(t.id); if (window.innerWidth < 768) toggleSidebar(false); }},
          el('span', { class: 'topic-code' }, t.id),
          el('span', { class: 'topic-title' }, t.title),
          el('span', { class: `topic-dot ${dotClass}` })
        );
        if (t.id === state.currentId) btn.classList.add('active');
        nav.append(btn);
      }
    }
    $('#topicCount').textContent = state.topics.length;
  }

  function selectTopic(id) {
    state.currentId = id;
    state.progress.lastTopic = id;
    state.quiz = null;
    save();
    const t = state.topics.find(x => x.id === id);
    $('#currentTopicLabel').textContent = t ? `${t.id} · ${t.title}` : '';
    $$('.topic-item').forEach(b => b.classList.toggle('active', b.dataset.id === id));
    renderCurrent();
  }

  /* ---------- Mode switch ---------- */
  function setMode(m) {
    state.mode = m;
    state.quiz = null;
    $$('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
    if (!state.currentId) { showEmpty(); return; }
    renderCurrent();
  }

  function renderCurrent() {
    const t = state.topics.find(x => x.id === state.currentId);
    if (!t) return showEmpty();
    const c = $('#content');
    c.innerHTML = '';
    if (state.mode === 'estudio')  c.append(viewEstudio(t));
    if (state.mode === 'practica') c.append(viewPractica(t));
    if (state.mode === 'quiz')     c.append(viewQuiz(t));
    if (state.mode === 'repaso')   c.append(viewRepaso(t));
    // mark attempted on view
    if (state.mode === 'estudio' || state.mode === 'practica') {
      markAttempted(t.id);
    }
    c.scrollTo({ top: 0 });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showEmpty() {
    const tpl = $('#tpl-empty').content.cloneNode(true);
    $('#content').innerHTML = '';
    $('#content').append(tpl);
    $('#ctaOpen').addEventListener('click', () => toggleSidebar(true));
  }

  /* ---------- Views ---------- */
  function viewEstudio(t) {
    const wrap = el('div');
    wrap.append(el('div', { class: 'card-soft' },
      el('h3', {}, '🔹 Idea central'),
      el('p', { class: 'lead-line' }, t.ideaCentral)
    ));
    wrap.append(el('div', { class: 'card-soft' },
      el('h3', {}, '🔹 Explicación rápida'),
      el('ul', {}, ...(t.explicacion || []).map(s => el('li', {}, s)))
    ));
    wrap.append(el('div', { class: 'card-soft' },
      el('h3', {}, '🔹 3 claves para memorizar'),
      el('ul', { class: 'kbd-list' },
        ...(t.claves || []).map((s, i) =>
          el('li', {}, el('span', { class: 'num' }, String(i + 1)), el('span', {}, s))
        )
      )
    ));
    if (t.conceptos && t.conceptos.length) {
      wrap.append(el('div', { class: 'card-soft' },
        el('h3', {}, '🔹 Conceptos importantes'),
        ...t.conceptos.map(c => el('div', { class: 'concepto' },
          el('strong', {}, c.termino + ': '),
          el('span', {}, c.definicion)
        ))
      ));
    }
    if (t.practica) {
      wrap.append(el('div', { class: 'card-soft' },
        el('h3', {}, '🔹 Aplicación práctica'),
        el('p', { class: 'small text-muted mb-2' }, t.practica.comoSeUsa || ''),
        el('ul', {}, ...(t.practica.queHacer || []).map(s => el('li', {}, s)))
      ));
    }
    if (t.erroresComunes && t.erroresComunes.length) {
      wrap.append(el('div', { class: 'card-soft' },
        el('h3', {}, '⚠️ Errores comunes'),
        el('ul', {}, ...t.erroresComunes.map(s => el('li', {}, s)))
      ));
    }
    if (t.ayudaMemoria) {
      wrap.append(el('div', { class: 'card-soft' },
        el('h3', {}, '💡 Ayuda de memoria'),
        el('p', { class: 'mb-0' }, t.ayudaMemoria)
      ));
    }
    wrap.append(el('div', { class: 'd-flex gap-2 mt-3' },
      el('button', { class: 'btn btn-soft flex-fill', onclick: () => setMode('practica') }, '🧘 Ir a Práctica'),
      el('button', { class: 'btn btn-primary flex-fill', onclick: () => setMode('quiz') }, '❓ Hacer Quiz')
    ));
    return wrap;
  }

  function viewPractica(t) {
    const wrap = el('div');
    const r = t.microRutina;
    if (!r || !r.pasos || !r.pasos.length) {
      wrap.append(el('div', { class: 'card-soft' },
        el('h3', {}, 'Práctica'),
        el('p', {}, 'Este tema no tiene micro-rutina propia. Aplica los puntos prácticos del modo Estudio.'),
        ...(t.practica && t.practica.queHacer
          ? [el('ul', {}, ...t.practica.queHacer.map(s => el('li', {}, s)))]
          : [])
      ));
      return wrap;
    }
    const checkState = { count: 0, total: r.pasos.length };
    const list = el('ul', { class: 'checklist' });
    r.pasos.forEach((step, i) => {
      const li = el('li', { 'data-i': i, role: 'button', tabindex: '0',
        onclick: () => toggle(li), onkeydown: ev => { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); toggle(li); } }
      },
        el('span', { class: 'box' }, '✓'),
        el('span', {}, step)
      );
      list.append(li);
    });
    function toggle(li) {
      const on = li.classList.toggle('checked');
      checkState.count += on ? 1 : -1;
      bar.style.width = (100 * checkState.count / checkState.total) + '%';
      if (checkState.count === checkState.total) {
        setMotivation(pick(MOTIVATION.finish));
        markCompleted(t.id);
      }
    }
    wrap.append(el('div', { class: 'card-soft routine-card' },
      el('h3', {}, '🧘 Micro-rutina'),
      el('div', { class: 'd-flex justify-content-between align-items-center mb-2' },
        el('span', { class: 'tag' }, `${r.duracionMin || 3} min`),
        el('span', { class: 'small text-muted' }, t.title)
      ),
      list,
      el('div', { class: 'progress progress-thin mt-3' },
        (function(){ const b = el('div', { class: 'progress-bar', style: 'width:0%' }); window.requestAnimationFrame(() => {}); return b; })()
      )
    ));
    const bar = wrap.querySelector('.progress-bar');
    return wrap;
  }

  function viewQuiz(t) {
    if (!t.preguntas || !t.preguntas.length) {
      return el('div', { class: 'card-soft' },
        el('h3', {}, 'Quiz'),
        el('p', {}, 'Este tema no tiene preguntas todavía.')
      );
    }
    if (!state.quiz || state.quiz.topicId !== t.id) {
      state.quiz = { topicId: t.id, idx: 0, score: 0, total: t.preguntas.length, results: [], streak: 0 };
    }
    return renderQuestion(t);
  }

  function renderQuestion(t) {
    const q = t.preguntas[state.quiz.idx];
    const wrap = el('div', { class: 'card-soft' });
    wrap.append(el('div', { class: 'quiz-meta' },
      el('span', {}, `Pregunta ${state.quiz.idx + 1} / ${state.quiz.total}`),
      el('span', {}, ...[
        el('span', { class: `tag ${q.nivel === 'alto' ? 'bad' : q.nivel === 'medio' ? 'warn' : 'ok'}` }, q.nivel),
        el('span', { class: 'tag' }, q.tipo)
      ])
    ));
    wrap.append(el('p', { class: 'lead-line' }, q.pregunta));

    let answered = false;
    const fb = el('div', { class: 'feedback', style: 'display:none' });
    const navBox = el('div', { class: 'quiz-nav' });

    function lock() {
      answered = true;
      $$('button.option-btn', wrap).forEach(b => b.disabled = true);
      const next = el('button', { class: 'primary',
        onclick: () => {
          state.quiz.idx++;
          if (state.quiz.idx >= state.quiz.total) finishQuiz(t);
          else { $('#content').innerHTML = ''; $('#content').append(renderQuestion(t)); }
        }
      }, state.quiz.idx + 1 >= state.quiz.total ? 'Ver resultado' : 'Siguiente →');
      navBox.innerHTML = '';
      navBox.append(next);
    }

    function record(ok, userAnswer) {
      state.quiz.results.push({ q: q.pregunta, ok, userAnswer });
      if (ok) {
        state.quiz.score++;
        state.quiz.streak++;
        state.progress.totals.right++;
        fb.className = 'feedback ok';
        fb.innerHTML = `<strong>✅ ¡Correcto!</strong><div class="small mt-1">${escapeHtml(q.explicacion || '')}</div>`;
        const msg = state.quiz.streak >= 3 ? pick(MOTIVATION.streak3) : pick(MOTIVATION.correct);
        setMotivation(msg);
      } else {
        state.quiz.streak = 0;
        state.progress.totals.wrong++;
        fb.className = 'feedback bad';
        fb.innerHTML = `<strong>❌ Repasemos:</strong><div class="small mt-1">${escapeHtml(q.explicacion || '')}</div>`;
        setMotivation(pick(MOTIVATION.wrong));
      }
      save();
      updateProgress();
      fb.style.display = 'block';
      lock();
    }

    /* ---- Render by type ---- */
    if (q.tipo === 'multiple') {
      const box = el('div', { class: 'options' });
      q.opciones.forEach((opt, i) => {
        const b = el('button', { class: 'option-btn', type: 'button',
          onclick: () => {
            if (answered) return;
            const ok = i === q.correcta;
            b.classList.add(ok ? 'correct' : 'wrong');
            if (!ok) {
              const right = box.children[q.correcta];
              if (right) right.classList.add('correct');
            }
            record(ok, opt);
          }
        }, opt);
        box.append(b);
      });
      wrap.append(box);

    } else if (q.tipo === 'vf') {
      const box = el('div', { class: 'options' });
      [['Verdadero', true], ['Falso', false]].forEach(([label, val]) => {
        const b = el('button', { class: 'option-btn', type: 'button',
          onclick: () => {
            if (answered) return;
            const ok = val === q.correcta;
            b.classList.add(ok ? 'correct' : 'wrong');
            if (!ok) {
              const right = [...box.children].find(c => c.textContent === (q.correcta ? 'Verdadero' : 'Falso'));
              if (right) right.classList.add('correct');
            }
            record(ok, label);
          }
        }, label);
        box.append(b);
      });
      wrap.append(box);

    } else if (q.tipo === 'corta') {
      const inp = el('input', { class: 'text-input', type: 'text', placeholder: 'Tu respuesta…', autocomplete: 'off' });
      const btn = el('button', { class: 'option-btn', type: 'button',
        onclick: () => {
          if (answered) return;
          const ok = normalize(inp.value).includes(normalize(q.respuesta).split(/\s+/).slice(0, 2).join(' '))
                  || normalize(inp.value) === normalize(q.respuesta);
          inp.classList.add(ok ? 'option-btn' : 'option-btn');
          inp.style.borderColor = ok ? 'var(--ok)' : 'var(--bad)';
          inp.style.background = ok ? 'var(--ok-bg)' : 'var(--bad-bg)';
          if (!ok) {
            fb.innerHTML = `<strong>❌ Respuesta esperada:</strong> <em>${escapeHtml(q.respuesta)}</em><div class="small mt-1">${escapeHtml(q.explicacion || '')}</div>`;
          }
          record(ok, inp.value);
        }
      }, 'Comprobar');
      inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') btn.click(); });
      wrap.append(el('div', {}, inp, el('div', { style: 'height:10px' }), btn));
    }

    wrap.append(fb);
    wrap.append(navBox);
    return wrap;
  }

  function finishQuiz(t) {
    const q = state.quiz;
    const pct = Math.round(100 * q.score / q.total);
    if (pct >= 80) markCompleted(t.id);
    setMotivation(pct >= 80 ? pick(MOTIVATION.finish) : pick(MOTIVATION.start));
    const wrap = el('div', { class: 'card-soft quiz-summary' });
    wrap.append(el('div', { class: 'score' }, `${pct}%`));
    wrap.append(el('div', { class: 'label' }, `${q.score} de ${q.total} respuestas correctas`));
    wrap.append(el('p', {},
      pct >= 80 ? '¡Excelente dominio del tema! 🌟' :
      pct >= 50 ? 'Buen avance. Repasa lo fallado. 🌱' :
                  'Vuelve al modo Estudio y reintenta. 🤍'
    ));
    wrap.append(el('div', { class: 'quiz-nav' },
      el('button', { onclick: () => { state.quiz = null; setMode('estudio'); } }, 'Volver a Estudio'),
      el('button', { class: 'primary', onclick: () => { state.quiz = null; setMode('quiz'); } }, 'Reintentar')
    ));
    $('#content').innerHTML = '';
    $('#content').append(wrap);
  }

  function viewRepaso(t) {
    // Quick review: a flat list of all questions for the topic with reveal-on-tap answers
    const wrap = el('div');
    wrap.append(el('div', { class: 'card-soft' },
      el('h3', {}, '⚡ Repaso rápido'),
      el('p', { class: 'small text-muted' }, 'Toca cada tarjeta para ver la respuesta.')
    ));
    (t.preguntas || []).forEach((q, i) => {
      const reveal = el('div', { class: 'small text-muted mt-2', style: 'display:none' });
      const card = el('div', { class: 'card-soft', role: 'button', tabindex: '0',
        onclick: () => { reveal.style.display = reveal.style.display === 'none' ? 'block' : 'none'; }
      },
        el('div', { class: 'd-flex justify-content-between mb-1' },
          el('span', { class: 'tag' }, `Q${i + 1}`),
          el('span', { class: `tag ${q.nivel === 'alto' ? 'bad' : q.nivel === 'medio' ? 'warn' : 'ok'}` }, q.nivel)
        ),
        el('div', {}, q.pregunta),
        reveal
      );
      let ans = '';
      if (q.tipo === 'multiple') ans = '✅ ' + q.opciones[q.correcta];
      else if (q.tipo === 'vf')  ans = '✅ ' + (q.correcta ? 'Verdadero' : 'Falso');
      else                       ans = '✅ ' + q.respuesta;
      reveal.innerHTML = `<strong>${escapeHtml(ans)}</strong><br><em>${escapeHtml(q.explicacion || '')}</em>`;
      wrap.append(card);
    });
    return wrap;
  }

  /* ---------- Progress ---------- */
  function markAttempted(id) {
    state.progress.topics[id] = state.progress.topics[id] || {};
    state.progress.topics[id].attempted = true;
    save();
    updateDot(id);
    updateProgress();
  }
  function markCompleted(id) {
    state.progress.topics[id] = state.progress.topics[id] || {};
    state.progress.topics[id].attempted = true;
    state.progress.topics[id].completed = true;
    save();
    updateDot(id);
    updateProgress();
  }
  function updateDot(id) {
    const btn = $(`.topic-item[data-id="${CSS.escape(id)}"]`);
    if (!btn) return;
    const dot = btn.querySelector('.topic-dot');
    const p = state.progress.topics[id] || {};
    dot.classList.remove('done', 'partial');
    if (p.completed) dot.classList.add('done');
    else if (p.attempted) dot.classList.add('partial');
  }
  function updateProgress() {
    const total = state.topics.length || 1;
    const done = Object.values(state.progress.topics).filter(p => p.completed).length;
    const pct = Math.round(100 * done / total);
    $('#progressBar').style.width = pct + '%';
    $('#progressBar').parentElement.setAttribute('aria-valuenow', pct);
  }

  /* ---------- Utils ---------- */
  function setMotivation(s) { $('#motivation').textContent = s; }
  function escapeHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
  function normalize(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/g, '').trim(); }
})();
