// Progressive extras. The page works without this file: the buttons it shows start out hidden.
(function () {
  // Close the phone menu after a link in it is chosen (it is a plain <details> without this).
  document.querySelectorAll('details.menu a').forEach(function (a) {
    a.addEventListener('click', function () { a.closest('details').open = false; });
  });

  // Copy buttons (the signing fingerprint).
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    var src = document.getElementById(btn.dataset.copy);
    if (!src || !navigator.clipboard) return;
    btn.hidden = false;
    var label = btn.querySelector('span');
    // The button's own text changes silently; a polite status region says the result aloud.
    var status = document.createElement('div');
    status.className = 'vh';
    status.setAttribute('role', 'status');
    btn.parentNode.appendChild(status);
    btn.addEventListener('click', function () {
      navigator.clipboard.writeText(src.textContent.trim()).then(
        function () { label.textContent = 'Copied'; status.textContent = 'Copied to clipboard'; setTimeout(function () { label.textContent = 'Copy'; status.textContent = ''; }, 2000); },
        // Emptied first: a status set to the text it already has is not read out again.
        function () { label.textContent = 'Select and copy'; status.textContent = ''; setTimeout(function () { status.textContent = 'Could not copy. Select the text and copy it.'; }, 50); },
      );
    });
  });

  // The UPI link only does something on Android; elsewhere the code and the ID are enough.
  if (/Android/i.test(navigator.userAgent)) {
    document.querySelectorAll('[data-upi-link]').forEach(function (a) { a.hidden = false; });
  }

  // A link to a closed <details> (or an element inside one, such as #note-1) opens it.
  function openTarget() {
    var t = location.hash && document.getElementById(location.hash.slice(1));
    var d = t && (t.tagName === 'DETAILS' ? t : t.closest('details'));
    if (d) d.open = true;
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a) return;
    var t = document.getElementById(a.getAttribute('href').slice(1));
    var d = t && t.closest('details');
    if (d) d.open = true;
  });
  window.addEventListener('hashchange', openTarget);
  openTarget();

  // Browsers don't scroll to a focused control that is already on screen, even when the sticky header covers it,
  // which happens on Shift+Tab back up the page. Scroll it clear of the header. Only for keyboard focus, so a tap
  // never moves the page. The page's own scroll-behavior decides smooth or instant, so reduce motion is respected.
  var header = document.querySelector('header.top');
  if (header) {
    document.addEventListener('focusin', function (e) {
      var el = e.target;
      if (!el || !el.getBoundingClientRect || header.contains(el) || (el.closest && el.closest('dialog'))) return;
      try { if (!el.matches(':focus-visible')) return; } catch (_) { return; }
      var clear = Math.ceil(header.getBoundingClientRect().height) + 16;
      var top = el.getBoundingClientRect().top;
      if (top >= clear) return;
      window.scrollTo({ top: Math.max(0, Math.round(window.scrollY + top - clear)) });
    });
  }
})();
