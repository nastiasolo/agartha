# Agartha — The World Below

A cinematic scroll experience about Agartha, the legendary kingdom said to lie beneath the Earth.

**Live site → [agartha-three.vercel.app](https://agartha-three.vercel.app/)**

![Agartha hero](docs/screenshots/hero.jpg)

## Features

- **Scroll-driven descent.** The opening is a 363-frame image sequence drawn on a `<canvas>` and scrubbed by scroll. A short loader fetches every 4th frame before the page opens, so scrolling responds from the first moment; the remaining frames download in the background. Only a few decoded frames are kept in memory at a time.
- **Story captions.** Three legend captions and a finale fade in at set points of the descent, with a progress rail and a scene counter.
- **Custom soundscape.** Ambient loop, hover and swoosh effects, with a volume slider and a sound on/off toggle in the navbar. Sound is off until the visitor turns it on.
- **Interactive map.** Five points on an illustrated map. On desktop the info card follows the hover; on touch a tap opens it and a second tap (or a tap elsewhere) closes it, so it never hides the other points.
- **Accordions.** The Library of Secrets and the Mysteries sections reveal their stories one at a time.
- **Paper texture.** A paper and grain overlay sits on top of the whole page for a printed, aged look.
- **Responsive.** Separate layouts for desktop and mobile, including a compact mobile navbar.
- **Accessible.** Semantic sections and headings, a skip link, keyboard-operable map and accordions, `aria-expanded` states, and a `prefers-reduced-motion` mode that replaces the scroll animation with a static layout.
- **No build step.** Plain HTML, CSS and JavaScript, with no dependencies or framework.

## Sections

| | |
|---|---|
| ![Descent](docs/screenshots/descent.jpg) | ![Five Realms](docs/screenshots/realms.jpg) |
| **The descent:** scroll-scrubbed legend captions | **Five Realms of Agartha** |
| ![Map](docs/screenshots/journey.jpg) | ![Library](docs/screenshots/library.jpg) |
| **Your Journey Begins Here:** the interactive map | **The Library of Secrets** |
| ![Wonders](docs/screenshots/wonders.jpg) | ![Mysteries](docs/screenshots/mysteries.jpg) |
| **Wonders of Agartha** | **The Mysteries** |

![Finale](docs/screenshots/final.jpg)

### Mobile

<p>
  <img src="docs/screenshots/mobile-hero.jpg" alt="Mobile hero" width="260">
  <img src="docs/screenshots/mobile-journey.jpg" alt="Mobile map with an open location card" width="260">
</p>

## Running locally

Any static file server works:

```bash
git clone https://github.com/nastiasolo/agartha.git
cd agartha
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Project structure

```
index.html
assets/
  css/styles.css        all styles
  js/script.js          scroll sequence, soundscape, map, accordions, reveal animations
  audio/                ambient loop, hover and swoosh sounds
  images/
    frames/             363 WebP frames for the scroll sequence
    realms/             Five Realms images
    wonders/            Wonders images
    civilization.webp, library.webp, map.webp, final.webp
    paper.webp          paper texture overlay
docs/screenshots/       images used in this README
```

## Deployment

The site is deployed on Vercel as a static site, with no build command.

## Note

Agartha is a legend. The text is written as myth and storytelling, not as historical fact.
