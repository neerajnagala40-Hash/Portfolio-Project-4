// When a form comes back with errors, move keyboard focus to the error
// summary, so keyboard and screen-reader users land on the list of problems
// (each one links to its field) instead of the top of the page.
// A separate file because the Content Security Policy blocks inline scripts.
(function focusErrorSummary() {
  var summary = document.getElementById('error-summary');
  if (summary) summary.focus();
})();
