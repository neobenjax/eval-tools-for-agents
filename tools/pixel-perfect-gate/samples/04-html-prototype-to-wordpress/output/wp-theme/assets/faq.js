document.querySelectorAll('.faq-btn').forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    const panel = document.getElementById(`faq-panel-${idx + 1}`);
    const open = panel.getAttribute('data-open') === 'true';
    panel.setAttribute('data-open', String(!open));
    btn.setAttribute('aria-expanded', String(!open));
    btn.lastElementChild.textContent = open ? '+' : '-';
  });
});
