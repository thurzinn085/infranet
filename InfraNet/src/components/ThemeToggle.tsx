"use client";

import { useEffect, useSyncExternalStore } from "react";

type Theme = "dark" | "light";

function getThemeSnapshot(): Theme {
  const theme = window.localStorage.getItem("infraview-theme") ?? window.localStorage.getItem("infranet-theme");
  return theme === "light" ? "light" : "dark";
}

function getServerThemeSnapshot(): Theme {
  return "dark";
}

function subscribeToTheme(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("infraview-theme-change", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("infraview-theme-change", onChange);
  };
}

export default function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeToTheme, getThemeSnapshot, getServerThemeSnapshot);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
  }

  function setTheme(nextTheme: Theme) {
    window.localStorage.setItem("infraview-theme", nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    window.dispatchEvent(new Event("infraview-theme-change"));
  }

  return (
    <div className="theme-toggle dashboard-interactive" aria-label="Preferência de tema">
      <button type="button" className="theme-toggle-icon" aria-label="Ativar tema claro" aria-pressed={theme === "light"} onClick={() => setTheme("light")}>☀</button>
      <button type="button" className="theme-toggle-track" aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"} onClick={toggleTheme} aria-pressed={theme === "light"}>
        <span className="theme-toggle-thumb" />
      </button>
      <button type="button" className="theme-toggle-icon" aria-label="Ativar tema escuro" aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}>☾</button>
    </div>
  );
}
