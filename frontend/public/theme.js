// Thème et sens de lecture appliqués avant l'affichage, pour éviter un éclair.
// Dans un fichier à part : la politique de sécurité (vercel.json) interdit les scripts écrits dans la page.
try {
  var root = document.documentElement, theme = localStorage.getItem('dc_theme');
  root.dataset.theme = theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  if (/^(fr|en)$/.test(localStorage.getItem('dc_langue'))) root.dir = 'ltr';
} catch (e) {}
