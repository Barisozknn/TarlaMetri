(function () {
  try {
    if (localStorage.getItem('tarlametri-theme-v1') === 'dark') {
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'dark';
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', '#0c1110');
    }
  } catch (e) {
    // Depolama erişilemiyorsa varsayılan temada kal
  }
})();
