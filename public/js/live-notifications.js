// Live "new application" notices on every portal page (Socket.io).
// The connection uses the recruiter's session cookie; the server only sends
// events for this recruiter's own jobs. Text is set with textContent, never
// innerHTML, so an applicant's name can't inject HTML into the page.
(function liveNotifications() {
  'use strict';
  if (typeof window.io !== 'function') return;

  var socket = window.io({ transports: ['websocket', 'polling'] });
  var region = document.getElementById('live-region');

  function showToast(event) {
    if (!region || !window.bootstrap) return;
    var toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    var header = document.createElement('div');
    header.className = 'toast-header';
    var title = document.createElement('strong');
    title.className = 'me-auto';
    title.textContent = 'New application';
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn-close';
    close.setAttribute('data-bs-dismiss', 'toast');
    close.setAttribute('aria-label', 'Close');
    header.append(title, close);
    var body = document.createElement('div');
    body.className = 'toast-body';
    var text = document.createElement('span');
    text.textContent = event.applicantName + ' applied for ' + event.jobTitle + ' (' + Math.round(event.matchScore * 100) + '% skill match). ';
    var link = document.createElement('a');
    link.href = '/jobs/' + encodeURIComponent(event.jobId) + '#application-' + encodeURIComponent(event.applicationId);
    link.textContent = 'Review';
    body.append(text, link);
    toast.append(header, body);
    region.append(toast);
    var instance = new window.bootstrap.Toast(toast, { delay: 8000 });
    toast.addEventListener('hidden.bs.toast', function removeToast() { toast.remove(); });
    instance.show();
  }

  function updateDashboard(event) {
    var list = document.getElementById('recent-applications');
    if (list) {
      var empty = list.querySelector('[data-empty]');
      if (empty) empty.remove();
      var item = document.createElement('li');
      item.className = 'list-group-item';
      var link = document.createElement('a');
      link.href = '/jobs/' + encodeURIComponent(event.jobId);
      link.textContent = event.applicantName;
      item.append(link, document.createTextNode(' applied for ' + event.jobTitle + ' · just now'));
      list.prepend(item);
      while (list.children.length > 5) list.lastElementChild.remove();
    }
    // A new application adds one to the totals and to "new (not reviewed)".
    ['applications', 'new'].forEach(function bumpStat(name) {
      var stat = document.querySelector('[data-stat="' + name + '"]');
      if (stat) stat.textContent = String(Number(stat.textContent) + 1);
    });
    var row = document.querySelector('tr[data-job-id="' + CSS.escape(event.jobId) + '"]');
    if (row) {
      ['total', 'applied'].forEach(function bump(name) {
        var cell = row.querySelector('[data-count="' + name + '"]');
        if (cell) cell.textContent = String(Number(cell.textContent) + 1);
      });
    }
  }

  socket.on('application:new', function onNewApplication(event) {
    showToast(event);
    updateDashboard(event);
  });
})();
