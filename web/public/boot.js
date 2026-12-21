// Applies the saved theme before the first paint (no flash of the wrong colours).
(function () {
  var p = {};
  try { p = JSON.parse(localStorage.getItem('tc.prefs') || '{}'); } catch (e) {}
  var looks = ['classic', 'colorful', 'midnight', 'sand'];
  var look = looks.indexOf(p.look) >= 0 ? p.look : 'classic';
  var dark = p.appearance === 'dark' || (p.appearance !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.look = look;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
