// Cross-site links. In production the site, app and keeper API live on three
// subdomains; on localhost they point at the local dev servers instead.
(function () {
  var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var urls = {
    app: local ? "http://localhost:5173" : "https://app-rugo.djyo.tech",
    api: local ? "http://localhost:8787" : "https://api-rugo.djyo.tech",
  };
  window.RUGO = urls;
  document.querySelectorAll("[data-app]").forEach(function (a) {
    a.href = urls.app + (a.getAttribute("data-app") || "");
  });
})();
