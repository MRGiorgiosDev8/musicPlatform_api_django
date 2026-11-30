document.addEventListener('DOMContentLoaded', () => {
  const SKIP_PROFILE_ANIMATION_KEY = 'skipProfileAnimationOnce';
  const profileHeading = document.querySelector<HTMLElement>('.profile-desktop-heading');
  const headingTexts = profileHeading
      ? [
        profileHeading.querySelector<HTMLElement>('.profile-desktop-kicker'),
        profileHeading.querySelector<HTMLElement>('.profile-desktop-title'),
        profileHeading.querySelector<HTMLElement>('.profile-desktop-subtitle'),
      ]
      : [];
  const headingIcons = profileHeading
      ? Array.from(profileHeading.querySelectorAll<HTMLElement>('.profile-default-icon'))
      : [];

  const showHeadingWithoutAnimation = (): void => {
    [...headingTexts, ...headingIcons].forEach((element) => {
      if (!element) return;
      element.classList.remove('pre-animation');
      element.style.opacity = '1';
      element.style.transform = 'none';
    });
  };

  const animateProfileHeading = (): void => {
    if (!profileHeading || headingTexts.some((element) => !element)) return;

    const texts = headingTexts as HTMLElement[];
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || typeof gsap === 'undefined' || typeof SplitText === 'undefined') {
      showHeadingWithoutAnimation();
      return;
    }

    const playHeadingAnimation = (): void => {
      texts.forEach((element) => element.classList.remove('pre-animation'));
      headingIcons.forEach((element) => element.classList.remove('pre-animation'));

      const splitTexts = texts.map((element) => SplitText.create(element, { type: 'chars' }));
      const timeline = gsap.timeline({ defaults: { ease: 'back.out(1.4)' } });

      splitTexts.forEach((splitText, index) => {
        timeline.from(
            splitText.chars,
            index === 0
              ? {
                x: () => gsap.utils.random(-200, 200),
                y: () => gsap.utils.random(-200, 200),
                opacity: 0,
                rotation: () => gsap.utils.random(-90, 90),
                stagger: 0.01,
                duration: 1,
                ease: 'power3.out',
              }
              : index === 1
                ? {
                  x: () => gsap.utils.random(-200, 200),
                  y: () => gsap.utils.random(-200, 200),
                  rotation: () => gsap.utils.random(-90, 90),
                  scale: 0,
                  opacity: 0,
                  stagger: 0.01,
                  duration: 0.8,
                  ease: 'power3.out',
                }
                : {
                  rotationY: -90,
                  opacity: 0,
                  duration: 0.18,
                  stagger: 0.02,
                  ease: 'back.out(1.4)',
                  transformOrigin: '50% 50% -20px',
                },
            0
        );
      });

      timeline.from(
          headingIcons,
          {
            scale: 0,
            opacity: 0,
            duration: 1,
            ease: 'back.out(1.7)',
            transformOrigin: '50% 50%',
          },
          0
      );
    };

    const observer = new MutationObserver(() => {
      if (!texts.every((element) => element.textContent?.trim())) return;
      observer.disconnect();
      playHeadingAnimation();
    });

    observer.observe(profileHeading, { childList: true, subtree: true, characterData: true });
    observer.takeRecords();

    if (texts.every((element) => element.textContent?.trim())) {
      observer.disconnect();
      playHeadingAnimation();
    }
  };

  const saveButton = document.querySelector<HTMLButtonElement>('[data-profile-save]');
  const profileForm = saveButton ? saveButton.closest('form') : null;

  if (profileForm) {
    profileForm.addEventListener('submit', () => {
      sessionStorage.setItem(SKIP_PROFILE_ANIMATION_KEY, '1');
    });
  }

  const avatarInput = document.getElementById('avatar') as HTMLInputElement | null;
  if (avatarInput) {
    avatarInput.addEventListener('change', (event) => {
      const files = (event.target as HTMLInputElement).files;
      const file = files && files[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) return;

      const avatarWrap = document.querySelector('.profile-avatar-wrap');
      if (!avatarWrap) return;

      let avatarImg = avatarWrap.querySelector<HTMLImageElement>('.profile-avatar');
      if (!avatarImg) {
        avatarImg = document.createElement('img');
        avatarImg.className = 'profile-avatar';
        avatarImg.alt = 'Avatar';
        avatarWrap.replaceChildren(avatarImg);
      }

      avatarImg.classList.remove('profile-avatar-fallback');
      avatarImg.src = URL.createObjectURL(file);
    });
  }

  const infoBlock = document.getElementById('block-info');
  const infoTwoBlock = document.getElementById('block-info-two');
  const passwordBlock = document.getElementById('block-password');
  const profileWidgets = Array.from(
      document.querySelectorAll<HTMLElement>('.account-profile-page .profile-widget.pre-animation')
  ).filter((widget) => !widget.classList.contains('profile-avatar-card'));

  const showWidgetsWithoutAnimation = (): void => {
    profileWidgets.forEach((widget) => {
      widget.classList.remove('pre-animation');
      widget.style.opacity = '1';
      widget.style.transform = 'none';
    });
  };

  const requiredBlocks = [
    infoBlock,
    infoTwoBlock,
    passwordBlock,
  ];
  if (requiredBlocks.some((block) => !block)) return;
  if (sessionStorage.getItem(SKIP_PROFILE_ANIMATION_KEY) === '1') {
    sessionStorage.removeItem(SKIP_PROFILE_ANIMATION_KEY);
    showHeadingWithoutAnimation();
    showWidgetsWithoutAnimation();
    return;
  }
  if (typeof gsap === 'undefined') {
    showHeadingWithoutAnimation();
    showWidgetsWithoutAnimation();
    return;
  }

  animateProfileHeading();

  const showWidgetWithoutAnimation = (widget: HTMLElement): void => {
    widget.classList.remove('pre-animation');
    widget.style.opacity = '1';
    widget.style.transform = 'none';
  };

  const widgetObserver = new IntersectionObserver(
      (entries, observer) => {
        entries
            .filter((entry) => entry.isIntersecting)
            .sort((first, second) => {
              const firstIndex = profileWidgets.indexOf(first.target as HTMLElement);
              const secondIndex = profileWidgets.indexOf(second.target as HTMLElement);
              return firstIndex - secondIndex;
            })
            .forEach((entry) => {
              const widget = entry.target as HTMLElement;
              observer.unobserve(widget);
              widget.classList.remove('pre-animation');

              gsap.fromTo(
                  widget,
                  { y: 34, scale: 0.97, opacity: 0, transformOrigin: 'center center' },
                  { y: 0, scale: 1, opacity: 1, duration: 0.7, ease: 'power3.out' }
              );
            });
      },
      { threshold: 0.16, rootMargin: '0px 0px -8% 0px' }
  );

  profileWidgets.forEach((widget) => {
    const { top } = widget.getBoundingClientRect();

    // Блоки, которые уже видны при открытии страницы, не получают stagger-анимацию.
    if (top < window.innerHeight * 0.92) {
      showWidgetWithoutAnimation(widget);
      return;
    }

    widgetObserver.observe(widget);
  });
});
