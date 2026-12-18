(function () {
  function mountSiteHeader(target, options = {}) {
    if (!target) return;

    const {
      active = '',
      positionClass = 'fixed left-0 top-0',
      blend = false,
      aboutModal = false,
      texture = false
    } = options;

    const difference = blend ? ' mix-blend-difference' : '';
    const textureClass = texture ? ' site-header-textured' : '';
    const aboutActive = active === 'about';
    const buttonBase = 'site-header-link inline-flex h-[40px] items-center justify-center rounded-[11px] border border-ink px-[16px] font-mono text-[11px] uppercase leading-[1.25] tracking-[1.1px] transition-colors hover:bg-ink/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25';
    const aboutClass = aboutActive
      ? `${buttonBase.replace(' hover:bg-ink/5', '')} bg-ink text-paperWarm hover:bg-ink`
      : `${buttonBase} bg-transparent text-ink`;

    // Join sizes to its label, with the same space either side as About's.
    const joinBase = buttonBase.replace('px-[16px]', 'px-[21px]');

    const parent = target.parentNode;

    // Desktop layout: two equal flex-1 wings keep the logo centred, and the nav
    // won't shrink below its buttons, so on narrow screens the logo slides left
    // instead of overlapping them. Mobile repositions everything absolutely
    // (see site-foundation mobile styles).

    target.outerHTML = `
      <header class="${positionClass} z-30 flex h-[84px] w-full items-start gap-[24px] px-[27px] font-mono${difference}${textureClass}" style="position: fixed; left: 0; top: 0; width: 100%; height: 84px; z-index: 100;" data-site-header-mounted>
        <div class="min-w-0 flex-1 basis-0">
          <a class="site-header-pebbles relative top-[18px] inline-block" href="/" aria-label="Marker home">
            <img class="block h-auto w-[38px]" src="images/pebbles-together.webp" alt="">
          </a>
        </div>
        <a class="site-header-logo relative top-[24px] block shrink-0" href="/" aria-label="Marker home">
          <img class="block h-auto w-[110px]" src="images/marker-logo.svg" alt="Marker">
        </a>
        <nav class="site-header-nav relative top-[22px] flex min-w-max flex-1 basis-0 items-center justify-end gap-[16px]" aria-label="Primary">
          <a class="site-header-link site-header-login hidden h-[40px] items-center justify-center rounded-[11px] px-[16px] font-mono text-[11px] uppercase leading-[1.25] tracking-[1.1px] opacity-70 hover:opacity-100 text-ink/80 transition-colors hover:bg-ink/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/25 md:inline-flex" href="https://my.marker.page">Login</a>
          <a class="${aboutClass} w-[82px]" href="about.html"${aboutModal ? ' data-open-about' : ''}>About</a>
          <button class="${joinBase} bg-transparent text-ink" type="button" data-focus-waitlist><span class="site-header-join-full">Join us</span><span class="site-header-join-short">Join</span></button>
        </nav>
      </header>
    `;

    const header = (parent || document).querySelector('[data-site-header-mounted]');
    if (header) attachLogoScroll(header);
  }

  function attachLogoScroll(header) {
    const fadeDistance = 84;
    const phone = window.matchMedia('(max-width: 767px)');
    let ticking = false;
    let pinned = false;

    function render() {
      ticking = false;
      const y = Math.max(0, window.scrollY || window.pageYOffset || 0);

      // Phones: the logo and About link scroll away with the page (CSS only),
      // so nothing is moved from script while scrolling. The pinned Join button
      // just switches to its black chip; CSS fades it. The gap between the two
      // thresholds stops it flickering when the scroll rests near one of them.
      const next = y > (pinned ? 20 : 44);
      if (next !== pinned) {
        pinned = next;
        header.classList.toggle('is-scrolled', pinned);
      }
      if (phone.matches) return;

      const progress = Math.min(1, y / fadeDistance);
      header.style.setProperty('--logo-shift', `${-(progress * fadeDistance)}px`);
      header.style.setProperty('--logo-opacity', `${1 - progress}`);
    }

    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(render);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    if (phone.addEventListener) phone.addEventListener('change', render);
    render();
  }

  window.MarkerSite = window.MarkerSite || {};
  window.MarkerSite.mountSiteHeader = mountSiteHeader;
})();
