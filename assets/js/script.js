const FRAME_COUNT = 363;
const PREFETCH_RADIUS = 7;
const CACHE_LIMIT = 24;
const DOWNLOAD_CONCURRENCY = 10;
const LOADER_STRIDE = 4; // The loader waits for every 4th frame; the rest follow in the background.
const LOADER_MIN_TIME = 2500; // Long enough to read the sound hint when frames are cached.
const LOADER_MAX_TIME = 20000; // Never hold a visitor on a slow connection longer than this.
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const page = document.querySelector('.page');
const stage = document.querySelector('#stage');
const canvas = document.querySelector('#world');
const context = canvas.getContext('2d', { alpha: false });
const status = document.querySelector('#scene-status');
const progressFill = document.querySelector('#progress-fill');
const frameCount = document.querySelector('#frame-count');
const intro = document.querySelector('.intro');
const captions = [...document.querySelectorAll('.fact, .finale')];
const scrollCue = document.querySelector('#scroll-cue');
const audioToggle = document.querySelector('#audio-toggle');
const audioVolume = document.querySelector('#audio-volume');
const loader = document.querySelector('#loader');
const loaderBar = document.querySelector('#loader-bar');
const loaderSound = document.querySelector('#loader-sound');

const frames = new Map();
const pendingFrames = new Map();
const frameFiles = new Map();
const pendingFiles = new Map();
let lastDrawnIndex = -1;
let targetIndex = 0;
let scrollTickPending = false;
let soundscape = null;

function clamp(value, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

function framePath(index) {
  const filename = String(index + 1).padStart(4, '0');
  return `assets/images/frames/frame_${filename}.webp`;
}

// Keeps the compressed file in memory, so scrubbing only has to decode it.
function downloadFrame(index) {
  if (frameFiles.has(index)) {
    return Promise.resolve(frameFiles.get(index));
  }

  if (pendingFiles.has(index)) {
    return pendingFiles.get(index);
  }

  const download = fetch(framePath(index))
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Unable to load ${framePath(index)}`);
      }

      return response.blob();
    })
    .then((file) => {
      frameFiles.set(index, file);
      return file;
    })
    .finally(() => pendingFiles.delete(index));

  pendingFiles.set(index, download);
  return download;
}

function nearestDownloadedFrame(index) {
  for (let offset = 0; offset < FRAME_COUNT; offset += 1) {
    if (frameFiles.has(index - offset)) {
      return index - offset;
    }

    if (frameFiles.has(index + offset)) {
      return index + offset;
    }
  }

  return -1;
}

function loadFrame(index) {
  if (frames.has(index)) {
    return Promise.resolve(frames.get(index));
  }

  if (pendingFrames.has(index)) {
    return pendingFrames.get(index);
  }

  const image = new Image();
  image.decoding = 'async';
  let objectUrl = '';

  const loaded = new Promise((resolve, reject) => {
    image.onload = async () => {
      try {
        if (image.decode) {
          await image.decode();
        }

        frames.set(index, image);
        pendingFrames.delete(index);
        evictDistantFrames();
        resolve(image);
      } catch (error) {
        pendingFrames.delete(index);
        reject(error);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      pendingFrames.delete(index);
      reject(new Error(`Unable to load ${framePath(index)}`));
    };
  });

  pendingFrames.set(index, loaded);
  downloadFrame(index)
    .then((file) => {
      objectUrl = URL.createObjectURL(file);
      image.src = objectUrl;
    })
    .catch(() => {
      // fetch() is unavailable when the page is opened straight from disk.
      image.src = framePath(index);
    });
  return loaded;
}

function evictDistantFrames() {
  if (frames.size <= CACHE_LIMIT) {
    return;
  }

  const distant = [...frames.keys()]
    .sort((left, right) => Math.abs(right - targetIndex) - Math.abs(left - targetIndex));

  while (frames.size > CACHE_LIMIT && distant.length) {
    const index = distant.shift();

    if (Math.abs(index - targetIndex) > PREFETCH_RADIUS + 2) {
      frames.delete(index);
    }
  }
}

function drawImage(image) {
  if (!image || !context) {
    return;
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  const scale = Math.max(width / image.width, height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  const x = (width - drawWidth) / 2;
  const y = (height - drawHeight) / 2;

  context.clearRect(0, 0, width, height);
  context.drawImage(image, x, y, drawWidth, drawHeight);
}

function preloadAround(index) {
  for (let offset = -PREFETCH_RADIUS; offset <= PREFETCH_RADIUS; offset += 1) {
    const nextIndex = index + offset;

    if (nextIndex < 0 || nextIndex >= FRAME_COUNT) {
      continue;
    }

    loadFrame(nextIndex).catch(() => {});
  }
}

// Draws a frame only if it is closer to the scroll position than the current one.
function showFrame(index, image) {
  const isCloser = lastDrawnIndex < 0
    || Math.abs(index - targetIndex) < Math.abs(lastDrawnIndex - targetIndex);

  if (isCloser) {
    lastDrawnIndex = index;
    drawImage(image);
    status.classList.add('is-hidden');
  }
}

function updateCaption(caption, progress) {
  const start = Number(caption.dataset.start);
  const end = Number(caption.dataset.end);
  caption.classList.toggle('is-active', progress >= start && progress <= end);
}

function updateScene() {
  scrollTickPending = false;

  const stageStart = stage.getBoundingClientRect().top + window.scrollY;
  const scrollDistance = Math.max(1, stage.offsetHeight - window.innerHeight);
  const progress = reducedMotion.matches
    ? 0
    : clamp((window.scrollY - stageStart) / scrollDistance);

  soundscape?.onHeroProgress(progress);

  targetIndex = Math.round(progress * (FRAME_COUNT - 1));
  intro.classList.toggle('is-hidden', progress >= 0.11);

  for (const caption of captions) {
    updateCaption(caption, progress);
  }

  const sceneNumber = Math.min(3, Math.floor(progress * 3) + 1);
  progressFill.classList.remove(
    'progress__fill--one',
    'progress__fill--two',
    'progress__fill--three',
  );
  progressFill.classList.add(
    `progress__fill--${['one', 'two', 'three'][sceneNumber - 1]}`,
  );
  frameCount.textContent = `${String(sceneNumber).padStart(2, '0')} — 03`;

  if (targetIndex !== lastDrawnIndex) {
    const previousIndex = lastDrawnIndex;
    const requestedIndex = targetIndex;

    loadFrame(requestedIndex)
      .then((image) => showFrame(requestedIndex, image))
      .catch(() => {
        if (targetIndex !== requestedIndex) {
          return;
        }

        status.textContent = 'The scene could not load. Please refresh to try again.';
        status.classList.remove('is-hidden');
      });

    // Until the exact frame arrives, stand in with the closest one we have.
    if (!frameFiles.has(requestedIndex)) {
      const standIn = nearestDownloadedFrame(requestedIndex);

      if (standIn >= 0) {
        loadFrame(standIn).then((image) => showFrame(standIn, image)).catch(() => {});
      }
    }

    if (previousIndex < 0 || Math.abs(targetIndex - previousIndex) > 1) {
      preloadAround(targetIndex);
    } else {
      const nextIndex = targetIndex + Math.sign(targetIndex - previousIndex) * PREFETCH_RADIUS;

      if (nextIndex >= 0 && nextIndex < FRAME_COUNT) {
        loadFrame(nextIndex).catch(() => {});
      }
    }
  }
}

function requestSceneUpdate() {
  if (scrollTickPending) {
    return;
  }

  scrollTickPending = true;
  window.requestAnimationFrame(updateScene);
}

function setupSoundscape() {
  if (!audioToggle) {
    return null;
  }

  // Sound is off by default, so no audio is downloaded until it is turned on.
  function createAudio(src) {
    const audio = new Audio();
    audio.preload = 'none';
    audio.src = src;
    return audio;
  }

  const ambientAudio = createAudio('assets/audio/ambient.mp3');
  const swooshAudio = createAudio('assets/audio/swoosh.mp3');
  const hoverAudio = createAudio('assets/audio/hover.mp3');
  let fileAudioEnabled = false;
  let fileLastProgress = 0;
  let fileLastScrollSound = 0;
  let volumeLevel = Number(audioVolume?.value || 0.5);

  ambientAudio.loop = true;
  function applyVolume() {
    ambientAudio.volume = 0.32 * volumeLevel;
    swooshAudio.volume = 0.58 * volumeLevel;
    hoverAudio.volume = 0.52 * volumeLevel;
  }

  applyVolume();

  audioVolume?.addEventListener('input', () => {
    volumeLevel = Number(audioVolume.value);
    applyVolume();
  });

  function playAudio(audio) {
    audio.currentTime = 0;
    audio.play().catch(() => {});
  }

  function playSwoosh() {
    if (!fileAudioEnabled) {
      return;
    }

    const sound = swooshAudio.cloneNode();
    sound.volume = swooshAudio.volume;
    sound.addEventListener('ended', () => sound.remove(), { once: true });
    sound.play().catch(() => {});
  }

  function fileToggleState(isEnabled) {
    audioToggle.setAttribute('aria-pressed', String(isEnabled));
    audioToggle.setAttribute('aria-label', isEnabled ? 'Turn sound off' : 'Turn sound on');
    audioToggle.querySelector('.audio-toggle__label').textContent = isEnabled ? 'Sound on' : 'Sound off';
    loaderSound.setAttribute('aria-pressed', String(isEnabled));
    loaderSound.querySelector('.audio-toggle__label').textContent = isEnabled ? 'Sound is on' : 'Turn sound on';
  }

  function filePlayHover() {
    if (fileAudioEnabled) {
      playAudio(hoverAudio);
    }
  }

  function toggleSound() {
    fileAudioEnabled = !fileAudioEnabled;
    fileToggleState(fileAudioEnabled);

    if (fileAudioEnabled) {
      swooshAudio.preload = 'auto';
      hoverAudio.preload = 'auto';
      ambientAudio.play().catch(() => {});
    } else {
      ambientAudio.pause();
      ambientAudio.currentTime = 0;
    }
  }

  audioToggle.addEventListener('click', toggleSound);
  loaderSound.addEventListener('click', toggleSound);

  document.querySelectorAll('a, button:not(.library__trigger):not(.mystery__trigger), .realm__card, .wonder__card, .principle').forEach((element) => {
    element.addEventListener('mouseenter', filePlayHover);
    element.addEventListener('focus', filePlayHover);
    element.addEventListener('click', filePlayHover);
  });

  document.querySelectorAll('.library__trigger, .mystery__trigger').forEach((trigger) => {
    trigger.addEventListener('click', filePlayHover);
  });

  return {
    onHeroProgress(progress) {
      if (!fileAudioEnabled) {
        fileLastProgress = progress;
        return;
      }

      const delta = Math.abs(progress - fileLastProgress);
      const moving = delta > 0.0015;
      if (moving && progress < 0.96 && performance.now() - fileLastScrollSound > 700) {
        playSwoosh();
        fileLastScrollSound = performance.now();
      }
      fileLastProgress = progress;
    },
    playHover: filePlayHover,
  };

}

function resizeCanvas() {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(window.innerWidth * pixelRatio);
  canvas.height = Math.round(window.innerHeight * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

  if (frames.has(lastDrawnIndex)) {
    drawImage(frames.get(lastDrawnIndex));
  }
}

function revealTimelineOnScroll() {
  const timeline = document.querySelector('.timeline');

  if (!('IntersectionObserver' in window)) {
    return;
  }

  const observer = new IntersectionObserver((entries, currentObserver) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        currentObserver.unobserve(entry.target);
      }
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });

  timeline.classList.add('timeline--animated');
  timeline.querySelectorAll('.timeline__item').forEach((item) => {
    observer.observe(item);
  });
}

function revealCivilizationOnScroll() {
  const section = document.querySelector('.civilization');

  if (!section || !('IntersectionObserver' in window)) {
    return;
  }

  const items = section.querySelectorAll('.civilization__feature, .principle');
  const observer = new IntersectionObserver((entries, currentObserver) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        currentObserver.unobserve(entry.target);
      }
    }
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.1 });

  section.classList.add('civilization--animated');
  items.forEach((item) => observer.observe(item));
}

function revealWondersOnScroll() {
  const grid = document.querySelector('.wonder__grid');

  if (!grid || !('IntersectionObserver' in window)) {
    return;
  }

  const cards = grid.querySelectorAll('.wonder__card');
  const observer = new IntersectionObserver((entries, currentObserver) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        currentObserver.unobserve(entry.target);
      }
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.1 });

  grid.classList.add('is-animated');
  cards.forEach((card) => observer.observe(card));
}

function setupJourneyMap() {
  const map = document.querySelector('#journey-map');

  if (!map) {
    return;
  }

  const info = document.querySelector('#journey-info');
  const infoIndex = document.querySelector('#journey-info-index');
  const infoTitle = document.querySelector('#journey-info-title');
  const infoDescription = document.querySelector('#journey-info-description');
  const points = [...map.querySelectorAll('.journey__point')];
  let activePoint = null;
  const locations = {
    valley: {
      index: '01 / 05',
      title: 'The Emerald Valley',
      description: 'An endless landscape of ancient forests, towering mountains and hidden waterfalls.',
    },
    city: {
      index: '02 / 05',
      title: 'The Golden City',
      description: 'The heart of Agartha, where ancient temples and monumental architecture rise from the water.',
    },
    lakes: {
      index: '03 / 05',
      title: 'The Crystal Lakes',
      description: 'Deep turquoise waters surrounded by mysterious rock formations and luminous natural wonders.',
    },
    sanctuaries: {
      index: '04 / 05',
      title: 'The Ancient Sanctuaries',
      description: 'Forgotten temples and sacred places where the secrets of an ancient civilization are believed to remain.',
    },
    forest: {
      index: '05 / 05',
      title: 'The Whispering Forest',
      description: 'A mysterious woodland filled with enormous ancient trees, hidden pathways and secrets waiting to be discovered.',
    },
  };

  function positionInfo(point) {
    if (!point) {
      return;
    }

    const mapRect = map.getBoundingClientRect();
    const pointRect = point.getBoundingClientRect();
    const gap = 12;
    const cardWidth = info.offsetWidth;
    const cardHeight = info.offsetHeight;
    const pointX = pointRect.left - mapRect.left + pointRect.width / 2;
    const pointY = pointRect.top - mapRect.top + pointRect.height / 2;
    const padding = 12;
    const maxLeft = Math.max(padding, mapRect.width - cardWidth - padding);
    const maxTop = Math.max(padding, mapRect.height - cardHeight - padding);
    const clampPlacement = ([left, top]) => [
      Math.min(Math.max(left, padding), maxLeft),
      Math.min(Math.max(top, padding), maxTop),
    ];
    const nearbyPlacements = [
      [pointX + pointRect.width / 2 + gap, pointY - pointRect.height / 2 - cardHeight - gap],
      [pointX - pointRect.width / 2 - cardWidth - gap, pointY - pointRect.height / 2 - cardHeight - gap],
      [pointX + pointRect.width / 2 + gap, pointY + pointRect.height / 2 + gap],
      [pointX - pointRect.width / 2 - cardWidth - gap, pointY + pointRect.height / 2 + gap],
    ].map(clampPlacement);
    const edgePlacements = [
      [Math.min(Math.max(pointX - cardWidth / 2, padding), maxLeft), padding],
      [Math.min(Math.max(pointX - cardWidth / 2, padding), maxLeft), maxTop],
      [padding, Math.min(Math.max(pointY - cardHeight / 2, padding), maxTop)],
      [maxLeft, Math.min(Math.max(pointY - cardHeight / 2, padding), maxTop)],
    ];
    const overlapsPoint = ([left, top]) => (
      left < pointX + pointRect.width / 2 + gap &&
      left + cardWidth > pointX - pointRect.width / 2 - gap &&
      top < pointY + pointRect.height / 2 + gap &&
      top + cardHeight > pointY - pointRect.height / 2 - gap
    );
    const availableNearby = nearbyPlacements.filter((placement) => !overlapsPoint(placement));
    const availableEdges = edgePlacements.filter((placement) => !overlapsPoint(placement));
    const centerX = mapRect.width / 2;
    const centerY = mapRect.height / 2;
    const candidates = availableNearby.length
      ? availableNearby
      : (availableEdges.length ? availableEdges : nearbyPlacements);
    const placement = candidates.sort(([leftA, topA], [leftB, topB]) => {
      const proximityA = Math.hypot(leftA + cardWidth / 2 - pointX, topA + cardHeight / 2 - pointY);
      const proximityB = Math.hypot(leftB + cardWidth / 2 - pointX, topB + cardHeight / 2 - pointY);
      const centerDistanceA = Math.hypot(leftA + cardWidth / 2 - centerX, topA + cardHeight / 2 - centerY);
      const centerDistanceB = Math.hypot(leftB + cardWidth / 2 - centerX, topB + cardHeight / 2 - centerY);
      return proximityA - proximityB - (centerDistanceA - centerDistanceB) * 0.2;
    })[0];
    const [left, top] = placement;

    info.style.left = `${left}px`;
    info.style.top = `${top}px`;
    info.style.right = 'auto';
    info.style.bottom = 'auto';
  }

  function showLocation(locationKey) {
    const location = locations[locationKey];

    if (!location) {
      return;
    }

    for (const point of points) {
      const isActive = point.dataset.location === locationKey;
      point.classList.toggle('is-active', isActive);
      point.setAttribute('aria-expanded', String(isActive));
    }

    activePoint = points.find((point) => point.dataset.location === locationKey) || activePoint;

    infoIndex.textContent = location.index;
    infoTitle.textContent = location.title;
    infoDescription.textContent = location.description;
    info.hidden = false;
    window.requestAnimationFrame(() => positionInfo(activePoint));
  }

  function hideLocation() {
    for (const point of points) {
      point.classList.remove('is-active');
      point.setAttribute('aria-expanded', 'false');
    }

    activePoint = null;
    info.hidden = true;
  }

  function isOpen(point) {
    return activePoint === point && !info.hidden;
  }

  let lastPointerType = '';

  for (const point of points) {
    point.addEventListener('pointerdown', (event) => {
      lastPointerType = event.pointerType;
    });

    // Mouse: the card follows the hover and disappears when the cursor leaves.
    point.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') {
        showLocation(point.dataset.location);
      }
    });

    point.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse' && isOpen(point)) {
        hideLocation();
      }
    });

    // Touch and keyboard: tap/Enter opens the card, the same tap again closes it.
    point.addEventListener('click', () => {
      const pointerType = lastPointerType;
      lastPointerType = '';

      if (pointerType === 'mouse') {
        return;
      }

      if (isOpen(point)) {
        hideLocation();
      } else {
        showLocation(point.dataset.location);
      }
    });

    point.addEventListener('focus', () => {
      if (point.matches(':focus-visible')) {
        showLocation(point.dataset.location);
      }
    });

    point.addEventListener('blur', () => {
      if (isOpen(point) && !point.matches(':hover')) {
        hideLocation();
      }
    });
  }

  // Tapping anywhere outside the points closes the card.
  document.addEventListener('pointerdown', (event) => {
    if (activePoint && !event.target.closest('.journey__point')) {
      hideLocation();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && activePoint) {
      hideLocation();
    }
  });

  window.addEventListener('resize', () => positionInfo(activePoint));
}

function setupLibraryAccordion() {
  const accordion = document.querySelector('[data-library-accordion]');

  if (!accordion) {
    return;
  }

  const items = [...accordion.querySelectorAll('.library__item')];

  function showItem(item) {
    for (const currentItem of items) {
      const trigger = currentItem.querySelector('.library__trigger');
      const story = currentItem.querySelector('.library__story');
      const isActive = currentItem === item;

      currentItem.classList.toggle('is-active', isActive);
      trigger.setAttribute('aria-expanded', String(isActive));
      story.setAttribute('aria-hidden', String(!isActive));
    }
  }

  for (const item of items) {
    item.querySelector('.library__trigger').addEventListener('click', () => {
      showItem(item);
    });
  }

  const initialItem = items.find((item) => item.classList.contains('is-active')) || items[0];
  showItem(initialItem);
}

function setupMysteries() {
  const list = document.querySelector('[data-mysteries]');

  if (!list) {
    return;
  }

  const cards = [...list.querySelectorAll('.mystery__card')];

  function showCard(card) {
    for (const currentCard of cards) {
      const trigger = currentCard.querySelector('.mystery__trigger');
      const answer = currentCard.querySelector('.mystery__answer');
      const isActive = currentCard === card;

      currentCard.classList.toggle('is-active', isActive);
      trigger.setAttribute('aria-expanded', String(isActive));
      answer.setAttribute('aria-hidden', String(!isActive));
    }
  }

  for (const card of cards) {
    card.querySelector('.mystery__trigger').addEventListener('click', () => {
      showCard(card);
    });
  }

  const initialCard = cards.find((card) => card.classList.contains('is-active')) || cards[0];
  showCard(initialCard);
}

// Coarse to fine, so the whole descent is covered evenly from the first seconds.
function downloadOrder() {
  const order = new Set();

  for (let stride = 32; stride >= 1; stride /= 2) {
    for (let index = 0; index < FRAME_COUNT; index += stride) {
      order.add(index);
    }
  }

  return [...order];
}

function downloadSequence(onProgress) {
  const order = downloadOrder();
  const required = order.filter((index) => index % LOADER_STRIDE === 0).length;
  let next = 0;
  let settled = 0;

  async function worker() {
    while (next < order.length) {
      const index = order[next];
      next += 1;
      await downloadFrame(index).catch(() => {});

      if (index % LOADER_STRIDE === 0) {
        settled += 1;
        onProgress(settled / required);
      }
    }
  }

  for (let count = 0; count < DOWNLOAD_CONCURRENCY; count += 1) {
    worker();
  }
}

function runLoader() {
  const root = document.documentElement;

  if (!root.classList.contains('is-loading')) {
    // Reduced motion shows a single still frame, so it has no sequence to fetch.
    if (!reducedMotion.matches) {
      downloadSequence(() => {});
    }

    return;
  }

  const covered = document.querySelectorAll('main, .skip-link');
  covered.forEach((element) => { element.inert = true; });

  const ready = new Promise((resolve) => {
    downloadSequence((progress) => {
      const percent = Math.round(progress * 100);
      loaderBar.style.transform = `scaleX(${progress})`;
      loaderBar.parentElement.setAttribute('aria-valuenow', String(percent));

      if (progress === 1) {
        resolve();
      }
    });
  });
  const wait = (time) => new Promise((resolve) => { window.setTimeout(resolve, time); });
  const firstFrame = loadFrame(0).catch(() => {});

  Promise.race([
    Promise.all([ready, firstFrame, wait(LOADER_MIN_TIME)]),
    wait(LOADER_MAX_TIME),
  ]).then(() => {
    covered.forEach((element) => { element.inert = false; });
    loader.inert = true;
    root.classList.remove('is-loading');
    requestSceneUpdate();
  });
}

page.classList.add('is-enhanced');
page.classList.toggle('is-reduced-motion', reducedMotion.matches);
revealTimelineOnScroll();
revealCivilizationOnScroll();
revealWondersOnScroll();
setupJourneyMap();
setupLibraryAccordion();
setupMysteries();
soundscape = setupSoundscape();
runLoader();
resizeCanvas();
requestSceneUpdate();

loadFrame(0)
  .then((image) => {
    showFrame(0, image);
    status.classList.add('is-hidden');
    preloadAround(0);
  })
  .catch(() => {
    status.textContent = 'The scene could not load. Please refresh to try again.';
  });

scrollCue.addEventListener('click', () => {
  window.scrollBy({ top: window.innerHeight * 0.85, behavior: 'smooth' });
});

window.addEventListener('scroll', requestSceneUpdate, { passive: true });
window.addEventListener('resize', () => {
  resizeCanvas();
  requestSceneUpdate();
});
reducedMotion.addEventListener('change', () => {
  page.classList.toggle('is-reduced-motion', reducedMotion.matches);
  requestSceneUpdate();
});
