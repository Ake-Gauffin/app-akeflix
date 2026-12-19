// Körs före allt annat, så att sidan får rätt utseende och språk direkt utan att blinka till.
(function () {
  var ui = {}; try { ui = JSON.parse(localStorage.getItem('akeflix-ui')) || {}; } catch (e) {}
  var d = document.documentElement, T = ['morkt', 'svart', 'midnatt', 'skog', 'vin', 'plommon', 'kaffe', 'ljust', 'gradde'];
  ui.lang = ui.lang || (/^(sv|nb|nn|no|da)/i.test(navigator.language || '') ? 'sv' : 'en');
  if (T.indexOf(ui.theme) < 0) ui.theme = 'morkt'; // äldre teman blir det mörka
  ui.accent = ui.accent || 'orange'; if (!/^(albert|nunito|serif)$/.test(ui.font)) ui.font = 'urbanist';
  ui.apply = function () { d.dataset.theme = ui.theme; d.dataset.tone = /^(ljust|gradde)$/.test(ui.theme) ? 'ljus' : 'mork'; d.dataset.accent = ui.accent; d.dataset.font = ui.font; d.lang = ui.lang; d.classList.toggle('calm', !!ui.calm); };
  ui.apply(); window.AKEFLIX_UI = ui;
})();
