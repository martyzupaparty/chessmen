// Opened by double-clicking index.html: browsers block the engine and scripts on file:// pages.
// (Kept out of index.html because a Chrome extension page may not run inline scripts.)
if (location.protocol === 'file:') document.body.insertAdjacentHTML('beforeend',
  '<div class="fileproto"><div><h2>Start it with "Start chessmen.bat"</h2>' +
  '<p>This page can\'t run when it\'s opened straight from the folder: your browser blocks the chess engine on files opened this way.</p>' +
  '<p>Close this tab, go back to the chessmen folder and double-click <b>Start chessmen.bat</b>. ' +
  'It opens the tool in your browser. (Mac / Linux: run <code>python3 serve.py</code> in that folder.)</p></div></div>');
