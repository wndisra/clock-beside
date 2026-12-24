const THEME_KEY = 'clockbeside-theme';
const THEME_COLORS = { light: '#faf8f5', dark: '#1c1917' };

function storedTheme() {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function systemTheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resolvedTheme() {
  return storedTheme() || systemTheme();
}

function applyTheme(theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLORS[theme]);
}

function syncToggle(button, theme) {
  const next = theme === 'dark' ? 'light' : 'dark';
  button.setAttribute('aria-label', next === 'dark' ? 'Switch to dark mode' : 'Switch to light mode');
  button.setAttribute('title', next === 'dark' ? 'Dark mode' : 'Light mode');
}

function bindThemeToggle() {
  const button = document.querySelector('[data-theme-toggle]');
  if (!button) return;

  const sync = () => syncToggle(button, document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  sync();

  button.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* private mode can block storage */
    }
    applyTheme(next);
    sync();
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (storedTheme()) return;
    applyTheme(systemTheme());
    sync();
  });
}

applyTheme(resolvedTheme());
bindThemeToggle();
