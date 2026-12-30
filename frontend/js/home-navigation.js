(() => {
    let prefetched = false;
    let scheduled = false;
    function warmDetail() {
        const network = navigator.connection;
        if (prefetched || document.hidden || network?.saveData ||
            ['slow-2g', '2g', '3g'].includes(network?.effectiveType)) return;
        prefetched = true;
        // These literals are versioned by build-site, just like the detail page tags.
        for (const href of ['css/pot-detail-page.css', 'js/pot-detail-tools.min.js', 'js/pages/pot-detail-page.min.js']) {
            const link = document.createElement('link');
            link.rel = 'prefetch';
            link.as = href.endsWith('.css') ? 'style' : 'script';
            link.href = href;
            document.head.appendChild(link);
        }
    }

    function scheduleDetail() {
        if (scheduled || prefetched) return;
        scheduled = true;
        const run = () => {
            scheduled = false;
            warmDetail();
        };
        if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 3000 });
        else window.setTimeout(run, 1200);
    }

    // Read the visible pages into a single result before replacing the restored list.
    // Use at most 80 IDs per query, leaving room for the activity query's user parameters.
    async function refreshPages(client, status, pages, pageSize, stillCurrent) {
        const data = [];
        const ids = new Set();
        const count = pages * pageSize;
        let result;
        for (let offset = 0; offset < count;) {
            const limit = count <= 80 ? count : count - offset >= 80 ? 80 : pageSize;
            const page = 1 + offset / limit;
            result = await client.getPots({ status, page, limit, revalidate: true });
            if (!stillCurrent() || !result?.success) return null;
            for (const pot of result.data) {
                if (!ids.has(pot.id)) data.push(pot);
                ids.add(pot.id);
            }
            if (!result.hasMore) break;
            offset += limit;
        }
        return {
            success: true, data,
            page: result.hasMore ? pages : Math.max(1, Math.ceil(data.length / pageSize)),
            hasMore: result.hasMore,
        };
    }

    function remember(userId, status, pages) {
        if (!userId) return;
        try {
            const potList = { userId, status, pages, y: window.scrollY };
            history.replaceState({ ...history.state, potList }, '');
        } catch { /* Native history restoration remains available. */ }
    }

    function readReturn(userId) {
        const state = history.state?.potList;
        if (performance.getEntriesByType?.('navigation')[0]?.type !== 'back_forward' ||
            !userId || state?.userId !== userId || !['active', 'archived'].includes(state.status) ||
            !Number.isSafeInteger(state.pages) || state.pages < 1 || !Number.isFinite(state.y)) return null;
        return state;
    }

    window.homeNavigation = { scheduleDetail, warmDetail, refreshPages, remember, readReturn };
})();
