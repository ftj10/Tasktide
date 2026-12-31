(function () {
  var choice, size;
  try {
    size = localStorage.getItem("tasktide_text_size_v1");
    choice = localStorage.getItem("tasktide_look_v1");
  } catch {
    choice = "auto";
  }
  var hour = new Date().getHours();
  var day = choice === "day" || (choice !== "night" && hour >= 7 && hour < 19);
  if (choice === "device") day = typeof matchMedia !== "function" || !matchMedia("(prefers-color-scheme: dark)").matches;
  var root = document.documentElement;
  var medium = 16, ratio = 1;
  var probe = document.createElement("span");
  probe.style.fontSize = "medium";
  root.append(probe);
  try {
    var measured = parseFloat(getComputedStyle(probe).fontSize);
    if (Number.isFinite(measured) && measured > 0) medium = measured;
    if (typeof CSS !== "undefined" && CSS.supports("font", "-apple-system-body")) {
      probe.style.font = "-apple-system-body";
      ratio = parseFloat(getComputedStyle(probe).fontSize) / 17;
    } else ratio = medium / 16;
  } catch {
    ratio = 1;
  } finally {
    probe.remove();
  }
  var percent = size === "normal" ? 100 : size === "large" ? 115 : size === "xlarge" ? 130 :
    !Number.isFinite(ratio) || ratio < 1.075 ? 100 : ratio < 1.225 ? 115 : Math.max(130, medium / 0.16);
  root.style.fontSize = percent * 16 / medium + "%";
  root.dataset.look = day ? "day" : "night";
  root.style.backgroundColor = day ? "#ffffff" : "#151c44";
  root.style.colorScheme = day ? "light" : "dark";
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.content = day ? "#cdeef3" : "#1b2457";
})();
