import http from 'node:http';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const UNSELECTED_STYLE = 'mask-image: url("https://i.instagram.com/static/images/bloks/icons/generated/circle__outline__24-4x.png"); width: 24px; height: 24px; background-color: rgb(0, 0, 0);';
const SELECTED_STYLE = 'mask-image: url("https://i.instagram.com/static/images/bloks/icons/generated/circle-check__filled__24-4x.png"); width: 24px; height: 24px; background-color: rgb(0, 0, 0);';
const ERROR_TEXT = 'There was a problem with removing some or all of your content. Try removing it again.';

const LOGIN_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Mock Instagram</title>
</head>
<body>
<button id="mock-login">Log in</button>
<script>
document.getElementById('mock-login').addEventListener('click', function () {
  document.cookie = 'sessionid=mock-session; Path=/';
  window.location.href = '/';
});
</script>
</body>
</html>
`;

const ROOT_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Mock Instagram</title>
</head>
<body>
<h1>Mock Instagram</h1>
</body>
</html>
`;

const activityHtml = ({ mode, variant, actionText, emptyText, renderDelayMs }) => {
  const selectLabel = variant === 'renamed' ? 'Choose' : 'Select';
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Mock Instagram</title>
</head>
<body>
<header>
<span id="mock-select">${selectLabel}</span>
</header>
<main>
<div id="mock-list"></div>
</main>
<div id="mock-dialog" role="dialog" style="display:none"></div>
<script>
(function () {
  var mode = '${mode}';
  var actionText = '${actionText}';
  var emptyText = "${emptyText}";
  var selectLabel = '${selectLabel}';
  var renderDelay = ${renderDelayMs};

  var selectButton = document.getElementById('mock-select');
  var listEl = document.getElementById('mock-list');
  var dialogEl = document.getElementById('mock-dialog');

  var selectMode = false;
  var selected = [];
  var currentItems = [];
  var rendered = false;

  var CONFIRM_HTML = '<div><div id="mock-dialog-title">Remove your content?</div><button id="mock-confirm" type="button"><div>${actionText}</div></button><button id="mock-cancel" type="button"><div>Cancel</div></button></div>';
  var ERROR_HTML = '<div><div id="mock-error-text">' + '${ERROR_TEXT}' + '</div><button id="mock-error-ok" type="button"><div>OK</div></button></div>';

  function checkboxStyle(isChecked) {
    var image = isChecked
      ? 'https://i.instagram.com/static/images/bloks/icons/generated/circle-check__filled__24-4x.png'
      : 'https://i.instagram.com/static/images/bloks/icons/generated/circle__outline__24-4x.png';
    return 'mask-image: url("' + image + '"); width: 24px; height: 24px; background-color: rgb(0, 0, 0);';
  }

  function renderRows(items) {
    listEl.innerHTML = '';
    currentItems = items;
    rendered = true;
    selected = [];
    if (items.length === 0) {
      var emptyEl = document.createElement('span');
      emptyEl.id = 'mock-empty';
      emptyEl.textContent = emptyText;
      listEl.appendChild(emptyEl);
      selectMode = false;
      selectButton.remove();
    } else {
      for (var i = 0; i < items.length; i++) {
        var row = document.createElement('div');
        row.setAttribute('data-item-id', items[i].id);
        if (selectMode) {
          var box = document.createElement('div');
          box.className = 'mock-checkbox';
          box.setAttribute('data-item-id', items[i].id);
          box.setAttribute('style', checkboxStyle(false));
          box.addEventListener('click', function (event) {
            toggleItem(event.target.getAttribute('data-item-id'));
          });
          row.appendChild(box);
        }
        listEl.appendChild(row);
      }
    }
    updateFooter();
  }

  function toggleItem(id) {
    var index = selected.indexOf(id);
    if (index === -1) {
      selected.push(id);
      setChecked(id, true);
    } else {
      selected.splice(index, 1);
      setChecked(id, false);
    }
    updateFooter();
  }

  function setChecked(id, isChecked) {
    var boxes = listEl.querySelectorAll('div.mock-checkbox');
    for (var i = 0; i < boxes.length; i++) {
      if (boxes[i].getAttribute('data-item-id') === id) {
        boxes[i].setAttribute('style', checkboxStyle(isChecked));
      }
    }
  }

  function updateFooter() {
    var show = selectMode && selected.length > 0;
    var existingFooter = document.getElementById('mock-footer');
    if (show) {
      if (!existingFooter) {
        var footer = document.createElement('footer');
        footer.id = 'mock-footer';
        footer.innerHTML = '<span id="mock-action">' + actionText + '</span>';
        document.body.appendChild(footer);
      }
    } else {
      if (existingFooter) { existingFooter.remove(); }
    }
  }

  function enterSelectMode() {
    selectMode = true;
    selected = [];
    var existingSelect = document.getElementById('mock-select');
    if (existingSelect) {
      existingSelect.textContent = 'Cancel';
    } else {
      var header = document.querySelector('header');
      var newSpan = document.createElement('span');
      newSpan.id = 'mock-select';
      newSpan.textContent = 'Cancel';
      header.appendChild(newSpan);
      selectButton = newSpan;
    }
    if (currentItems.length > 0) {
      renderRows(currentItems);
    } else {
      fetchItems();
    }
  }

  function exitSelectMode() {
    selectMode = false;
    selected = [];
    var existingSelect = document.getElementById('mock-select');
    if (existingSelect) {
      existingSelect.textContent = selectLabel;
    }
    renderRows(currentItems);
  }

  function fetchItems() {
    fetch('/__mock/items?mode=' + mode)
      .then(function (response) { return response.json(); })
      .then(function (data) { currentItems = data.items || []; renderRows(currentItems); })
      .catch(function () { return undefined; });
  }

  function openDialog() {
    dialogEl.innerHTML = CONFIRM_HTML;
    dialogEl.style.display = 'block';
  }

  function closeDialog() {
    dialogEl.innerHTML = '';
    dialogEl.style.display = 'none';
  }

  function confirmRemove() {
    var ids = selected.slice();
    fetch('/__mock/remove', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: mode, ids: ids })
    }).then(function (response) { return response.json(); }).then(function (data) {
      if (data.ok) {
        selectMode = false;
        selected = [];
        var existingSelect = document.getElementById('mock-select');
        if (existingSelect) { existingSelect.textContent = selectLabel; }
        window.location.reload();
      } else {
        dialogEl.innerHTML = ERROR_HTML;
      }
    }).catch(function () {
      dialogEl.innerHTML = ERROR_HTML;
    });
  }

  selectButton.addEventListener('click', function () {
    if (selectMode) { exitSelectMode(); } else { enterSelectMode(); }
  });

  document.body.addEventListener('click', function (event) {
    var target = event.target;
    var element = target && target.closest ? target.closest('#mock-action') : null;
    if (element) { openDialog(); }
  });

  dialogEl.addEventListener('click', function (event) {
    var button = event.target && event.target.closest ? event.target.closest('button') : null;
    if (!button) { return; }
    var labelSource = button.querySelector ? button.querySelector('div') : null;
    var label = labelSource ? labelSource.textContent.trim() : button.textContent.trim();
    if (label === 'OK') {
      closeDialog();
      exitSelectMode();
      return;
    }
    if (label === actionText) { confirmRemove(); return; }
    if (label === 'Cancel') { closeDialog(); exitSelectMode(); return; }
  });

  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(fetchItems, renderDelay);
  });
})();
</script>
</body>
</html>
`;
}

function makeIds(count, prefix) {
  const ids = [];
  for (let i = 0; i < count; i++) { ids.push(prefix + '-' + (i + 1)); }
  return ids;
}

function hasSession(req) {
  const header = req.headers.cookie || '';
  const parts = header.split(';');
  for (const part of parts) {
    const separator = part.indexOf('=');
    if (separator <= 0) { continue; }
    if (part.slice(0, separator).trim() === 'sessionid') {
      const value = part.slice(separator + 1).trim();
      if (value) { return true; }
    }
  }
  return false;
}

export async function startMockServer({
  comments = 0,
  likes = 0,
  pageSize = 30,
  rateLimitAfter = null,
  variant = 'default',
  renderDelayMs = 150,
  port = 0,
} = {}) {
  const state = { comments, likes, removed: 0, removalRequests: 0 };
  const itemsByMode = { comments: makeIds(comments, 'comment'), likes: makeIds(likes, 'like') };
  let rateLimitArmed = true;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/accounts/login/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(LOGIN_HTML);
      return;
    }
    if (req.method === 'GET' && (url.pathname === '/your_activity/interactions/comments' || url.pathname === '/your_activity/interactions/likes')) {
      if (!hasSession(req)) {
        res.writeHead(302, { Location: '/accounts/login/' });
        res.end();
        return;
      }
      const mode = url.pathname.endsWith('/likes') ? 'likes' : 'comments';
      const actionText = mode === 'likes' ? 'Unlike' : 'Delete';
      const emptyText = mode === 'likes' ? "You haven't liked anything" : "You haven't commented on anything";
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(activityHtml({ mode, variant, actionText, emptyText, renderDelayMs }));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/__mock/items') {
      const mode = url.searchParams.get('mode') || 'comments';
      const remaining = itemsByMode[mode] || [];
      const visible = remaining.slice(0, pageSize);
      const items = visible.map((id) => ({ id }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ items, remaining: Math.max(0, remaining.length - visible.length) }));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/__mock/remove') {
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; });
      req.on('end', () => {
        let payload = {};
        try { payload = JSON.parse(raw || '{}'); } catch { payload = {}; }
        state.removalRequests += 1;
        const limited = rateLimitAfter !== null && rateLimitArmed && state.removed >= rateLimitAfter;
        if (limited) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false }));
          return;
        }
        const list = itemsByMode[payload.mode] || [];
        const ids = Array.isArray(payload.ids) ? payload.ids : [];
        const matched = list.filter((id) => ids.indexOf(id) !== -1);
        if (matched.length > 0) {
          const kept = list.filter((id) => ids.indexOf(id) === -1);
          itemsByMode[payload.mode] = kept;
          state[payload.mode] = kept.length;
          state.removed += matched.length;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(ROOT_HTML);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'not_found' }));
  });

  await new Promise((resolve, reject) => {
    const onError = (error) => { server.off('error', onError); reject(error); };
    server.once('error', onError);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', onError);
      resolve();
    });
  });
  const address = server.address();
  const actualPort = address && typeof address === 'object' ? address.port : port;
  const url = 'http://127.0.0.1:' + actualPort;
  return {
    url,
    state,
    liftRateLimit: () => { rateLimitArmed = false; },
    close: async () => {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

async function main() {
  const args = parseArgs({
    options: {
      comments: { type: 'number' },
      likes: { type: 'number' },
      pageSize: { type: 'number' },
      rateLimitAfter: { type: 'number' },
      variant: { type: 'string' },
      renderDelayMs: { type: 'number' },
      port: { type: 'number' },
    },
    strict: false,
  });
  const server = await startMockServer({
    comments: args.comments ?? 0,
    likes: args.likes ?? 0,
    pageSize: args.pageSize ?? 30,
    rateLimitAfter: args.rateLimitAfter ?? null,
    variant: args.variant ?? 'default',
    renderDelayMs: args.renderDelayMs ?? 150,
    port: args.port ?? 0,
  });
  console.log(server.url);
  process.on('SIGINT', () => {
    server.closeAllConnections?.();
    server.close(() => process.exit(0));
  });
}

const invokedDirectly = process.argv[1] ? import.meta.url === pathToFileURL(process.argv[1]).href : false;

if (invokedDirectly) {
  main();
}
