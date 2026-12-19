// Körs före allt annat, så att sidan får rätt färger och språk direkt utan att blinka till.
(function () {
  var ui = {}; try { ui = JSON.parse(localStorage.getItem('akeflix-ui')) || {}; } catch (e) {}
  var d = document.documentElement;
  ui.lang = ui.lang || (/^(sv|nb|nn|no|da)/i.test(navigator.language || '') ? 'sv' : 'en');
  ui.theme = ui.theme || 'norrsken';
  d.lang = ui.lang; d.dataset.theme = ui.theme; d.classList.toggle('calm', !!ui.calm);
  window.AKEFLIX_UI = ui;
})();
