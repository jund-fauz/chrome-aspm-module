async function refresh() {
  const { connected, port, appVersion, warning } = await chrome.runtime.sendMessage({ type: 'status' });
  document.getElementById('status').className = connected ? 'on' : '';
  document.getElementById('get-app').style.display = connected ? 'none' : 'block';
  document.getElementById('text').textContent = connected
    ? `Connected to the app${appVersion ? ' ' + appVersion : ''} (port ${port})`
    : `App not running (looking on port ${port})`;
  const box = document.getElementById('update');
  box.style.display = warning ? 'block' : 'none';
  if (warning) {
    document.getElementById('update-text').textContent = warning.text;
    document.getElementById('update-app').style.display = warning.update === 'app' ? 'inline' : 'none';
  }
}

document.getElementById('reconnect').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'reconnect' });
  setTimeout(refresh, 800);
});

refresh();
