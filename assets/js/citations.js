(function () {
    var CACHE_KEY = 'openalex_citations_v2';
    var CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (daily)

    function readCache() {
        try {
            var raw = localStorage.getItem(CACHE_KEY);
            if (!raw) return null;
            var parsed = JSON.parse(raw);
            if (!parsed || !parsed.ts || (Date.now() - parsed.ts) > CACHE_TTL_MS) {
                return null;
            }
            return parsed.counts || null;
        } catch (e) {
            return null;
        }
    }

    function writeCache(counts) {
        try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({
                ts: Date.now(),
                counts: counts
            }));
        } catch (e) {
            // Ignore storage quota / private mode errors
        }
    }

    function getBaseCount(el) {
        var raw = (el.getAttribute('data-base-citations') || '').trim();
        if (!raw) return null;
        var n = parseInt(raw, 10);
        return isNaN(n) ? null : n;
    }

    function updateBubble(el, liveCount, workId) {
        if (typeof liveCount !== 'number' || isNaN(liveCount)) return;
        var baseCount = getBaseCount(el);
        // Monotonic non-decreasing: never drop below the baseline in _data/citations.yml
        var finalCount = baseCount !== null ? Math.max(baseCount, liveCount) : liveCount;

        var countEl = el.querySelector('.citation-bubble-count');
        if (countEl) {
            countEl.textContent = finalCount.toLocaleString();
        }
        el.classList.remove('citation-bubble-hidden');
        var label = finalCount === 1 ? '1 citation' : finalCount.toLocaleString() + ' citations';
        el.setAttribute('title', label);
        el.setAttribute('aria-label', label);
        if (workId) {
            el.setAttribute('href', 'https://openalex.org/works/' + workId);
        }
    }

    function extractDoiFromUrl(url) {
        if (!url) return null;
        var arxivMatch = url.match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})/i);
        if (arxivMatch) {
            return 'https://doi.org/10.48550/arXiv.' + arxivMatch[1];
        }
        var doiMatch = url.match(/(10\.\d{4,9}\/[^\s?#]+)/i);
        if (doiMatch) {
            return 'https://doi.org/' + doiMatch[1].replace(/[.,;]+$/, '');
        }
        return null;
    }

    function initCitations() {
        var bubbles = Array.prototype.slice.call(document.querySelectorAll('.citation-bubble'));
        if (bubbles.length === 0) return;

        var idSet = {};
        var doiMap = {};

        bubbles.forEach(function (el) {
            var wid = (el.getAttribute('data-openalex-id') || '').trim();
            if (wid) {
                idSet[wid] = true;
            } else {
                var doi = extractDoiFromUrl(el.getAttribute('data-paper-url') || '');
                if (doi) {
                    var key = doi.toLowerCase();
                    if (!doiMap[key]) doiMap[key] = { doi: doi, els: [] };
                    doiMap[key].els.push(el);
                }
            }
        });

        var cached = readCache() || {};
        var missingIds = [];

        Object.keys(idSet).forEach(function (wid) {
            if (typeof cached[wid] === 'number') {
                bubbles.forEach(function (el) {
                    if ((el.getAttribute('data-openalex-id') || '').trim() === wid) {
                        updateBubble(el, cached[wid], wid);
                    }
                });
            } else {
                missingIds.push(wid);
            }
        });

        if (missingIds.length > 0) {
            var url = 'https://api.openalex.org/works?filter=openalex:' +
                encodeURIComponent(missingIds.join('|')) +
                '&per-page=50&select=id,cited_by_count';

            fetch(url)
                .then(function (resp) {
                    if (!resp.ok) throw new Error('HTTP ' + resp.status);
                    return resp.json();
                })
                .then(function (data) {
                    if (!data || !Array.isArray(data.results)) return;
                    data.results.forEach(function (work) {
                        if (!work || !work.id || typeof work.cited_by_count !== 'number') return;
                        var wid = work.id.split('/').pop();
                        cached[wid] = work.cited_by_count;
                        bubbles.forEach(function (el) {
                            if ((el.getAttribute('data-openalex-id') || '').trim() === wid) {
                                updateBubble(el, work.cited_by_count, wid);
                            }
                        });
                    });
                    writeCache(cached);
                })
                .catch(function () {
                    // Keep static baseline from _data/citations.yml
                });
        }

        // Auto-resolve any newly added papers without an explicit openalex_id via arXiv/DOI
        var missingDois = Object.keys(doiMap).filter(function (key) {
            if (cached[key] && typeof cached[key].count === 'number') {
                doiMap[key].els.forEach(function (el) {
                    updateBubble(el, cached[key].count, cached[key].wid);
                });
                return false;
            }
            return true;
        });

        if (missingDois.length > 0) {
            var doiFilter = missingDois.map(function (k) { return doiMap[k].doi; }).join('|');
            var doiUrl = 'https://api.openalex.org/works?filter=doi:' +
                encodeURIComponent(doiFilter) +
                '&per-page=50&select=id,doi,cited_by_count';

            fetch(doiUrl)
                .then(function (resp) {
                    if (!resp.ok) throw new Error('HTTP ' + resp.status);
                    return resp.json();
                })
                .then(function (data) {
                    if (!data || !Array.isArray(data.results)) return;
                    data.results.forEach(function (work) {
                        if (!work || !work.doi || typeof work.cited_by_count !== 'number') return;
                        var key = work.doi.toLowerCase();
                        var wid = work.id ? work.id.split('/').pop() : '';
                        if (doiMap[key]) {
                            cached[key] = { count: work.cited_by_count, wid: wid };
                            doiMap[key].els.forEach(function (el) {
                                updateBubble(el, work.cited_by_count, wid);
                            });
                        }
                    });
                    writeCache(cached);
                })
                .catch(function () {
                    // Ignore lookup failures for unindexed papers
                });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initCitations);
    } else {
        initCitations();
    }
})();
