// aHR0cHM6Ly9naXRodWIuY29tL2x1b3N0MjYvYWNhZGVtaWMtaG9tZXBhZ2U=
$(function () {
    lazyLoadOptions = {
        scrollDirection: 'vertical',
        effect: 'fadeIn',
        effectTime: 300,
        placeholder: "",
        onError: function(element) {
            console.log('[lazyload] Error loading ' + element.data('src'));
        },
        afterLoad: function(element) {
            if (element.is('img')) {
                // remove background-image style
                element.css('background-image', 'none');
            } else if (element.is('div')) {
                // set the style to background-size: cover; 
                element.css('background-size', 'cover');
                element.css('background-position', 'center');
            }
        }
    }

    $('img.lazy, div.lazy:not(.always-load)').Lazy({visibleOnly: true, ...lazyLoadOptions});
    $('div.lazy.always-load').Lazy({visibleOnly: false, ...lazyLoadOptions});

    $('[data-toggle="tooltip"]').tooltip()

    var $grid = $('.grid').masonry({
        "percentPosition": true,
        "itemSelector": ".grid-item",
        "columnWidth": ".grid-sizer"
    });
    // layout Masonry after each image loads
    $grid.imagesLoaded().progress(function () {
        $grid.masonry('layout');
    });

    $(".lazy").on("load", function () {
        $grid.masonry('layout');
    });

    // Award certificate hover mini-window & click lightbox modal
    var $triggers = $('.award-badge-trigger');
    if ($triggers.length > 0) {
        var $popover = $(
            '<div class="award-popover" role="tooltip" aria-hidden="true">' +
                '<img src="" alt="Award Certificate">' +
                '<div class="award-popover-footer">' +
                    '<span class="award-popover-title"></span>' +
                    '<span class="award-popover-hint">Click to enlarge</span>' +
                '</div>' +
            '</div>'
        ).appendTo('body');

        var $modal = $(
            '<div class="award-modal-backdrop" role="dialog" aria-modal="true" aria-hidden="true">' +
                '<div class="award-modal-dialog">' +
                    '<div class="award-modal-header">' +
                        '<h6 class="award-modal-title"></h6>' +
                        '<button type="button" class="award-modal-close" aria-label="Close">&times;</button>' +
                    '</div>' +
                    '<img class="award-modal-img" src="" alt="Award Certificate">' +
                '</div>' +
            '</div>'
        ).appendTo('body');

        var hideTimer = null;
        var activeTrigger = null;
        var canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;

        function positionPopover(el) {
            if (!el) return;
            var rect = el.getBoundingClientRect();
            var popW = $popover.outerWidth() || 340;
            var popH = $popover.outerHeight() || 280;
            var margin = 12;

            var left = rect.left + (rect.width - popW) / 2;
            left = Math.max(margin, Math.min(left, window.innerWidth - popW - margin));

            var top = rect.top - popH - 10;
            if (top < margin) {
                top = rect.bottom + 10;
            }
            if (top + popH > window.innerHeight - margin) {
                top = Math.max(margin, window.innerHeight - popH - margin);
            }

            $popover.css({ left: Math.round(left) + 'px', top: Math.round(top) + 'px' });
        }

        function showPopover(el) {
            clearTimeout(hideTimer);
            activeTrigger = el;
            var imgSrc = el.getAttribute('data-award-img');
            var title = el.getAttribute('data-award-title') || 'Award Certificate';
            if (!imgSrc) return;

            var $img = $popover.find('img');
            $popover.find('.award-popover-title').text(title);
            $img.attr('alt', title);
            if ($img.attr('src') !== imgSrc) {
                $img.off('load.award').on('load.award', function () {
                    if (activeTrigger === el && $popover.hasClass('show')) {
                        positionPopover(el);
                    }
                });
                $img.attr('src', imgSrc);
            }
            $popover.attr('aria-hidden', 'false').addClass('show');
            positionPopover(el);
        }

        function scheduleHidePopover() {
            clearTimeout(hideTimer);
            hideTimer = setTimeout(function () {
                $popover.removeClass('show').attr('aria-hidden', 'true');
                activeTrigger = null;
            }, 140);
        }

        function openModal(el) {
            if (!el) return;
            clearTimeout(hideTimer);
            $popover.removeClass('show').attr('aria-hidden', 'true');
            var imgSrc = el.getAttribute('data-award-img');
            var title = el.getAttribute('data-award-title') || 'Award Certificate';
            if (!imgSrc) return;

            $modal.find('.award-modal-title').text(title);
            $modal.find('.award-modal-img').attr({ src: imgSrc, alt: title });
            $modal.attr('aria-hidden', 'false').addClass('show');
            $('body').css('overflow', 'hidden');
        }

        function closeModal() {
            $modal.removeClass('show').attr('aria-hidden', 'true');
            $('body').css('overflow', '');
        }

        if (canHover) {
            $triggers.on('mouseenter', function () {
                showPopover(this);
            }).on('mouseleave', function () {
                scheduleHidePopover();
            });

            $popover.on('mouseenter', function () {
                clearTimeout(hideTimer);
            }).on('mouseleave', function () {
                scheduleHidePopover();
            }).on('click', function () {
                if (activeTrigger) openModal(activeTrigger);
            });
        }

        $triggers.on('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            openModal(this);
        }).on('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openModal(this);
            }
        });

        $modal.find('.award-modal-close').on('click', closeModal);
        $modal.on('click', function (e) {
            if (e.target === this) closeModal();
        });
        $(document).on('keydown', function (e) {
            if (e.key === 'Escape' && $modal.hasClass('show')) {
                closeModal();
            }
        });
        $(window).on('scroll resize', function () {
            if (activeTrigger && $popover.hasClass('show')) {
                positionPopover(activeTrigger);
            }
        });
    }
})
