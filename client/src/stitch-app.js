    'use strict';
    (function () {
      const registry = new Map();
      let nextKey = 1;
      const $ = (id) => document.getElementById(id);

      const state = {
        activeTab: 'analysis',
        sessionId: null,
        classification: null,
        requirements: null,
        questions: [],
        followUps: [],
        answers: {},
        brief: null
      };

      const SAMPLES = [
        { label: 'E-commerce', request: 'Build an ecommerce website for a small fashion brand with a product catalogue, size variants, a shopping cart, online payments through Stripe and customer accounts. Budget $8000, launch in 8 weeks.' },
        { label: 'Food delivery', request: 'We want a food delivery app for our city with restaurant menus, a cart, UPI payments and live rider tracking. Restaurants manage their own menus through an admin panel. Launch in 3 months.' },
        { label: 'School system', request: 'Create a school management system for a private school with 800 students. Teachers need to mark daily attendance, manage exams and results, and parents should receive SMS reminders.' },
        { label: 'AI chatbot', request: 'Build an AI chatbot that answers questions from our PDF documents using retrieval-augmented generation. It should cite sources and include an admin evaluation dashboard.' },
        { label: 'Portfolio', request: 'I need a personal portfolio website to showcase my design work and case studies, with a project gallery, about me section, testimonials and a contact form.' },
        { label: 'Analytics', request: 'We need an analytics dashboard showing sales KPIs with charts and date-range filters from our PostgreSQL database. Only managers should see revenue metrics.' }
      ];

      function escapeHtml(v) {
        return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
      }

      function evidenceText(ev) {
        if (!ev) return '';
        return typeof ev === 'string' ? ev : (ev.quotation || '');
      }

      function prettyCategory(cat) {
        return String(cat ?? '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      }

      function registerCopy(text, label) {
        const key = `copy-${nextKey++}`;
        registry.set(key, { text: String(text ?? ''), label: String(label ?? 'content') });
        return key;
      }

      function copyIconHtml(key, label) {
        return `<button type="button" class="inline-grid place-items-center w-7 h-7 rounded-sm text-atelier-muted hover:bg-atelier-surface-alt hover:text-atelier-primary" data-copy-key="${escapeHtml(key)}" aria-label="Copy ${escapeHtml(label)}" title="Copy ${escapeHtml(label)}"><span class="material-symbols-outlined text-[15px]" aria-hidden="true">content_copy</span></button>`;
      }

      function copyButtonHtml(key, label, cls) {
        return `<button type="button" class="inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 font-label text-label-sm transition-colors ${cls}" data-copy-key="${escapeHtml(key)}" aria-label="Copy ${escapeHtml(label)}"><span class="material-symbols-outlined text-[14px]" aria-hidden="true">content_copy</span><span>${escapeHtml(label)}</span></button>`;
      }

      function toast(message, kind, action) {
        const region = $('br-toast-region');
        if (!region) return;
        const item = document.createElement('div');
        const bg = kind === 'error' ? 'bg-atelier-error-fg text-atelier-on-primary' : 'bg-atelier-ink text-atelier-on-primary';
        item.className = `flex items-center gap-3 min-w-[220px] max-w-[360px] rounded-sm px-4 py-2.5 font-body text-body-sm shadow-lg ${bg}`;
        const span = document.createElement('span');
        span.textContent = message;
        item.appendChild(span);
        if (action) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ml-auto font-label text-label-sm underline';
          btn.textContent = action.label;
          btn.onclick = () => { action.run(); item.remove(); };
          item.appendChild(btn);
        }
        region.appendChild(item);
        while (region.children.length > 3) region.firstElementChild.remove();
        setTimeout(() => item.remove(), action ? 6000 : 3000);
      }

      async function writeClipboard(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
        }
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (_) {}
        ta.remove();
        return ok;
      }

      function switchTab(tabName) {
        state.activeTab = tabName;
        document.querySelectorAll('[data-tab-panel]').forEach((panel) => {
          panel.hidden = panel.dataset.tabPanel !== tabName;
        });
        document.querySelectorAll('[data-tab-btn]').forEach((btn) => {
          const active = btn.dataset.tabBtn === tabName;
          const span = btn.dataset.tabBtn === 'brief' ? 'col-span-2 sm:col-span-1 ' : '';
          btn.className = active
            ? `${span}flex-1 min-w-[120px] inline-flex items-center justify-center gap-2 rounded-sm px-3 py-2 font-label text-label-lg bg-atelier-primary text-atelier-on-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-atelier-primary transition-colors duration-150`
            : `${span}flex-1 min-w-[120px] inline-flex items-center justify-center gap-2 rounded-sm px-3 py-2 font-label text-label-lg text-atelier-muted hover:bg-atelier-surface-alt hover:text-atelier-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-atelier-primary transition-colors duration-150`;
        });
      }

      function buildClientMessage() {
        const greeting = $('greeting-input').value.trim() || 'Hi! Thanks for sharing your project idea.';
        const closing = $('closing-input').value.trim() || 'Thank you! Looking forward to your response.';
        const groups = new Map();
        for (const q of [...state.questions, ...state.followUps]) {
          const cat = q.category || 'General';
          if (!groups.has(cat)) groups.set(cat, []);
          groups.get(cat).push(q.text);
        }
        const sections = [...groups.entries()].map(([cat, items]) => `${cat.toUpperCase()}\n${items.map((t, i) => `${i + 1}. ${t}`).join('\n')}`).join('\n\n');
        return [greeting, '', "I'd like to clarify a few details:", '', sections || '(Run project analysis to populate questions)', '', closing].join('\n');
      }

      function renderMessagePreview(forceReset) {
        if (forceReset) state.messageDirty = false;
        const el = $('message-preview');
        if (!state.messageDirty) {
          el.value = buildClientMessage();
        }
        const msg = el.value;
        const key = registerCopy(msg, 'full message');
        $('copy-message-slot').innerHTML = copyButtonHtml(key, 'Copy full message', 'bg-atelier-primary text-atelier-on-primary hover:bg-atelier-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-atelier-primary');
        if ($('reset-message-btn')) $('reset-message-btn').hidden = !state.messageDirty;
      }

      function renderAnalysis() {
        const has = Boolean(state.classification && state.requirements);
        $('analysis-empty').hidden = has;
        $('analysis-content').hidden = !has;
        if (!has) { $('summary-copy-slot').innerHTML = ''; $('requirements-toolbar').innerHTML = ''; return; }

        const summaryKey = registerCopy(JSON.stringify(state.requirements, null, 2), 'project summary');
        $('summary-copy-slot').innerHTML = copyButtonHtml(summaryKey, 'Copy summary', 'border border-atelier-border bg-atelier-surface text-atelier-ink hover:bg-atelier-surface-alt');

        const c = state.classification;
        const r = state.requirements;
        const pct = Math.round((c.confidence ?? 0) * 100);
        $('category-name').textContent = prettyCategory(c.category);
        $('confidence-value').textContent = `${pct}%`;
        $('confidence-fill').style.width = `${pct}%`;
        $('category-rationale').textContent = c.rationale || '';
        const badge = {
          confirmed: 'bg-atelier-confirmed-bg text-atelier-confirmed-fg border-atelier-confirmed-fg/20',
          unclear: 'bg-atelier-unclear-bg text-atelier-unclear-fg border-atelier-unclear-fg/20',
          missing: 'bg-atelier-missing-bg text-atelier-missing-fg border-atelier-border'
        };

        const objEv = evidenceText(r.objective?.evidence);
        const objSt = ['confirmed', 'unclear', 'missing'].includes(r.objective?.status) ? r.objective.status : 'missing';
        const objBadge = $('objective-status');
        if (objBadge) {
          objBadge.className = `rounded-sm border px-2 py-0.5 font-label text-label-sm uppercase ${badge[objSt]}`;
          objBadge.textContent = objSt;
          objBadge.hidden = false;
        }
        $('objective-text').textContent = r.objective?.value || 'Not stated by the client.';
        $('objective-evidence').hidden = !objEv;
        $('objective-evidence').textContent = objEv ? `Evidence: "${objEv}"` : '';

        const rows = [
          ['Target audience', r.targetAudience],
          ...(r.features || []).map((f) => [f.label, f]),
          ['Deliverables', r.deliverables],
          ['Design expectations', r.designExpectations],
          ['Technical preferences', r.technicalPreferences],
          ['Budget', r.budget],
          ['Timeline', r.timeline],
          ['Constraints', r.constraints]
        ].filter(([, req]) => req);

        $('requirements-list').innerHTML = rows.map(([label, req]) => {
          const st = ['confirmed', 'unclear', 'missing'].includes(req.status) ? req.status : 'missing';
          const ev = evidenceText(req.evidence);
          const key = registerCopy(`${label}: ${req.value || 'Not stated yet'}`, `${label} requirement`);
          return `
            <div class="py-3 flex items-start justify-between gap-4">
              <div class="min-w-0">
                <div class="font-label text-label-lg text-atelier-ink">${escapeHtml(label)}</div>
                ${req.value ? `<div class="font-body text-body-sm text-atelier-muted">${escapeHtml(req.value)}</div>` : ''}
                ${ev ? `<div class="font-mono text-mono-sm text-atelier-muted">Evidence: "${escapeHtml(ev)}"</div>` : ''}
              </div>
              <div class="flex items-center gap-2 shrink-0">
                ${copyIconHtml(key, `${label} requirement`)}
                <span class="rounded-sm border px-2 py-0.5 font-label text-label-sm uppercase ${badge[st]}">${st}</span>
              </div>
            </div>`;
        }).join('');

        $('requirements-toolbar').innerHTML = ['confirmed', 'unclear', 'missing'].map((st) => {
          const items = rows.filter(([, req]) => req.status === st).map(([label, req]) => `${label}: ${req.value || 'Not stated'}`);
          const key = registerCopy(`${st.toUpperCase()}\n${items.join('\n')}`, `${st} requirements`);
          return copyButtonHtml(key, `Copy ${st}`, 'border border-atelier-border bg-atelier-ground text-atelier-muted hover:text-atelier-primary');
        }).join('');
      }

      function renderQuestionGroups(questions, listId, emptyId) {
        const list = $(listId);
        $(emptyId).hidden = questions.length > 0;
        list.hidden = questions.length === 0;
        if (!questions.length) { list.innerHTML = ''; return; }

        const groups = new Map();
        for (const q of questions) {
          const cat = q.category || 'General';
          if (!groups.has(cat)) groups.set(cat, []);
          groups.get(cat).push(q);
        }

        const prioBadge = {
          Critical: 'bg-atelier-error-bg text-atelier-error-fg border-atelier-error-fg/20',
          Important: 'bg-atelier-unclear-bg text-atelier-unclear-fg border-atelier-unclear-fg/20',
          Optional: 'bg-atelier-missing-bg text-atelier-missing-fg border-atelier-border'
        };

        list.innerHTML = [...groups.entries()].map(([cat, items]) => {
          const key = registerCopy(items.map((q, i) => `${i + 1}. ${q.text}`).join('\n'), `${cat} questions`);
          return `
            <div>
              <div class="px-4 py-2.5 bg-atelier-surface-alt border-b border-atelier-border flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="font-label text-label-lg text-atelier-ink">${escapeHtml(cat)}</span>
                  <span class="font-mono text-mono-sm text-atelier-muted tabular-nums">(${items.length})</span>
                </div>
                ${copyButtonHtml(key, 'Copy section', 'bg-atelier-surface border border-atelier-border text-atelier-muted hover:text-atelier-primary')}
              </div>
              <div class="divide-y divide-atelier-border">
                ${items.map((q) => {
                  const ans = state.answers[q.id] || '';
                  return `
                    <article class="p-4 flex flex-col gap-2 bg-atelier-surface">
                      <div class="flex items-center justify-between gap-2">
                        <span class="rounded-sm border px-2 py-0.5 font-label text-label-sm uppercase ${prioBadge[q.priority] || prioBadge.Optional}">${escapeHtml(q.priority)}</span>
                        ${copyIconHtml(registerCopy(q.text, 'question'), 'question')}
                      </div>
                      <p class="font-title text-title-md text-atelier-ink">${escapeHtml(q.text)}</p>
                      <p class="font-body text-body-sm text-atelier-muted">Why it matters: ${escapeHtml(q.reason)}</p>
                      <div class="flex items-center gap-2 pt-1">
                        <input id="answer-${escapeHtml(q.id)}" type="text" value="${escapeHtml(ans)}" placeholder="Type the client's answer…" class="flex-1 rounded-sm border border-atelier-border bg-atelier-ground px-3 py-1.5 font-body text-body-sm text-atelier-ink focus:border-atelier-primary focus:ring-2 focus:ring-atelier-primary/15 focus:outline-none" />
                        <button type="button" data-answer-qid="${escapeHtml(q.id)}" class="rounded-sm border border-atelier-border bg-atelier-surface px-3 py-1.5 font-label text-label-sm text-atelier-ink hover:border-atelier-primary hover:text-atelier-primary transition-colors duration-150">${ans ? 'Update' : 'Save'}</button>
                      </div>
                      <span data-saved-qid="${escapeHtml(q.id)}" class="font-label text-label-sm text-atelier-confirmed-fg" ${ans ? '' : 'hidden'}>Saved to session</span>
                    </article>`;
                }).join('')}
              </div>
            </div>`;
        }).join('');
      }

      function renderQuestions() {
        const term = ($('question-search')?.value || '').trim().toLowerCase();
        const shown = term ? state.questions.filter((q) => q.text.toLowerCase().includes(term) || q.category.toLowerCase().includes(term)) : state.questions;
        $('question-count').textContent = `${shown.length} of ${state.questions.length} question${state.questions.length === 1 ? '' : 's'}`;
        $('tab-q-badge').textContent = String(state.questions.length);
        renderQuestionGroups(shown, 'questions-list', 'questions-empty');
      }

      function renderFollowUps() {
        renderQuestionGroups(state.followUps, 'followups-list', 'followups-empty');
      }

      function renderBrief() {
        const has = Boolean(state.brief);
        $('brief-empty').hidden = has;
        $('brief-content').hidden = !has;
        const editBtn = $('brief-edit-btn');
        if (editBtn) {
          editBtn.disabled = !has;
          editBtn.innerHTML = state.editingBrief
            ? '<span class="material-symbols-outlined text-[16px]" aria-hidden="true">close</span><span>Cancel edit</span>'
            : '<span class="material-symbols-outlined text-[16px]" aria-hidden="true">edit</span><span>Edit brief</span>';
        }
        if (!has) { $('brief-copy-slot').innerHTML = ''; return; }
        const b = state.brief;
        const fullText = [
          'PROJECT OVERVIEW', b.overview || '',
          '', 'CONFIRMED REQUIREMENTS', ...(b.confirmedRequirements || []).map((x, i) => `${i + 1}. ${x}`),
          '', 'UNCLEAR REQUIREMENTS', ...(b.unclearRequirements || []).map((x, i) => `${i + 1}. ${x}`),
          '', 'MISSING REQUIREMENTS', ...(b.missingRequirements || []).map((x, i) => `${i + 1}. ${x}`),
          '', 'DELIVERABLES', ...(b.deliverables || []).map((x, i) => `${i + 1}. ${x}`),
          '', 'POTENTIAL RISKS', ...(b.risks || []).map((x, i) => `${i + 1}. ${x}`)
        ].join('\n');
        const key = registerCopy(fullText, 'full brief');
        $('brief-copy-slot').innerHTML = copyButtonHtml(key, 'Copy full brief', 'border border-atelier-border bg-atelier-surface text-atelier-ink hover:bg-atelier-surface-alt');

        if (state.editingBrief) {
          const area = (id, label, lines) => `
            <div class="flex flex-col gap-1.5">
              <label for="${id}" class="font-label text-label-sm uppercase text-atelier-ink">${escapeHtml(label)} <span class="font-mono text-atelier-muted normal-case">(one per line)</span></label>
              <textarea id="${id}" rows="4" class="w-full rounded-sm border border-atelier-border bg-atelier-ground p-3 font-body text-body-sm text-atelier-ink focus:border-atelier-primary focus:ring-2 focus:ring-atelier-primary/15 focus:outline-none">${escapeHtml((lines || []).join('\n'))}</textarea>
            </div>`;
          $('brief-content').innerHTML = `
            <div class="flex flex-col gap-4 rounded-sm border border-atelier-border bg-atelier-surface-alt p-5">
              <div class="flex flex-col gap-1.5">
                <label for="edit-brief-overview" class="font-label text-label-sm uppercase text-atelier-ink">Project overview</label>
                <textarea id="edit-brief-overview" rows="3" class="w-full rounded-sm border border-atelier-border bg-atelier-ground p-3 font-body text-body-md text-atelier-ink focus:border-atelier-primary focus:ring-2 focus:ring-atelier-primary/15 focus:outline-none">${escapeHtml(b.overview || '')}</textarea>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                ${area('edit-brief-confirmed', 'Confirmed requirements', b.confirmedRequirements)}
                ${area('edit-brief-unclear', 'Unclear requirements', b.unclearRequirements)}
                ${area('edit-brief-missing', 'Missing requirements', b.missingRequirements)}
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${area('edit-brief-deliverables', 'Deliverables', b.deliverables)}
                ${area('edit-brief-risks', 'Potential risks', b.risks)}
              </div>
              <div class="flex items-center justify-end gap-2 pt-2 border-t border-atelier-border">
                <button id="cancel-brief-edit-btn" type="button" class="rounded-sm border border-atelier-border bg-atelier-surface px-4 py-2 font-label text-label-sm text-atelier-ink hover:bg-atelier-surface-alt">Cancel</button>
                <button id="save-brief-edit-btn" type="button" class="inline-flex items-center gap-1.5 rounded-sm bg-atelier-primary text-atelier-on-primary px-4 py-2 font-label text-label-sm hover:bg-atelier-primary-hover">
                  <span class="material-symbols-outlined text-[16px]" aria-hidden="true">check</span>
                  <span>Save brief changes</span>
                </button>
              </div>
            </div>`;
          return;
        }

        const panel = (title, items, dotClass) => `
          <div class="rounded-sm border border-atelier-border bg-atelier-ground p-4 flex flex-col gap-2">
            <h4 class="font-label text-label-sm uppercase text-atelier-ink flex items-center gap-2">
              <span class="w-2 h-2 rounded-full ${dotClass}" aria-hidden="true"></span>
              <span>${escapeHtml(title)}</span>
            </h4>
            <ul class="list-disc pl-4 flex flex-col gap-1 font-body text-body-sm text-atelier-muted">
              ${(items || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('') || '<li class="italic">None.</li>'}
            </ul>
          </div>`;

        $('brief-content').innerHTML = `
          <div class="rounded-sm bg-atelier-primary text-atelier-on-primary p-5 flex flex-col gap-1.5">
            <span class="font-mono text-mono-sm uppercase opacity-80">Project overview</span>
            <p class="font-body text-body-md">${escapeHtml(b.overview)}</p>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            ${panel('Confirmed requirements', b.confirmedRequirements, 'bg-atelier-confirmed-fg')}
            ${panel('Unclear requirements', b.unclearRequirements, 'bg-atelier-unclear-fg')}
            ${panel('Missing requirements', b.missingRequirements, 'bg-atelier-border')}
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${panel('Deliverables', b.deliverables, 'bg-atelier-primary')}
            ${panel('Potential risks', b.risks, 'bg-atelier-accent')}
          </div>`;
      }

      function syncButtons() {
        $('followup-btn').disabled = !state.sessionId;
        $('brief-btn').disabled = !state.sessionId;
        $('brief-btn').title = 'Generate brief';
        if ($('brief-edit-btn')) $('brief-edit-btn').disabled = !state.brief;
      }

      async function analyseProject() {
        const req = $('request-input').value.trim();
        if (req.length < 10) {
          $('error-banner').textContent = 'Please describe the project in at least 10 characters before analysing.';
          $('error-banner').hidden = false;
          return;
        }
        $('error-banner').hidden = true;
        try {
          const res = await fetch('/api/project/analyse', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ request: req }) });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data?.error?.message || `Request failed (HTTP ${res.status})`);
          state.sessionId = data.sessionId;
          state.classification = data.classification;
          state.requirements = data.requirements;
          const qRes = await fetch('/api/project/questions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: state.sessionId, limit: 12 }) });
          const qData = await qRes.json().catch(() => ({}));
          if (!qRes.ok) throw new Error(qData?.error?.message || `Failed to load questions (HTTP ${qRes.status})`);
          state.questions = qData.questions || [];
          $('session-chip').textContent = `Session ${String(state.sessionId).slice(0, 8)}`;
          $('session-chip').hidden = false;
          state.followUps = [];
          state.answers = {};
          state.brief = null;
          renderAnalysis(); renderQuestions(); renderFollowUps(); renderBrief(); renderMessagePreview(true); syncButtons();
          switchTab('analysis');
          toast('Project analysed', 'success');
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to analyse project.';
          $('error-banner').textContent = msg;
          $('error-banner').hidden = false;
          toast(msg, 'error');
        }
      }

      async function generateFollowUps() {
        $('error-banner').hidden = true;
        try {
          const res = await fetch('/api/project/follow-up', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: state.sessionId }) });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data?.error?.message || `Request failed (HTTP ${res.status})`);
          state.followUps = data.questions || [];
          renderFollowUps(); renderMessagePreview(true);
          toast('Follow-ups generated', 'success');
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to generate follow-ups.';
          $('error-banner').textContent = msg;
          $('error-banner').hidden = false;
          toast(msg, 'error');
        }
      }

      async function generateBrief() {
        $('error-banner').hidden = true;
        try {
          const res = await fetch('/api/project/brief', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: state.sessionId }) });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data?.error?.message || `Request failed (HTTP ${res.status})`);
          state.brief = data.brief;
          renderBrief();
          syncButtons();
          toast('Final brief generated', 'success');
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to generate final brief.';
          $('error-banner').textContent = msg;
          $('error-banner').hidden = false;
          toast(msg, 'error');
        }
      }

      // Init samples & events
      $('samples').innerHTML = SAMPLES.map((s, i) =>
        `<button type="button" data-sample="${i}" class="rounded-sm border border-atelier-border bg-atelier-ground px-2.5 py-1 font-label text-label-sm text-atelier-muted hover:border-atelier-primary hover:text-atelier-primary transition-colors duration-150">${escapeHtml(s.label)}</button>`
      ).join('');

      $('samples').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-sample]');
        if (!btn) return;
        const s = SAMPLES[Number(btn.dataset.sample)];
        if (!s) return;
        $('request-input').value = s.request;
        $('char-count').textContent = `${s.request.length} characters`;
        $('error-banner').hidden = true;
      });

      document.querySelectorAll('[data-tab-btn]').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tabBtn));
      });

      $('request-input').addEventListener('input', () => { $('char-count').textContent = `${$('request-input').value.length} characters`; });
      $('greeting-input').addEventListener('input', () => renderMessagePreview(true));
      $('closing-input').addEventListener('input', () => renderMessagePreview(true));
      $('message-preview').addEventListener('input', () => {
        state.messageDirty = true;
        renderMessagePreview(false);
      });
      $('reset-message-btn').addEventListener('click', () => renderMessagePreview(true));
      $('question-search').addEventListener('input', renderQuestions);
      $('analyse-btn').addEventListener('click', analyseProject);
      $('followup-btn').addEventListener('click', generateFollowUps);
      $('brief-btn').addEventListener('click', generateBrief);
      $('brief-edit-btn').addEventListener('click', () => {
        if (!state.brief) return;
        state.editingBrief = !state.editingBrief;
        renderBrief();
      });

      $('brief-content').addEventListener('click', (e) => {
        if (e.target.closest('#cancel-brief-edit-btn')) {
          state.editingBrief = false;
          renderBrief();
          return;
        }
        if (e.target.closest('#save-brief-edit-btn')) {
          const splitLines = (id) => ($(id)?.value || '').split('\n').map((s) => s.trim()).filter(Boolean);
          state.brief = {
            overview: ($('edit-brief-overview')?.value || '').trim(),
            confirmedRequirements: splitLines('edit-brief-confirmed'),
            unclearRequirements: splitLines('edit-brief-unclear'),
            missingRequirements: splitLines('edit-brief-missing'),
            deliverables: splitLines('edit-brief-deliverables'),
            risks: splitLines('edit-brief-risks')
          };
          state.editingBrief = false;
          renderBrief();
          toast('Final brief updated', 'success');
        }
      });

      $('reset-btn').addEventListener('click', () => {
        const dialog = $('br-confirm-dialog');
        $('br-confirm-title').textContent = 'Reset project?';
        $('br-confirm-message').textContent = 'This clears the analysis, questions, answers, notes and brief. Type “reset” to confirm.';
        $('br-confirm-typed').hidden = false;
        $('br-confirm-word').textContent = 'reset';
        $('br-confirm-input').value = '';
        $('br-confirm-accept').disabled = true;
        $('br-confirm-input').oninput = () => { $('br-confirm-accept').disabled = $('br-confirm-input').value.trim().toLowerCase() !== 'reset'; };
        dialog.onclose = async () => {
          if (dialog.returnValue !== 'confirm') return;
          if (state.sessionId && state.sessionId !== 'sess_7c91e3b4') {
            try {
              await fetch('/api/project/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: state.sessionId }) });
            } catch (_) {}
          }
          state.sessionId = null; state.classification = null; state.requirements = null;
          state.questions = []; state.followUps = []; state.answers = {}; state.brief = null;
          ['request-input', 'notes-input', 'greeting-input', 'closing-input', 'question-search'].forEach((id) => { $(id).value = ''; });
          $('char-count').textContent = '0 characters';
          $('session-chip').hidden = true;
          renderAnalysis(); renderQuestions(); renderFollowUps(); renderBrief(); renderMessagePreview(true); syncButtons();
          toast('Project reset', 'info');
        };
        dialog.showModal();
      });

      document.addEventListener('click', async (e) => {
        const copyBtn = e.target.closest('[data-copy-key]');
        if (copyBtn) {
          const entry = registry.get(copyBtn.dataset.copyKey);
          if (entry) {
            const ok = await writeClipboard(entry.text);
            toast(ok ? `Copied ${entry.label}` : 'Select text to copy manually', ok ? 'success' : 'error');
          }
          return;
        }
        const clearBtn = e.target.closest('[data-clear-field]');
        if (clearBtn) {
          const f = $(clearBtn.dataset.clearField);
          if (!f || !f.value.trim()) { toast(`Nothing to clear in ${clearBtn.dataset.clearLabel}`, 'info'); return; }
          const prev = f.value; f.value = '';
          f.dispatchEvent(new Event('input', { bubbles: true }));
          toast(`${clearBtn.dataset.clearLabel} cleared`, 'success', { label: 'Undo', run: () => { f.value = prev; f.dispatchEvent(new Event('input', { bubbles: true })); } });
          return;
        }
        const ansBtn = e.target.closest('[data-answer-qid]');
        if (ansBtn) {
          const qid = ansBtn.dataset.answerQid;
          const inp = $(`answer-${qid}`);
          const val = inp ? inp.value.trim() : '';
          if (!val) { toast('Enter an answer first', 'error'); return; }
          if (state.sessionId && state.sessionId !== 'sess_7c91e3b4') {
            ansBtn.disabled = true;
            try {
              const res = await fetch('/api/project/answer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId: state.sessionId, questionId: qid, answer: val })
              });
              if (res.ok) {
                const data = await res.json();
                if (data.requirements) { state.requirements = data.requirements; renderAnalysis(); }
              }
            } catch (_) {} finally {
              ansBtn.disabled = false;
            }
          }
          state.answers[qid] = val;
          const badge = document.querySelector(`[data-saved-qid="${qid}"]`);
          if (badge) badge.hidden = false;
          ansBtn.textContent = 'Update';
          toast('Answer saved to session', 'success');
        }
      });

      $('session-chip').hidden = true;
      fetch('/health').then((r) => r.ok ? r.json() : null).then((h) => {
        if (!h) return;
        const pill = $('mode-pill');
        if (pill) {
          const label = h.mode === 'live' ? `Live · ${h.model || 'Gemini'}` : 'Mock mode';
          pill.querySelector('span:last-child').textContent = label;
        }
      }).catch(() => {});

      renderAnalysis();
      renderQuestions();
      renderFollowUps();
      renderBrief();
      renderMessagePreview();
      syncButtons();
    })();
