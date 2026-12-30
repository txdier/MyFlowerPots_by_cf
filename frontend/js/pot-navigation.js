// Only use history.back for a same-tab trip started by the home list.
(() => {
    const key = 'flowerpots_from_home';
    let returning = false;
    try {
        const target = sessionStorage.getItem(key);
        sessionStorage.removeItem(key);
        const source = document.referrer && new URL(document.referrer);
        returning = target === location.href && history.length > 1 && source && source.origin === location.origin
            && ['/', '/index', '/index.html'].includes(source.pathname) && !source.search;
    } catch { /* A direct home navigation always works without storage. */ }

    let timer;
    function reset() {
        clearTimeout(timer);
        timer = null;
    }
    function begin() {
        if (timer != null) return false;
        timer = setTimeout(reset, 8000);
        return true;
    }
    window.addEventListener('pageshow', reset);
    window.addEventListener('pagehide', reset);
    window.potNavigation = {
        open(url) {
            if (!begin()) return;
            try { sessionStorage.setItem(key, new URL(url, location.href).href); } catch {}
            location.assign(url);
        },
        back() {
            if (!begin()) return;
            if (returning) history.back();
            else location.assign('/');
        }
    };
})();
