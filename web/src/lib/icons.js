// The app's icons: original simple line drawings on a 24×24 grid, drawn by components/Icon.svelte
// with a 1.8 stroke in currentColor (round caps and joins, no fill). Plain data, so node --test
// can check it. Each icon lists its shapes:
//   paths    SVG path data
//   circles  [cx, cy, r]
//   rects    [x, y, width, height, rx]
// A small circle (r ≈ 1) drawn with the stroke reads as a solid dot.

const icon = (shapes) => Object.freeze(shapes);

export const ICONS = Object.freeze({
  // --- Navigation ---
  browse: icon({ rects: [[8, 3.5, 12, 17, 2.5]], paths: ['M5 6.5v11.5a2.5 2.5 0 0 0 2.5 2.5'] }),
  list: icon({ rects: [[4, 4, 6.5, 6.5, 1.5], [13.5, 4, 6.5, 6.5, 1.5], [4, 13.5, 6.5, 6.5, 1.5], [13.5, 13.5, 6.5, 6.5, 1.5]] }),
  add: icon({ paths: ['M12 5v14M5 12h14'] }),
  addMany: icon({ paths: ['M4 6h11M4 11h11M4 16h6M17.5 13v8M13.5 17h8'] }),
  menu: icon({ paths: ['M4 7h16M4 12h16M4 17h16'] }),

  // --- Small controls ---
  close: icon({ paths: ['M6 6l12 12M18 6L6 18'] }),
  x: icon({ paths: ['M8 8l8 8M16 8l-8 8'] }),
  plus: icon({ paths: ['M12 7v10M7 12h10'] }),
  check: icon({ paths: ['M5 12.5l4.5 4.5L19 7.5'] }),
  chevronLeft: icon({ paths: ['M15 5l-7 7 7 7'] }),
  chevronRight: icon({ paths: ['M9 5l7 7-7 7'] }),
  chevronDown: icon({ paths: ['M5 9l7 7 7-7'] }),
  more: icon({ circles: [[6, 12, 1.2], [12, 12, 1.2], [18, 12, 1.2]] }),
  info: icon({ circles: [[12, 12, 9]], paths: ['M12 11v5.5M12 7.5v.01'] }),
  warning: icon({ paths: ['M12 4L2.8 20h18.4L12 4zM12 10v4.5M12 17.5v.01'] }),

  // --- Browse: filter and order ---
  filter: icon({ circles: [[15, 7, 2], [9, 17, 2]], paths: ['M4 7h9M17 7h3M4 17h3M11 17h9'] }),
  shuffle: icon({
    paths: [
      'M4 7h3.5c4.5 0 5.5 10 10 10H20M4 17h3.5c1.7 0 2.9-1.4 3.9-3.2M14.6 10.2c1-1.8 2.2-3.2 3.9-3.2H20',
      'M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5',
    ],
  }),
  sortAz: icon({ paths: ['M4 10l3-7 3 7M5 7.8h4M4 14h6l-6 7h6M17 4v16M14 17l3 3 3-3'] }),
  clock: icon({ circles: [[12, 12, 9]], paths: ['M12 7v5l3 2'] }),

  // --- Titles and their actions ---
  search: icon({ circles: [[11, 11, 6.5]], paths: ['M20 20l-4.4-4.4'] }),
  edit: icon({ paths: ['M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4zM13.5 6.5l4 4'] }),
  trash: icon({
    paths: ['M4 7h16M10 11v6M14 11v6M9 7V4.5h6V7', 'M6 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5L18 7'],
  }),
  external: icon({
    paths: ['M14 4h6v6M20 4l-9 9', 'M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10'],
  }),
  star: icon({ paths: ['M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z'] }),
  film: icon({ rects: [[3.5, 4, 17, 16, 2]], paths: ['M7.5 4v16M16.5 4v16M3.5 9h4M3.5 15h4M16.5 9h4M16.5 15h4'] }),
  tv: icon({ rects: [[3, 5, 18, 12.5, 2]], paths: ['M8 21h8M12 17.5V21'] }),
  undo: icon({ paths: ['M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11'] }),
  swap: icon({ paths: ['M7 4L4 7l3 3M4 7h13M17 14l3 3-3 3M20 17H7'] }),
  tag: icon({
    circles: [[8, 8, 1.5]],
    paths: ['M3.5 12.5v-8a1 1 0 0 1 1-1h8l8 8a1.4 1.4 0 0 1 0 2l-7 7a1.4 1.4 0 0 1-2 0z'],
  }),
  eye: icon({ circles: [[12, 12, 3]], paths: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z'] }),

  // --- Menu ---
  download: icon({ paths: ['M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14'] }),
  upload: icon({ paths: ['M12 15V4M7.5 8.5L12 4l4.5 4.5M5 19.5h14'] }),

  // --- App shell ---
  offline: icon({
    paths: ['M3 3l18 18M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.7M19 12.9a10 10 0 0 0-2.3-1.7M2 8.8a15 15 0 0 1 4.1-2.6M22 8.8A15 15 0 0 0 11 5.1M12 20h.01'],
  }),
});

/** Every icon name (web/test/icons.test.js checks them). */
export const ICON_NAMES = Object.freeze(Object.keys(ICONS));
