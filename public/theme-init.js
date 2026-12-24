// Runs before the app so the first frame already uses the chosen theme.
// Only the theme name is mirrored here; the ledger itself never touches localStorage.
;(function () {
  try {
    var theme = localStorage.getItem('lacefolio:theme')
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme
  } catch (error) {
    // Storage can be blocked; the system theme is the fallback.
  }
})()
