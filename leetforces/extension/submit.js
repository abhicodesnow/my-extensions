// In the tab LeetForces opened to submit: fills in Codeforces' form, sends it once, and reports back. In any other tab it does nothing.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), tell = (m) => chrome.runtime.sendMessage({ tab: m });
const COMPILERS = { cpp17: [/G\+\+17/], cpp20: [/G\+\+20/], cpp23: [/G\+\+23/], py: [/PyPy 3.*64/i, /PyPy 3/i, /^Python 3/i] };

(async () => {
  const job = await tell('job'); if (!job) return;
  const area = document.querySelector('#sourceCodeTextarea, textarea[name=source]'), form = area?.form, compiler = form?.querySelector('[name=programTypeId]'), button = form?.querySelector('.submit, [type=submit]');
  if (job.sent) { // where Codeforces went after sending
    if (form) return tell({ done: { error: [...document.querySelectorAll('.error')].map((x) => x.textContent.trim()).find(Boolean) ?? 'Codeforces didn’t take it.' } });
    const row = [...document.querySelectorAll('tr[data-submission-id]')].find((t) => t.querySelector('a[href*="/problem/"]')?.pathname.split('/').pop() === job.index);
    return tell({ done: { id: row ? +row.dataset.submissionId : 0 } });
  }
  if (!compiler || !button) return tell({ show: 'Codeforces didn’t show its submit form. See what it says in the tab it opened.' });
  if (document.readyState !== 'complete') await Promise.race([new Promise((r) => addEventListener('load', r, { once: true })), sleep(1500)]); // lets the page set its form up
  const choice = COMPILERS[job.lang].map((c) => [...compiler.options].find((o) => c.test(o.textContent))).find(Boolean);
  if (choice) compiler.value = choice.value;
  for (const [field, value] of [['submittedProblemIndex', job.index], ['submittedProblemCode', `${job.round}${job.index}`]]) { const x = form.querySelector(`[name=${field}]`); if (x && x.type !== 'hidden') x.value = value; }
  // Codeforces has its own editor on that page; switched off, the plain box is what gets sent.
  const plain = document.querySelector('#toggleEditorCheckbox'); if (plain && !plain.checked) plain.click();
  area.value = job.code; area.dispatchEvent(new Event('change', { bubbles: true }));
  form.addEventListener('submit', () => { tell('sent'); }); // also when you press Submit there yourself
  if (!choice) return tell({ show: 'Codeforces doesn’t offer this language here. Choose one in the tab it opened and press Submit there.' });
  const human = () => { const t = form.querySelector('[name="cf-turnstile-response"]'); return t ? !!t.value : !form.querySelector('.cf-turnstile, [data-sitekey]'); };
  for (let i = 0; i < 25 && !human(); i++) await sleep(200); // it often answers by itself
  if (!human()) { tell({ show: 'Codeforces wants to check that you’re human. Tick its box and your code is sent.' }); while (!human()) await sleep(300); }
  if ((await tell('job'))?.sent) return; // you already pressed Submit there
  await tell('sent'); button.disabled = false; button.click();
})();
