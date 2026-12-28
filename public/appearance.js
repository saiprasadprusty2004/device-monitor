let appearance = matchMedia("(prefers-color-scheme: dark)").matches
  ? "dark"
  : "light";
try {
  appearance = localStorage.getItem("dm-appearance") || appearance;
} catch {}
document.documentElement.dataset.theme = appearance;
document.querySelector('meta[name="theme-color"]').content =
  appearance === "dark" ? "#161817" : "#f2f2ef";
