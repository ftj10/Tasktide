(function () {
  var choice;
  try {
    choice = localStorage.getItem("tasktide_look_v1");
  } catch {
    choice = "auto";
  }
  var hour = new Date().getHours();
  var day = choice === "day" || (choice !== "night" && hour >= 7 && hour < 19);
  var root = document.documentElement;
  root.dataset.look = day ? "day" : "night";
  root.style.backgroundColor = day ? "#ffffff" : "#151c44";
  root.style.colorScheme = day ? "light" : "dark";
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.content = day ? "#cdeef3" : "#1b2457";
})();
