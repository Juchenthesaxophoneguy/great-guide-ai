// Great Guide AI: form handling and copy buttons. No dependencies.
(function () {
  function copyText(text, btn, doneLabel) {
    var restore = btn.textContent;
    function done() { btn.textContent = doneLabel; setTimeout(function () { btn.textContent = restore; }, 1600); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { fallback(); });
    } else { fallback(); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* user can select the text by hand */ }
      document.body.removeChild(ta);
    }
  }

  document.querySelectorAll('button.copy[data-copytext]').forEach(function (btn) {
    btn.addEventListener('click', function () { copyText(btn.dataset.copytext, btn, btn.dataset.copied); });
  });

  // Skill pages: copy the full text of an element on the page.
  document.querySelectorAll('button[data-copyfrom]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var src = document.getElementById(btn.dataset.copyfrom);
      if (src) copyText(src.textContent, btn, btn.dataset.copied);
    });
  });

  // Home page: preview of the study prompt builder.
  document.querySelectorAll('#hero-demo .tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      var id = tab.dataset.demo;
      document.querySelectorAll('#hero-demo .tab').forEach(function (t) { t.setAttribute('aria-selected', t === tab ? 'true' : 'false'); });
      document.querySelectorAll('#hero-demo .demopanel').forEach(function (p) { p.hidden = p.dataset.demoPanel !== id; });
    });
  });

  // Home page: AI + X carousel. Buttons scroll one card; it also advances by itself until the visitor touches it.
  document.querySelectorAll('[data-carousel]').forEach(function (box) {
    var row = box.querySelector('.tracks, .work'), prev = box.querySelector('.prev'), next = box.querySelector('.next');
    if (!row) return;
    function step() { var c = row.firstElementChild; return c ? c.getBoundingClientRect().width + 20 : 340; }
    function atEnd() { return row.scrollLeft + row.clientWidth >= row.scrollWidth - 4; }
    function sync() { prev.disabled = row.scrollLeft <= 4; next.disabled = atEnd(); }
    function go(dir, n) { row.scrollBy({ left: dir * step() * (n || 1), behavior: 'smooth' }); }
    function page() { return Math.max(1, Math.floor(row.clientWidth / step()) - 1); }
    var timer = null, stopped = false;
    function stop() { stopped = true; if (timer) { clearInterval(timer); timer = null; } }
    prev.addEventListener('click', function () { stop(); go(-1, page()); });
    next.addEventListener('click', function () { stop(); go(1, page()); });
    ['pointerdown', 'wheel', 'keydown', 'touchstart'].forEach(function (ev) { row.addEventListener(ev, stop, { passive: true }); });
    row.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    sync();
    var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!calm && !box.hasAttribute('data-noauto') && 'IntersectionObserver' in window) {
      var hover = false;
      box.addEventListener('mouseenter', function () { hover = true; });
      box.addEventListener('mouseleave', function () { hover = false; });
      new IntersectionObserver(function (en) {
        var vis = en[0].isIntersecting;
        if (timer) { clearInterval(timer); timer = null; }
        if (vis && !stopped) timer = setInterval(function () {
          if (hover || document.hidden) return;
          if (atEnd()) row.scrollTo({ left: 0, behavior: 'smooth' }); else go(1);
        }, 3800);
      }, { threshold: 0.4 }).observe(box);
    }
  });

  // Study prompt builder.
  (function () {
    var dataEl = document.getElementById('st-data');
    if (!dataEl) return;
    var data = JSON.parse(dataEl.textContent);
    var form = document.getElementById('st-form');
    var fieldsBox = document.getElementById('st-fields');
    var ruleBox = document.getElementById('st-rule');
    var out = document.getElementById('st-out');
    var need = document.getElementById('st-need');
    var copyBtn = document.getElementById('st-copy'), afterEl = document.getElementById('st-after');
    var grade = document.getElementById('st-grade');
    var tabs = document.querySelectorAll('#study-tool .tab');
    var emptyHtml = out.innerHTML;
    var current = null, result = '';

    function sceneById(id) { return data.scenes.filter(function (s) { return s.id === id; })[0]; }

    function reset() { result = ''; out.innerHTML = emptyHtml; copyBtn.disabled = true; need.textContent = ''; if (afterEl) afterEl.hidden = true; }

    function select(id) {
      current = sceneById(id);
      tabs.forEach(function (t) { t.setAttribute('aria-selected', t.dataset.scene === id ? 'true' : 'false'); });
      ruleBox.textContent = current.rule;
      fieldsBox.textContent = '';
      current.fields.forEach(function (f) {
        var label = document.createElement('label');
        label.setAttribute('for', 'st-' + f[0]);
        label.appendChild(document.createTextNode(f[1]));
        var ctl = document.createElement(f[3] === 'textarea' ? 'textarea' : 'input');
        if (f[3] !== 'textarea') ctl.type = 'text';
        ctl.id = 'st-' + f[0]; ctl.placeholder = f[2]; ctl.dataset.key = f[0]; ctl.dataset.label = f[1];
        label.appendChild(ctl);
        fieldsBox.appendChild(label);
      });
      if (current.confirm) {
        var c = document.createElement('label'); c.className = 'check';
        var box = document.createElement('input'); box.type = 'checkbox'; box.id = 'st-confirm'; box.dataset.label = current.confirm;
        c.appendChild(box); c.appendChild(document.createTextNode(current.confirm));
        fieldsBox.appendChild(c);
      }
      reset();
    }

    tabs.forEach(function (t) { t.addEventListener('click', function () { select(t.dataset.scene); }); });

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var values = { grade: grade.value.trim() }, missing = [];
      if (!values.grade) missing.push(data.grade);
      fieldsBox.querySelectorAll('input[type="text"],textarea').forEach(function (el) {
        values[el.dataset.key] = el.value.trim();
        if (!values[el.dataset.key]) missing.push(el.dataset.label);
      });
      var confirmBox = document.getElementById('st-confirm');
      if (confirmBox && !confirmBox.checked) missing.push(confirmBox.dataset.label);
      if (missing.length) { reset(); need.textContent = data.need + missing.join(data.need.indexOf('：') > -1 ? '、' : ', '); return; }
      need.textContent = '';
      result = current.tpl.replace(/\{(\w+)\}/g, function (m, k) { return values[k] !== undefined ? values[k] : m; });
      out.textContent = result;
      copyBtn.disabled = false; if (afterEl) afterEl.hidden = false;
      out.scrollIntoView({ block: 'nearest' });
    });

    copyBtn.addEventListener('click', function () { if (result) copyText(result, copyBtn, copyBtn.dataset.copied); });

    // "Fill in an example": one worked example per scene, then generate straight away.
    var exBtn = document.getElementById('st-ex');
    if (exBtn && data.ex) {
      exBtn.addEventListener('click', function () {
        var ex = data.ex[current.id];
        if (!ex) return;
        grade.value = ex.grade || '';
        fieldsBox.querySelectorAll('input[type="text"],textarea').forEach(function (el) { el.value = ex[el.dataset.key] || ''; });
        var box = document.getElementById('st-confirm');
        if (box) box.checked = true;
        if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event('submit', { cancelable: true }));
      });
    }
    select(data.scenes[0].id);
  })();

  // Tool pages: copy a ready-to-send message with the page link.
  var shareBtn = document.getElementById('st-share');
  if (shareBtn) shareBtn.addEventListener('click', function () { copyText(shareBtn.dataset.msg, shareBtn.querySelector('span'), shareBtn.dataset.copied); });

  // Tools index: pick what bothers you most, get one tool.
  (function () {
    var box = document.getElementById('pick-data');
    if (!box) return;
    var picks = JSON.parse(box.textContent), out = document.getElementById('pick-out');
    var chips = document.querySelectorAll('#pick-tabs .tab');
    chips.forEach(function (c) {
      c.setAttribute('aria-pressed', 'false');
      c.addEventListener('click', function () {
        var p = picks[c.dataset.pickTool];
        chips.forEach(function (o) { o.setAttribute('aria-pressed', o === c ? 'true' : 'false'); o.setAttribute('aria-selected', o === c ? 'true' : 'false'); });
        document.getElementById('pick-name').textContent = p.name;
        document.getElementById('pick-text').textContent = p.text;
        document.getElementById('pick-go').href = p.href;
        out.hidden = false;
      });
    });
  })();

  // Course page: a course's own button preselects that course in the inquiry form.
  document.querySelectorAll('a[data-pick]').forEach(function (a) {
    a.addEventListener('click', function () {
      var sel = document.getElementById('r-course');
      if (!sel) return;
      for (var i = 0; i < sel.options.length; i++) if (sel.options[i].text === a.dataset.pick) sel.selectedIndex = i;
    });
  });

  document.querySelectorAll('form.gg').forEach(function (form) {
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var lines = [];
      var picked = {};
      form.querySelectorAll('input,select,textarea').forEach(function (el) {
        if (el.type === 'checkbox') {
          if (el.checked) (picked[el.dataset.label] = picked[el.dataset.label] || []).push(el.value);
          return;
        }
        if (el.value.trim()) lines.push(el.dataset.label + ': ' + el.value.trim());
      });
      Object.keys(picked).forEach(function (k) { lines.push(k + ': ' + picked[k].join(', ')); });
      var text = form.dataset.subject + '\n\n' + lines.join('\n');
      var box = form.querySelector('.sent');
      var email = form.dataset.email;

      function show(message, withText) {
        box.textContent = '';
        var head = document.createElement('strong'); head.textContent = form.dataset.head + ' ';
        var msg = document.createElement('span'); msg.textContent = message + (withText ? email : '');
        box.appendChild(head); box.appendChild(msg);
        if (withText) {
          var pre = document.createElement('pre');
          pre.textContent = text; pre.style.cssText = 'white-space:pre-wrap;font:inherit;margin:12px 0 10px;padding:12px;background:#f4f5f2;border:1px solid #d8dce1';
          var btn = document.createElement('button');
          btn.type = 'button'; btn.className = 'copy'; btn.style.marginLeft = '0'; btn.textContent = form.dataset.copy;
          btn.addEventListener('click', function () { copyText(text, btn, form.dataset.copied); });
          box.appendChild(pre); box.appendChild(btn);
        }
        box.classList.add('on');
        box.scrollIntoView({ block: 'nearest' });
      }

      if (form.dataset.endpoint) {
        var data = new FormData(form);
        data.append('_subject', form.dataset.subject);
        fetch(form.dataset.endpoint, { method: 'POST', body: data, headers: { Accept: 'application/json' } })
          .then(function (r) { if (!r.ok) throw new Error('bad status'); show(form.dataset.ok, false); form.reset(); })
          .catch(function () { show(form.dataset.err, true); });
      } else {
        show(form.dataset.mail, true);
        window.location.href = 'mailto:' + email + '?subject=' + encodeURIComponent(form.dataset.subject) +
          '&body=' + encodeURIComponent(lines.join('\n'));
      }
    });
  });
})();
