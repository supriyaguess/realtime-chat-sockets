import { useTheme } from "../hooks/useTheme";
import { MoonIcon, SunIcon } from "./Icons";
import { iconButton } from "./ui";

export const ThemeToggle = () => {
  const { theme, toggle } = useTheme();
  return (
    <button type="button" onClick={toggle} className={iconButton} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
    </button>
  );
};
