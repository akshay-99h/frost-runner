"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type VisualThemeMode = "neo-brutal" | "cyberpunk";

const STORAGE_KEY = "frost-runner-visual-theme";
const DEFAULT_MODE: VisualThemeMode = "neo-brutal";

function resolveThemeMode(value: string | null): VisualThemeMode {
  return value === "cyberpunk" ? "cyberpunk" : "neo-brutal";
}

function getStoredThemeMode(): VisualThemeMode {
  if (typeof window === "undefined") {
    return DEFAULT_MODE;
  }

  return resolveThemeMode(window.localStorage.getItem(STORAGE_KEY));
}

type VisualThemeContextValue = {
  mode: VisualThemeMode;
  themeClassName: string;
  toggleMode: () => void;
};

const VisualThemeContext = createContext<VisualThemeContextValue | null>(null);

export function VisualThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<VisualThemeMode>(getStoredThemeMode);

  useEffect(() => {
    setMode(getStoredThemeMode());
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    window.localStorage.setItem(STORAGE_KEY, mode);
    document.documentElement.setAttribute("data-frost-visual-theme", mode);
  }, [mode]);

  useEffect(() => {
    const storageListener = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) {
        return;
      }

      setMode(resolveThemeMode(event.newValue));
    };

    window.addEventListener("storage", storageListener);
    return () => {
      window.removeEventListener("storage", storageListener);
    };
  }, []);

  const toggleMode = useCallback(() => {
    setMode((previousMode) =>
      previousMode === "neo-brutal" ? "cyberpunk" : "neo-brutal",
    );
  }, []);

  const themeClassName = useMemo(
    () =>
      mode === "cyberpunk" ? "frost-theme-cyberpunk" : "frost-theme-brutal",
    [mode],
  );

  const value = useMemo(
    () => ({
      mode,
      themeClassName,
      toggleMode,
    }),
    [mode, themeClassName, toggleMode],
  );

  return (
    <VisualThemeContext.Provider value={value}>
      {children}
    </VisualThemeContext.Provider>
  );
}

export function useVisualTheme() {
  const context = useContext(VisualThemeContext);

  if (!context) {
    throw new Error("useVisualTheme must be used within VisualThemeProvider.");
  }

  return context;
}
