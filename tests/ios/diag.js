// Temporary: shows what the web view received after a tap. Drawn only once things are quiet,
// so the overlay itself cannot influence how iOS treats the tap.
(() => {
  const rows = [], t0 = Date.now();
  let box, timer;
  const add = (s) => { rows.push(((Date.now() - t0) / 1000).toFixed(2) + " " + s); clearTimeout(timer); timer = setTimeout(draw, 2500); };
  const draw = () => {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)";
    document.body.append(probe);
    const p = getComputedStyle(probe), card = document.querySelector(".auth-card"), shell = document.querySelector(".auth-shell");
    const head = `inset ${p.paddingTop}/${p.paddingBottom} scrollY ${scrollY} inner ${innerWidth}x${innerHeight} doc ${document.documentElement.scrollHeight} card ${card && Math.round(card.getBoundingClientRect().top)} shellpad ${shell && getComputedStyle(shell).paddingTop} vv ${visualViewport.offsetTop},${visualViewport.scale} guest ${sessionStorage.getItem("ghostline.guest")}`;
    probe.remove();
    if (!box) { box = document.createElement("pre"); box.style.cssText = "position:fixed;left:0;right:0;bottom:0;margin:0;padding:4px;z-index:99999;background:#000;color:#0f0;font:9px/1.15 monospace;white-space:pre-wrap;pointer-events:none"; document.body.append(box); }
    box.textContent = (window.__variant || "base") + " " + head + "\n" + rows.slice(-18).join("\n");
  };
  for (const n of ["touchstart", "touchend", "touchcancel", "pointercancel", "mouseover", "mousedown", "mouseup", "click"])
    addEventListener(n, (e) => add(n + " " + (e.target.className?.baseVal ?? e.target.className ?? e.target.nodeName)), true);
  addEventListener("load", (e) => add("load " + (e.target.src || "window").slice(-40)), true);
  addEventListener("error", (e) => add("ERROR " + (e.message || e.target.src)), true);
  addEventListener("unhandledrejection", (e) => add("REJECT " + e.reason));
  add("start");
})();
