(async function initPixelGarden() {
  const GRID_SIZE = 8;

  const FALLBACK_DATA = {
    palette: [
      { stem: "#9e9a51", head: "#9dcbed" },
      { stem: "#4e4f27", head: "#95aaad" },
      { stem: "#5b4722", head: "#b1b4d5" },
      { stem: "#b0b735", head: "#9dcbed" },
      { stem: "#556B2F", head: "#E07A5F" },
      { stem: "#9babaa", head: "#4f181d" },
      { stem: "#b0b735", head: "#e49cff" },
      { stem: "#57552e", head: "#e3a3a4" },
      { stem: "#b0b735", head: "#f3c817" },
      { stem: "#6a332c", head: "#f58021" },
      { stem: "#556B2F", head: "#b0b735" }
    ],
    flowers: []
  };

  let flowerLibrary = FALLBACK_DATA;

  try {
    const response = await fetch("./flowers.json");
    if (response.ok) {
      flowerLibrary = await response.json();
    }
  } catch (err) {
    console.warn("Live server json load", err);
  }

  function snapToGrid(value) {
    return Math.round(value / GRID_SIZE) * GRID_SIZE;
  }

  function getViewportSize() {
    const width = document.documentElement.clientWidth || window.innerWidth;
    const height = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    return { width, height };
  }

  function getObjectScale() {
    const { width } = getViewportSize();
    if (width >= 1280) return 1;
    const ratio = (width - 480) / (1280 - 480);
    return Math.max(0.42, Math.min(1, 0.5 + ratio * 0.5));
  }

  const noteEl = document.querySelector(".note");
  const previewStackEl = document.getElementById("previewStack");

  function applyObjectScaleToCards() {
    const scale = getObjectScale();
    if (!previewStackEl) return;
    previewStackEl.querySelectorAll(".preview-card").forEach((card) => {
      card.style.setProperty("--obj-scale", scale.toFixed(3));
    });
  }

  function getScaledCardSize(card, fallbackW = 240, fallbackH = 92) {
    const scale = getObjectScale();
    const rawW = card.offsetWidth || fallbackW;
    const rawH = card.offsetHeight || fallbackH;
    return {
      width: Math.max(16, Math.ceil(rawW * scale)),
      height: Math.max(16, Math.ceil(rawH * scale))
    };
  }

  // --- PREVIEW THE WITCH: CHỈ HIỂN THỊ 1 LÁ BÀI (BỎ TITLE VERTICAL) ---
  let witchCardsPool = [];
  let currentWitchCard = null;
  let lastWitchIndex = -1;

  function drawPixelPatternToCanvas(
    canvasEl,
    pattern,
    cellPx = GRID_SIZE,
    primaryColor = "#4e4035",
    accentColor = "#8B9E44"
  ) {
    if (!canvasEl) return;
    const rows = Array.isArray(pattern) ? pattern.length : 0;
    const cols = rows > 0 && pattern[0] ? pattern[0].length : 0;
    if (!rows || !cols) return;

    canvasEl.width = cols * cellPx;
    canvasEl.height = rows * cellPx;
    canvasEl.style.width = `${cols * cellPx}px`;
    canvasEl.style.height = `${rows * cellPx}px`;

    const cCtx = canvasEl.getContext("2d");
    cCtx.clearRect(0, 0, canvasEl.width, canvasEl.height);

    for (let r = 0; r < rows; r++) {
      const line = pattern[r] || "";
      for (let c = 0; c < line.length; c++) {
        const ch = line[c];
        if (!ch || ch === ".") continue;
        cCtx.fillStyle = ch === "P" ? primaryColor : accentColor;
        cCtx.fillRect(c * cellPx + 0.5, r * cellPx + 0.5, cellPx - 1, cellPx - 1);
      }
    }
  }

  function syncWitchPreviewLayout(card) {
    const witchCardEl = previewStackEl
      ? previewStackEl.querySelector(".preview-card--witch")
      : null;
    if (!witchCardEl) return;

    const styles = getComputedStyle(witchCardEl);
    const neonPrimary = styles.getPropertyValue("--witch-neon").trim() || "#e7f70e";
    const neonAccent = styles.getPropertyValue("--witch-neon-accent").trim() || "#c7dc7c";

    const cardCols =
      card && Array.isArray(card.pattern) && card.pattern[0] ? card.pattern[0].length : 30;
    const offsetCols = 2;
    witchCardEl.style.setProperty("--title-cols", String(cardCols));
    witchCardEl.style.setProperty("--offset-cols", String(offsetCols));

    const cardCanvas = witchCardEl.querySelector(".witch-card-canvas");
    if (cardCanvas && card && Array.isArray(card.pattern)) {
      drawPixelPatternToCanvas(cardCanvas, card.pattern, GRID_SIZE, neonPrimary, neonAccent);
    }
  }

  function pickRandomWitchCard() {
    if (!witchCardsPool.length) {
      syncWitchPreviewLayout(null);
      return null;
    }
    let idx = Math.floor(Math.random() * witchCardsPool.length);
    if (witchCardsPool.length > 1 && idx === lastWitchIndex) {
      idx = (idx + 1) % witchCardsPool.length;
    }
    lastWitchIndex = idx;
    currentWitchCard = witchCardsPool[idx];
    syncWitchPreviewLayout(currentWitchCard);
    return currentWitchCard;
  }

  async function fetchFirstAvailableJson(paths) {
    for (const p of paths) {
      try {
        const res = await fetch(p);
        if (res.ok) {
          return await res.json();
        }
      } catch {
        // Thử đường dẫn tiếp theo
      }
    }
    return null;
  }

  // --- HỖ TRỢ TÍNH TOÁN VỊ TRÍ RẢI RÁC KHÔNG CHỒNG LẤP ---
  function getOverlapArea(a, b, pad = 16) {
    const ax1 = a.left - pad;
    const ay1 = a.top - pad;
    const ax2 = a.left + a.width + pad;
    const ay2 = a.top + a.height + pad;

    const bx1 = b.left;
    const by1 = b.top;
    const bx2 = b.left + b.width;
    const by2 = b.top + b.height;

    const dx = Math.max(0, Math.min(ax2, bx2) - Math.max(ax1, bx1));
    const dy = Math.max(0, Math.min(ay2, by2) - Math.max(ay1, by1));
    return dx * dy;
  }

  function rectsOverlap(a, b, pad = 16) {
    return !(
      a.left + a.width + pad <= b.left ||
      a.left - pad >= b.left + b.width ||
      a.top + a.height + pad <= b.top ||
      a.top - pad >= b.top + b.height
    );
  }

  function getForbiddenRects() {
    const rects = [];
    if (noteEl) {
      const r = noteEl.getBoundingClientRect();
      rects.push({ left: r.left, top: r.top, width: r.width, height: r.height });
    }
    const consoleBox = document.getElementById("guideConsole");
    if (consoleBox && consoleBox.style.display !== "none") {
      const c = consoleBox.getBoundingClientRect();
      rects.push({ left: c.left, top: c.top, width: c.width, height: c.height });
    }
    return rects;
  }

  function findNonOverlappingSpot(cardW, cardH, blockedRects, bottomReserve = 96) {
    const { width, height } = getViewportSize();
    const maxLeft = Math.max(GRID_SIZE, Math.floor((width - cardW - GRID_SIZE) / GRID_SIZE) * GRID_SIZE);
    const maxTop = Math.max(GRID_SIZE, Math.floor((height - cardH - bottomReserve) / GRID_SIZE) * GRID_SIZE);

    for (let i = 0; i < 500; i++) {
      const candLeft = snapToGrid(GRID_SIZE + Math.random() * Math.max(0, maxLeft - GRID_SIZE));
      const candTop = snapToGrid(GRID_SIZE + Math.random() * Math.max(0, maxTop - GRID_SIZE));
      const candidate = { left: candLeft, top: candTop, width: cardW, height: cardH };

      const hits = blockedRects.some((rect) => rectsOverlap(candidate, rect, 14));
      if (!hits) return candidate;
    }

    for (let y = GRID_SIZE; y <= maxTop; y += GRID_SIZE * 2) {
      for (let x = GRID_SIZE; x <= maxLeft; x += GRID_SIZE * 2) {
        const candidate = { left: snapToGrid(x), top: snapToGrid(y), width: cardW, height: cardH };
        const hits = blockedRects.some((rect) => rectsOverlap(candidate, rect, 10));
        if (!hits) return candidate;
      }
    }

    let bestSpot = { left: GRID_SIZE, top: GRID_SIZE };
    let minOverlap = Infinity;
    for (let y = GRID_SIZE; y <= maxTop; y += GRID_SIZE * 2) {
      for (let x = GRID_SIZE; x <= maxLeft; x += GRID_SIZE * 2) {
        const candidate = { left: snapToGrid(x), top: snapToGrid(y), width: cardW, height: cardH };
        let overlap = 0;
        for (const rect of blockedRects) {
          overlap += getOverlapArea(candidate, rect, 8);
          if (overlap >= minOverlap) break;
        }
        if (overlap < minOverlap) {
          minOverlap = overlap;
          bestSpot = candidate;
        }
      }
    }
    return bestSpot;
  }

  // --- 4 CON MỌNG CHEESE: TẢN ĐỀU 4 VÙNG, KHÔNG ĐÈ DỰ ÁN/NOTE/CONSOLE, XẾP NGAY NGẮN KHI HOVER ĐÚNG TÊN ---
  let isMongCheeseArranged = false;

  function getMongCheeseCards() {
    if (!previewStackEl) return [];
    return Array.from(previewStackEl.querySelectorAll(".preview-card--mong-cheese"));
  }

  function layoutMongCheeseScattered(allBlockedRects = []) {
    const cards = getMongCheeseCards();
    if (!cards.length) return;

    const { width, height } = getViewportSize();
    const bottomReserve = Math.max(76, Math.round(110 * getObjectScale()));
    const activeBlocked = [...allBlockedRects];

    const quadrants = [
      { minX: GRID_SIZE, maxX: width * 0.45, minY: GRID_SIZE, maxY: height * 0.45 },
      { minX: width * 0.55, maxX: width - GRID_SIZE, minY: GRID_SIZE, maxY: height * 0.45 },
      { minX: GRID_SIZE, maxX: width * 0.45, minY: height * 0.45, maxY: height - bottomReserve },
      { minX: width * 0.55, maxX: width - GRID_SIZE, minY: height * 0.45, maxY: height - bottomReserve }
    ];

    cards.forEach((card, idx) => {
      card.classList.remove("is-lined-up");
      const { width: cardW, height: cardH } = getScaledCardSize(card, 128, 128);

      const q = quadrants[idx % quadrants.length];
      const qMinLeft = Math.max(GRID_SIZE, Math.floor(q.minX / GRID_SIZE) * GRID_SIZE);
      const qMaxLeft = Math.max(
        qMinLeft,
        Math.min(
          Math.floor((width - cardW - GRID_SIZE) / GRID_SIZE) * GRID_SIZE,
          Math.floor((q.maxX - cardW) / GRID_SIZE) * GRID_SIZE
        )
      );
      const qMinTop = Math.max(GRID_SIZE, Math.floor(q.minY / GRID_SIZE) * GRID_SIZE);
      const qMaxTop = Math.max(
        qMinTop,
        Math.min(
          Math.floor((height - cardH - bottomReserve) / GRID_SIZE) * GRID_SIZE,
          Math.floor((q.maxY - cardH) / GRID_SIZE) * GRID_SIZE
        )
      );

      let chosen = null;

      for (let i = 0; i < 200; i++) {
        const candLeft = snapToGrid(qMinLeft + Math.random() * Math.max(0, qMaxLeft - qMinLeft));
        const candTop = snapToGrid(qMinTop + Math.random() * Math.max(0, qMaxTop - qMinTop));
        const candidate = { left: candLeft, top: candTop, width: cardW, height: cardH };

        if (!activeBlocked.some((r) => rectsOverlap(candidate, r, 12))) {
          chosen = candidate;
          break;
        }
      }

      if (!chosen) {
        chosen = findNonOverlappingSpot(cardW, cardH, activeBlocked, bottomReserve);
      }

      card.style.left = `${chosen.left}px`;
      card.style.top = `${chosen.top}px`;

      activeBlocked.push({ left: chosen.left, top: chosen.top, width: cardW, height: cardH });
    });
  }

  function layoutMongCheeseBottomCenter() {
    const cards = getMongCheeseCards();
    if (!cards.length) return;
    const { width, height } = getViewportSize();
    const scale = getObjectScale();
    const gap = Math.max(GRID_SIZE, snapToGrid(GRID_SIZE * 2 * scale));

    const sizes = cards.map((c) => getScaledCardSize(c, 128, 128));
    const totalWidth = sizes.reduce((sum, s, idx) => sum + s.width + (idx > 0 ? gap : 0), 0);
    const maxCardH = Math.max(...sizes.map((s) => s.height));

    const startLeft = snapToGrid(Math.max(GRID_SIZE, (width - totalWidth) / 2));
    const bottomPad = Math.max(GRID_SIZE * 7, snapToGrid(GRID_SIZE * 11 * scale));
    const targetTop = snapToGrid(Math.max(GRID_SIZE, height - maxCardH - bottomPad));

    let cursorX = startLeft;
    cards.forEach((card, idx) => {
      card.classList.add("is-lined-up");
      card.style.left = `${snapToGrid(cursorX)}px`;
      card.style.top = `${targetTop}px`;
      cursorX += sizes[idx].width + gap;
    });
  }

  function arrangeMongCheeseAndStay() {
    isMongCheeseArranged = true;
    clearTimeout(enlargeTimer);

    const triggerEl = document.querySelector(`.title-trigger[data-preview-id="mong_cheese"]`);
    if (triggerEl) {
      triggerEl.classList.add("is-active");
    }

    layoutMongCheeseBottomCenter();
  }

  // --- MỤC PLAYGROUNDS (STACKED TOYS): LUÔN Ở DƯỚI, KHÔNG ĐÈ LÊN NHAU & DỰ ÁN KHÁC ---
  let isStackedToysArranged = false;

  function getStackedToyCards() {
    if (!previewStackEl) return [];
    return Array.from(previewStackEl.querySelectorAll(".preview-card--stacked-toy"));
  }

  function layoutStackedToysScattered(blockedRects = []) {
    const cards = getStackedToyCards();
    if (!cards.length) return;

    const activeBlocked = [...blockedRects];
    const bottomReserve = Math.max(72, Math.round(96 * getObjectScale()));

    cards.forEach((card) => {
      card.classList.remove("is-stacked");
      card.style.zIndex = "1";
      const { width: cardW, height: cardH } = getScaledCardSize(card, 300, 220);

      const spot = findNonOverlappingSpot(cardW, cardH, activeBlocked, bottomReserve);
      card.style.left = `${spot.left}px`;
      card.style.top = `${spot.top}px`;

      activeBlocked.push({ left: spot.left, top: spot.top, width: cardW, height: cardH });
    });
  }

  function layoutStackedToysAsStack() {
    const cards = getStackedToyCards();
    if (!cards.length) return;
    const { width, height } = getViewportSize();
    const scale = getObjectScale();

    const firstSize = getScaledCardSize(cards[0], 300, 220);
    const maxCardH = Math.max(...cards.map((c) => getScaledCardSize(c, 300, 220).height));
    const stepOffset = GRID_SIZE;

    const stackSpanW = firstSize.width + (cards.length - 1) * stepOffset;
    const stackSpanH = maxCardH + (cards.length - 1) * stepOffset;

    const rightPad = Math.max(GRID_SIZE * 2, snapToGrid(GRID_SIZE * 4 * scale));
    const bottomPad = Math.max(GRID_SIZE * 8, snapToGrid(GRID_SIZE * 14 * scale));

    const baseLeft = snapToGrid(Math.max(GRID_SIZE, width - stackSpanW - rightPad));
    const baseTop = snapToGrid(Math.max(GRID_SIZE, height - stackSpanH - bottomPad));

    cards.forEach((card, idx) => {
      card.classList.add("is-stacked");
      card.style.left = `${snapToGrid(baseLeft + idx * stepOffset)}px`;
      card.style.top = `${snapToGrid(baseTop + idx * stepOffset)}px`;
      card.style.zIndex = String(1 + idx * 0.1);
    });
  }

  function arrangePlaygroundsAndStay() {
    isStackedToysArranged = true;
    clearTimeout(enlargeTimer);

    const triggerEl = document.querySelector(`.title-trigger[data-preview-id="playgrounds"]`);
    if (triggerEl) {
      triggerEl.classList.add("is-active");
    }

    layoutStackedToysAsStack();
  }

  function placeProjectNotesRandomly() {
    if (!previewStackEl) return;
    applyObjectScaleToCards();

    const forbiddenOnly = getForbiddenRects();
    const blockedRects = [...forbiddenOnly];
    const bottomReserve = Math.max(72, Math.round(96 * getObjectScale()));

    if (isStackedToysArranged) {
      layoutStackedToysAsStack();
      getStackedToyCards().forEach((c) => {
        const { width: w, height: h } = getScaledCardSize(c, 300, 220);
        blockedRects.push({
          left: parseInt(c.style.left, 10) || 0,
          top: parseInt(c.style.top, 10) || 0,
          width: w,
          height: h
        });
      });
    } else {
      layoutStackedToysScattered(blockedRects);
      getStackedToyCards().forEach((c) => {
        const { width: w, height: h } = getScaledCardSize(c, 300, 220);
        blockedRects.push({
          left: parseInt(c.style.left, 10) || 0,
          top: parseInt(c.style.top, 10) || 0,
          width: w,
          height: h
        });
      });
    }

    const otherCards = Array.from(
      previewStackEl.querySelectorAll(".preview-card:not(.preview-card--mong-cheese):not(.preview-card--stacked-toy)")
    );
    const sortedOthers = [...otherCards].sort((a, b) => {
      const sa = getScaledCardSize(a);
      const sb = getScaledCardSize(b);
      return sb.width * sb.height - sa.width * sa.height;
    });

    sortedOthers.forEach((card) => {
      card.style.zIndex = "2";
      const { width: cardW, height: cardH } = getScaledCardSize(card, 240, 92);

      const spot = findNonOverlappingSpot(cardW, cardH, blockedRects, bottomReserve);
      card.style.left = `${spot.left}px`;
      card.style.top = `${spot.top}px`;

      blockedRects.push({ left: spot.left, top: spot.top, width: cardW, height: cardH });
    });

    if (isMongCheeseArranged) {
      layoutMongCheeseBottomCenter();
    } else {
      layoutMongCheeseScattered(blockedRects);
    }
  }

  function keepProjectNotesInViewport() {
    if (!previewStackEl) return;
    applyObjectScaleToCards();
    const { width, height } = getViewportSize();

    previewStackEl
      .querySelectorAll(".preview-card:not(.preview-card--mong-cheese):not(.preview-card--stacked-toy)")
      .forEach((card) => {
        const { width: cardW, height: cardH } = getScaledCardSize(card);
        const maxLeft = Math.max(0, Math.floor((width - cardW) / GRID_SIZE) * GRID_SIZE);
        const maxTop = Math.max(0, Math.floor((height - cardH) / GRID_SIZE) * GRID_SIZE);
        const curLeft = parseInt(card.style.left, 10) || 0;
        const curTop = parseInt(card.style.top, 10) || 0;
        card.style.left = `${Math.max(0, Math.min(snapToGrid(curLeft), maxLeft))}px`;
        card.style.top = `${Math.max(0, Math.min(snapToGrid(curTop), maxTop))}px`;
      });

    if (isStackedToysArranged) {
      layoutStackedToysAsStack();
    } else {
      previewStackEl.querySelectorAll(".preview-card--stacked-toy").forEach((card) => {
        const { width: cardW, height: cardH } = getScaledCardSize(card, 300, 220);
        const maxLeft = Math.max(0, Math.floor((width - cardW) / GRID_SIZE) * GRID_SIZE);
        const maxTop = Math.max(0, Math.floor((height - cardH) / GRID_SIZE) * GRID_SIZE);
        const curLeft = parseInt(card.style.left, 10) || 0;
        const curTop = parseInt(card.style.top, 10) || 0;
        card.style.left = `${Math.max(0, Math.min(snapToGrid(curLeft), maxLeft))}px`;
        card.style.top = `${Math.max(0, Math.min(snapToGrid(curTop), maxTop))}px`;
      });
    }

    if (isMongCheeseArranged) {
      layoutMongCheeseBottomCenter();
    } else {
      previewStackEl.querySelectorAll(".preview-card--mong-cheese").forEach((card) => {
        const { width: cardW, height: cardH } = getScaledCardSize(card, 128, 128);
        const maxLeft = Math.max(0, Math.floor((width - cardW) / GRID_SIZE) * GRID_SIZE);
        const maxTop = Math.max(0, Math.floor((height - cardH) / GRID_SIZE) * GRID_SIZE);
        const curLeft = parseInt(card.style.left, 10) || 0;
        const curTop = parseInt(card.style.top, 10) || 0;
        card.style.left = `${Math.max(0, Math.min(snapToGrid(curLeft), maxLeft))}px`;
        card.style.top = `${Math.max(0, Math.min(snapToGrid(curTop), maxTop))}px`;
      });
    }
  }

  let enlargeTimer = null;

  function setEnlargeProjectNote(id, enlarge) {
    if (id === "mong_cheese") {
      if (enlarge) {
        arrangeMongCheeseAndStay();
      }
      return;
    }

    if (id === "playgrounds") {
      if (enlarge) {
        arrangePlaygroundsAndStay();
      }
      return;
    }

    if (!previewStackEl) return;
    clearTimeout(enlargeTimer);

    const targetCard = previewStackEl.querySelector(`.preview-card[data-preview-id="${id}"]`);
    const triggerEl = document.querySelector(`.title-trigger[data-preview-id="${id}"]`);
    if (!targetCard) return;

    previewStackEl.querySelectorAll(".preview-card").forEach((c) => c.classList.remove("is-enlarged"));
    document.querySelectorAll(".title-trigger").forEach((t) => {
      const pId = t.getAttribute("data-preview-id");
      if (!(pId === "mong_cheese" && isMongCheeseArranged) && !(pId === "playgrounds" && isStackedToysArranged)) {
        t.classList.remove("is-active");
      }
    });

    if (enlarge) {
      if (id === "the_witch") {
        pickRandomWitchCard();
      }
      targetCard.classList.add("is-enlarged");
      if (triggerEl) triggerEl.classList.add("is-active");
    }
  }

  // gridsnap both items
  function makeDraggable(targetEl, handleEl, options = {}) {
    const {
      ignoreSelector = "button",
      onDragMove = null,
      onDragEnd = null
    } = options;

    let isDragging = false;
    let hasMoved = false;
    let startX = 0;
    let startY = 0;
    let initialLeft = 0;
    let initialTop = 0;

    function onStart(clientX, clientY) {
      isDragging = true;
      hasMoved = false;
      targetEl.classList.add("is-dragging");
      const rect = targetEl.getBoundingClientRect();
      initialLeft = snapToGrid(rect.left);
      initialTop = snapToGrid(rect.top);
      startX = clientX;
      startY = clientY;

      targetEl.style.position = "fixed";
      targetEl.style.margin = "0";
      targetEl.style.left = `${initialLeft}px`;
      targetEl.style.top = `${initialTop}px`;
      targetEl.style.right = "auto";
      targetEl.style.bottom = "auto";
    }

    function onMove(clientX, clientY) {
      if (!isDragging) return;
      const dx = clientX - startX;
      const dy = clientY - startY;

      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        hasMoved = true;
      }

      const { width, height } = getViewportSize();
      const snappedLeft = snapToGrid(initialLeft + dx);
      const snappedTop = snapToGrid(initialTop + dy);

      const rect = targetEl.getBoundingClientRect();
      const elW = Math.ceil(rect.width) || targetEl.offsetWidth;
      const elH = Math.ceil(rect.height) || targetEl.offsetHeight;

      const maxLeft = Math.max(0, Math.floor((width - elW) / GRID_SIZE) * GRID_SIZE);
      const maxTop = Math.max(0, Math.floor((height - elH) / GRID_SIZE) * GRID_SIZE);

      targetEl.style.left = `${Math.max(0, Math.min(snappedLeft, maxLeft))}px`;
      targetEl.style.top = `${Math.max(0, Math.min(snappedTop, maxTop))}px`;

      if (onDragMove) onDragMove();
    }

    function onEnd() {
      if (!isDragging) return;
      isDragging = false;
      targetEl.classList.remove("is-dragging");
      if (onDragEnd) onDragEnd(hasMoved);
    }

    handleEl.addEventListener("mousedown", (e) => {
      if (ignoreSelector && e.target.closest(ignoreSelector) && handleEl !== targetEl) return;
      onStart(e.clientX, e.clientY);
    });

    window.addEventListener("mousemove", (e) => onMove(e.clientX, e.clientY));
    window.addEventListener("mouseup", onEnd);

    handleEl.addEventListener("touchstart", (e) => {
      if (ignoreSelector && e.target.closest(ignoreSelector) && handleEl !== targetEl) return;
      if (e.touches.length > 0) onStart(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });

    window.addEventListener("touchmove", (e) => {
      if (isDragging && e.touches.length > 0) onMove(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });

    window.addEventListener("touchend", onEnd);

    return () => hasMoved;
  }

  function renderPreviewCard(item, idx, noteConfig = {}) {
    const itemId = item.id || `item_${idx}`;

    if (itemId === "ascii_experiment") {
      return "";
    }

    if (itemId === "the_witch") {
      return `
        <aside class="preview-card preview-card--witch" data-preview-id="the_witch" aria-label="${item.title || "THE WITCH"}">
          <canvas class="witch-card-canvas"></canvas>
        </aside>
      `;
    }

    if (itemId === "mong_cheese" || noteConfig.layout === "mong_cheese") {
      const sprites = Array.isArray(noteConfig.sprites) && noteConfig.sprites.length
        ? noteConfig.sprites.slice(0, 4)
        : [
          { label: "01", img: noteConfig.images?.[0] || "" },
          { label: "02", img: noteConfig.images?.[1] || "" },
          { label: "03", img: noteConfig.images?.[2] || "" },
          { label: "04", img: noteConfig.images?.[3] || "" }
        ];

      while (sprites.length < 4) {
        sprites.push({ label: `0${sprites.length + 1}`, img: "" });
      }

      return sprites
        .map((sp, sIdx) => {
          const label = typeof sp === "string" ? sp : (sp.label || `0${sIdx + 1}`);
          const imgSrc = typeof sp === "object" && sp.img ? sp.img : "";
          const visualHtml = imgSrc
            ? `<img class="mong-cheese-img" src="${imgSrc}" alt="${item.title || "MỌNG CHEESE"} ${label}" draggable="false" onerror="this.style.display='none'">`
            : `<span class="mong-cheese-badge">${label}</span>`;

          return `
            <aside class="preview-card preview-card--mong-cheese"
              data-preview-id="mong_cheese"
              data-cheese-index="${sIdx}"
              aria-label="${item.title || "MỌNG CHEESE"} ${label}">
              ${visualHtml}
            </aside>
          `;
        })
        .join("");
    }

    if (itemId === "playgrounds" || noteConfig.layout === "stacked_toys") {
      const toys = Array.isArray(noteConfig.items) ? noteConfig.items : [];

      return toys
        .map((t, tIdx) => {
          const label = t.label || `0${tIdx + 1}`;
          const title = t.title || `TOY ${label}`;
          const imgHtml = t.img
            ? `<img class="stacked-toy-img" src="${t.img}" alt="${title}" draggable="false" onerror="this.style.display='none'">`
            : `<div class="stacked-toy-img" style="width:300px;height:200px;display:flex;align-items:center;justify-content:center;font-weight:bold;">${label}</div>`;

          return `
            <aside class="preview-card preview-card--stacked-toy"
              data-preview-id="playgrounds"
              data-toy-index="${tIdx}"
              aria-label="${title}">
              ${imgHtml}
            </aside>
          `;
        })
        .join("");
    }

    if (noteConfig.layout === "fridge") {
      const h = noteConfig.headline || {};
      const imgs = noteConfig.fridgeImages || {};
      const comps = noteConfig.compartments || [];
      const sec = noteConfig.featuredSection || {};

      const boxesHtml = comps
        .map(
          (name, i) => `
          <div class="fridge-box" data-name="${name}" style="--box-bg: ${noteConfig.boxBg || "#f5f5dc"}"></div>
          ${i < comps.length - 1 ? `<div class="fridge-arrow" style="background-image: url('${noteConfig.arrowIcon || ""}')"></div>` : ""}
        `
        )
        .join("");

      return `
        <aside class="preview-card preview-card--fridge" data-preview-id="${itemId}" aria-label="${item.title || ""}"
          style="--note-bg: ${noteConfig.backgroundImage || "#fef782"};">
          <div class="fridge-match-text">
            ${h.prefix || ""}<span class="fridge-highlight"
              data-default="${h.defaultWord || ""}"
              data-hover="${h.hoverWord || ""}"
              style="--highlight-bg: ${h.highlightBg || "#e7f70e"}"></span>
          </div>

          <div class="fridge-compartments">
            <div class="fridge-visual"
              style="--img-closed: url('${imgs.closed || ""}'); --img-open: url('${imgs.open || ""}')">
            </div>
            <div class="fridge-boxes">${boxesHtml}</div>
          </div>

          <div class="fridge-section">
            <div class="fridge-section-title">${sec.title || ""}</div>
            <div class="fridge-section-desc">
              ${sec.description || ""}<span style="background-color: ${sec.highlightBg || "#e7f70e"}">${sec.highlightText || ""}</span>
            </div>
          </div>
        </aside>
      `;
    }

    if (noteConfig.layout === "embed") {
      const embedSrc = noteConfig.embedSrc || "";
      const embedW = noteConfig.embedWidth || 404;
      const embedH = noteConfig.embedHeight || 316;
      const cardBg = noteConfig.backgroundImage || "#fffbe0";
      const iframeHtml = embedSrc
        ? `
          <div class="preview-embed-box" style="width: ${embedW}px; height: ${embedH}px;">
            <iframe
              src="${embedSrc}"
              allowfullscreen
              loading="lazy"
              frameborder="0"
              allow="clipboard-write"
              referrerpolicy="strict-origin-when-cross-origin">
            </iframe>
          </div>
        `
        : "";

      return `
        <aside class="preview-card preview-card--embed" data-preview-id="${itemId}" aria-label="${item.title || ""}"
          style="background-color: ${cardBg};">
          ${iframeHtml}
        </aside>
      `;
    }

    if (noteConfig.layout === "scroll_gallery") {
      const imgs = Array.isArray(noteConfig.images) ? noteConfig.images : [];
      const scrollMaxH = noteConfig.scrollHeight || 340;
      const cardBg = noteConfig.backgroundImage || "#fffbe0";
      const galleryHtml = imgs
        .map(
          (src, i) =>
            `<img class="preview-scroll-img" src="${src}" alt="${item.title || ""} - ${i + 1}" loading="lazy" draggable="false">`
        )
        .join("");

      return `
        <aside class="preview-card preview-card--scroll" data-preview-id="${itemId}" aria-label="${item.title || ""}"
          style="background-color: ${cardBg};">
          <div class="preview-scroll-body" style="max-height: ${scrollMaxH}px;">
            ${galleryHtml}
          </div>
        </aside>
      `;
    }

    return `
      <aside class="preview-card" data-preview-id="${itemId}" aria-label="${item.title || ""}">
      </aside>
    `;
  }

  function bindScrollGalleryWheelIsolation(containerEl) {
    containerEl.querySelectorAll(".preview-scroll-body").forEach((scrollBox) => {
      scrollBox.addEventListener(
        "wheel",
        (e) => {
          const canScrollDown = scrollBox.scrollTop + scrollBox.clientHeight < scrollBox.scrollHeight - 1;
          const canScrollUp = scrollBox.scrollTop > 0;
          if ((e.deltaY > 0 && canScrollDown) || (e.deltaY < 0 && canScrollUp)) {
            e.stopPropagation();
          }
        },
        { passive: true }
      );
    });
  }

  async function loadArchiveNote() {
    const topBarEl = document.getElementById("noteTopBar");
    const theadRow = document.getElementById("archiveTableHead");
    const tbodyEl = document.getElementById("archiveTableBody");

    if (!theadRow || !tbodyEl) return;

    try {
      const [archiveRes, notesRes] = await Promise.all([
        fetch("./archive.json"),
        fetch("./notes.json").catch(() => null)
      ]);

      if (!archiveRes.ok) return;
      const archive = await archiveRes.json();
      const notesConfig = notesRes && notesRes.ok ? await notesRes.json() : {};

      if (topBarEl && archive.header) topBarEl.textContent = archive.header;

      const columns = (archive.columns || []).filter((col) => col.key !== "link");
      theadRow.innerHTML = columns
        .map((col) => `<th class="col-${col.key}">${col.label}</th>`)
        .join("");

      const items = archive.items || [];
      tbodyEl.innerHTML = items
        .map((item, idx) => {
          const isPosted = Boolean(item.posted);
          const itemId = item.id || `item_${idx}`;
          const titleEl = item.url
            ? `<a href="${item.url}" target="_blank" rel="noopener noreferrer" class="title-trigger" data-preview-id="${itemId}">${item.title || ""}</a>`
            : `<span class="title-trigger" data-preview-id="${itemId}">${item.title || ""}</span>`;

          return `
            <tr data-posted="${isPosted}">
              <td class="col-posted">
                <span class="status-dot" aria-label="${isPosted ? "Posted" : "Not posted"}"></span>
              </td>
              <td class="col-title">
                ${titleEl}
              </td>
              <td class="col-description">${item.description || ""}</td>
              <td class="col-year">${item.year || ""}</td>
            </tr>
          `;
        })
        .join("");

      if (previewStackEl) {
        previewStackEl.innerHTML = items
          .map((item, idx) => renderPreviewCard(item, idx, notesConfig[item.id]))
          .join("");

        previewStackEl.querySelectorAll(".preview-card").forEach((card) => {
          const previewId = card.getAttribute("data-preview-id");

          if (previewId === "the_witch") {
            let witchHoveredRecently = false;
            card.addEventListener("mouseenter", () => {
              if (!witchHoveredRecently) {
                pickRandomWitchCard();
                witchHoveredRecently = true;
                setTimeout(() => {
                  witchHoveredRecently = false;
                }, 150);
              }
            });
          }

          let cardWasDragged = false;
          makeDraggable(card, card, {
            ignoreSelector: "a, button, .preview-scroll-body, .preview-embed-box",
            onDragEnd: (moved) => {
              cardWasDragged = moved;
            }
          });
          card.addEventListener("click", (e) => {
            if (cardWasDragged) {
              e.preventDefault();
              e.stopPropagation();
              cardWasDragged = false;
            }
          }, true);
        });

        bindScrollGalleryWheelIsolation(previewStackEl);
        placeProjectNotesRandomly();

        previewStackEl.querySelectorAll("img").forEach((img) => {
          if (!img.complete) {
            img.addEventListener("load", () => {
              if (!isStackedToysArranged) {
                placeProjectNotesRandomly();
              } else {
                layoutStackedToysAsStack();
              }
            }, { once: true });
          }
        });
      }

      tbodyEl.querySelectorAll(".title-trigger").forEach((trigger) => {
        const id = trigger.getAttribute("data-preview-id");

        trigger.addEventListener("mouseenter", () => {
          setEnlargeProjectNote(id, true);
        });

        trigger.addEventListener("mouseleave", () => {
          enlargeTimer = setTimeout(() => {
            setEnlargeProjectNote(id, false);
          }, 80);
        });
      });
    } catch (err) {
      console.warn("Không thể tải archive.json / notes.json:", err);
    }
  }

  await loadArchiveNote();

  (async function loadWitchAssets() {
    const cardsJson = await fetchFirstAvailableJson([
      "./witch_cards.json",
      "./data/witch_cards.json",
      "./witch/witch_cards.json"
    ]);

    if (cardsJson && Array.isArray(cardsJson.cards) && cardsJson.cards.length > 0) {
      witchCardsPool = cardsJson.cards;
    }

    pickRandomWitchCard();
    if (previewStackEl) {
      placeProjectNotesRandomly();
      window.addEventListener("load", () => {
        placeProjectNotesRandomly();
      }, { once: true });
    }
  })();

  const flowersList = flowerLibrary.flowers || [];
  const paletteList = flowerLibrary.palette || FALLBACK_DATA.palette;

  document.documentElement.style.overscrollBehavior = "none";
  document.body.style.overscrollBehavior = "none";

  function getViewportBounds() {
    const { width, height } = getViewportSize();
    const docWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth, width);
    const docHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, height);
    return { width, height, docWidth, docHeight };
  }

  function getClampedScroll() {
    const { width, height, docWidth, docHeight } = getViewportBounds();

    const maxScrollX = Math.max(0, docWidth - width);
    const maxScrollY = Math.max(0, docHeight - height);

    const rawScrollX = Math.max(0, Math.min(window.scrollX, maxScrollX));
    const rawScrollY = Math.max(0, Math.min(window.scrollY, maxScrollY));

    const scrollX = Math.min(snapToGrid(rawScrollX), maxScrollX);
    const scrollY = Math.min(snapToGrid(rawScrollY), maxScrollY);

    return { scrollX, scrollY };
  }

  let scrollSnapTimer = null;
  let isSnappingScroll = false;

  function snapWindowScrollToGrid() {
    const { width, height, docWidth, docHeight } = getViewportBounds();

    const maxScrollX = Math.max(0, docWidth - width);
    const maxScrollY = Math.max(0, docHeight - height);

    const currentX = window.scrollX;
    const currentY = window.scrollY;

    const snappedX = Math.max(0, Math.min(snapToGrid(currentX), maxScrollX));
    const snappedY = Math.max(0, Math.min(snapToGrid(currentY), maxScrollY));

    if (Math.abs(currentX - snappedX) >= 1 || Math.abs(currentY - snappedY) >= 1) {
      isSnappingScroll = true;
      window.scrollTo({
        left: snappedX,
        top: snappedY,
        behavior: "smooth"
      });
      setTimeout(() => {
        isSnappingScroll = false;
      }, 150);
    }
  }

  window.addEventListener("scroll", () => {
    if (isSnappingScroll) return;
    clearTimeout(scrollSnapTimer);
    scrollSnapTimer = setTimeout(snapWindowScrollToGrid, 90);
  }, { passive: true });

  // --- QUẢN LÝ TỜ NOTE VÀNG (DRAG + GRID SNAP) ---
  let hasUserDraggedNote = false;

  function keepNoteInViewport() {
    if (!noteEl || !hasUserDraggedNote) return;
    const { width, height } = getViewportSize();
    const maxLeft = Math.max(0, Math.floor((width - noteEl.offsetWidth) / GRID_SIZE) * GRID_SIZE);
    const maxTop = Math.max(0, Math.floor((height - noteEl.offsetHeight) / GRID_SIZE) * GRID_SIZE);
    const curLeft = parseInt(noteEl.style.left, 10) || 0;
    const curTop = parseInt(noteEl.style.top, 10) || 0;
    noteEl.style.left = `${Math.max(0, Math.min(snapToGrid(curLeft), maxLeft))}px`;
    noteEl.style.top = `${Math.max(0, Math.min(snapToGrid(curTop), maxTop))}px`;
  }

  if (noteEl) {
    let noteWasDragged = false;

    makeDraggable(noteEl, noteEl, {
      ignoreSelector: "a, button",
      onDragMove: () => {
        hasUserDraggedNote = true;
      },
      onDragEnd: (moved) => {
        noteWasDragged = moved;
        if (moved) {
          hasUserDraggedNote = true;
        }
      }
    });

    noteEl.addEventListener("click", (e) => {
      if (noteWasDragged) {
        e.preventDefault();
        e.stopPropagation();
        noteWasDragged = false;
      }
    }, true);
  }

  // gridsnap console and note managing system
  const guideConsole = document.getElementById("guideConsole");
  const consoleToggleBtn = document.getElementById("consoleToggleBtn");
  const consoleCloseBtn = document.getElementById("consoleCloseBtn");
  const consoleAppBtn = document.getElementById("consoleAppBtn");
  const consoleHeader = guideConsole ? guideConsole.querySelector(".console-header") : null;

  let hasUserDraggedConsole = false;

  function centerConsoleBottom() {
    const { width, height } = getViewportSize();

    if (guideConsole && guideConsole.style.display !== "none" && !hasUserDraggedConsole) {
      guideConsole.style.maxWidth = `${Math.max(240, width - GRID_SIZE * 2)}px`;
      guideConsole.style.position = "fixed";
      guideConsole.style.right = "auto";
      guideConsole.style.bottom = "auto";

      const boxWidth = guideConsole.offsetWidth;
      const boxHeight = guideConsole.offsetHeight;

      const targetLeft = snapToGrid(Math.max(GRID_SIZE, (width - boxWidth) / 2));
      const targetTop = snapToGrid(Math.max(GRID_SIZE, height - boxHeight - GRID_SIZE * 2));

      guideConsole.style.left = `${targetLeft}px`;
      guideConsole.style.top = `${targetTop}px`;
    } else if (guideConsole && guideConsole.style.display !== "none" && hasUserDraggedConsole) {
      const maxLeft = Math.max(0, Math.floor((width - guideConsole.offsetWidth) / GRID_SIZE) * GRID_SIZE);
      const maxTop = Math.max(0, Math.floor((height - guideConsole.offsetHeight) / GRID_SIZE) * GRID_SIZE);
      const curLeft = parseInt(guideConsole.style.left, 10) || 0;
      const curTop = parseInt(guideConsole.style.top, 10) || 0;
      guideConsole.style.left = `${Math.max(0, Math.min(snapToGrid(curLeft), maxLeft))}px`;
      guideConsole.style.top = `${Math.max(0, Math.min(snapToGrid(curTop), maxTop))}px`;
    }

    if (consoleAppBtn && consoleAppBtn.style.display !== "none") {
      consoleAppBtn.style.position = "fixed";
      consoleAppBtn.style.right = "auto";
      consoleAppBtn.style.bottom = "auto";

      const btnWidth = consoleAppBtn.offsetWidth || 40;
      const btnHeight = consoleAppBtn.offsetHeight || 40;
      const targetLeft = snapToGrid(Math.max(GRID_SIZE, (width - btnWidth) / 2));
      const targetTop = snapToGrid(Math.max(GRID_SIZE, height - btnHeight - GRID_SIZE * 2));

      consoleAppBtn.style.left = `${targetLeft}px`;
      consoleAppBtn.style.top = `${targetTop}px`;
    }
  }

  if (guideConsole && consoleToggleBtn && consoleCloseBtn && consoleAppBtn && consoleHeader) {
    let consoleWasDragged = false;
    let appBtnWasDragged = false;

    makeDraggable(guideConsole, consoleHeader, {
      ignoreSelector: "button",
      onDragEnd: (moved) => {
        consoleWasDragged = moved;
        if (moved) hasUserDraggedConsole = true;
      }
    });

    makeDraggable(consoleAppBtn, consoleAppBtn, {
      ignoreSelector: null,
      onDragEnd: (moved) => {
        appBtnWasDragged = moved;
      }
    });

    const toggleMinimize = () => {
      const isMinimized = guideConsole.classList.toggle("minimized");
      consoleToggleBtn.textContent = isMinimized ? "+" : "-";
      consoleToggleBtn.title = isMinimized ? "Mở rộng" : "Thu lại";
      centerConsoleBottom();
    };

    consoleToggleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMinimize();
    });

    consoleHeader.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      if (consoleWasDragged) {
        consoleWasDragged = false;
        return;
      }
      toggleMinimize();
    });

    consoleCloseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      guideConsole.style.display = "none";
      consoleAppBtn.style.display = "flex";
      centerConsoleBottom();
    });

    consoleAppBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (appBtnWasDragged) {
        appBtnWasDragged = false;
        return;
      }
      consoleAppBtn.style.display = "none";
      guideConsole.style.display = "block";
      hasUserDraggedConsole = false;
      centerConsoleBottom();
    });

    centerConsoleBottom();
  }

  // --- CANVAS & LOGIC TRỒNG CÂY ---
  const canvas = document.createElement("canvas");
  canvas.style.position = "fixed";
  canvas.style.top = "0";
  canvas.style.left = "0";
  canvas.style.pointerEvents = "none";
  canvas.style.zIndex = "0";
  document.body.prepend(canvas);

  const ctx = canvas.getContext("2d");

  const hoverCells = new Map();
  const plantedFlowers = [];
  let lastFlowerIndex = -1;
  let paletteIndex = 0;

  function pickNextFlowerIndex() {
    if (!flowersList || flowersList.length === 0) return -1;
    let idx = Math.floor(Math.random() * flowersList.length);
    if (flowersList.length > 1 && idx === lastFlowerIndex) {
      idx = (idx + 1) % flowersList.length;
    }
    lastFlowerIndex = idx;
    return idx;
  }

  let nextFlowerIndex = pickNextFlowerIndex();
  let hoverGridPos = null;
  let isHoveringUI = false;

  let resizeLayoutTimer = null;
  function scheduleRelayoutOnResize() {
    clearTimeout(resizeLayoutTimer);
    resizeLayoutTimer = setTimeout(() => {
      applyObjectScaleToCards();
      if (!isStackedToysArranged && !isMongCheeseArranged) {
        placeProjectNotesRandomly();
      } else {
        if (isStackedToysArranged) layoutStackedToysAsStack();
        if (isMongCheeseArranged) layoutMongCheeseBottomCenter();
        keepProjectNotesInViewport();
      }
    }, 120);
  }

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = getViewportSize();

    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    applyObjectScaleToCards();
    keepNoteInViewport();
    keepProjectNotesInViewport();
    centerConsoleBottom();
    scheduleRelayoutOnResize();
  }

  window.addEventListener("resize", resizeCanvas);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", resizeCanvas);
  }
  resizeCanvas();

  function getGridCoords(clientX, clientY) {
    const { scrollX, scrollY } = getClampedScroll();
    const pageX = clientX + scrollX;
    const pageY = clientY + scrollY;
    return {
      col: Math.floor(pageX / GRID_SIZE),
      row: Math.floor(pageY / GRID_SIZE)
    };
  }

  function getFlowerBounds(baseCol, baseRow, flower) {
    const pattern = flower.pattern || [];
    const totalRows = pattern.length;
    const totalCols = (pattern[0] && pattern[0].length) || 1;
    const anchorCol = flower.anchorCol ?? Math.floor(totalCols / 2);

    let minPatternCol = totalCols;
    let maxPatternCol = -1;
    let minPatternRow = totalRows;
    let maxPatternRow = -1;

    for (let r = 0; r < totalRows; r++) {
      const rowStr = pattern[r] || "";
      for (let c = 0; c < rowStr.length; c++) {
        if (rowStr[c] !== ".") {
          if (c < minPatternCol) minPatternCol = c;
          if (c > maxPatternCol) maxPatternCol = c;
          if (r < minPatternRow) minPatternRow = r;
          if (r > maxPatternRow) maxPatternRow = r;
        }
      }
    }

    if (maxPatternCol < minPatternCol) {
      minPatternCol = 0;
      maxPatternCol = totalCols - 1;
      minPatternRow = 0;
      maxPatternRow = totalRows - 1;
    }

    const minCol = baseCol + (minPatternCol - anchorCol);
    const maxCol = baseCol + (maxPatternCol - anchorCol);
    const minRow = baseRow - (totalRows - 1 - minPatternRow);
    const maxRow = baseRow - (totalRows - 1 - maxPatternRow);

    return {
      minCol,
      maxCol,
      minRow,
      maxRow,
      offsetMinCol: minCol,
      offsetMaxCol: maxCol,
      offsetMinRow: minRow,
      offsetMaxRow: maxRow
    };
  }

  function checkFlowerOverlap(bounds) {
    for (const existing of plantedFlowers) {
      const ex = existing.bounds;
      const isOverlapping =
        bounds.offsetMinCol <= ex.maxCol &&
        bounds.offsetMaxCol >= ex.minCol &&
        bounds.offsetMinRow <= ex.maxRow &&
        bounds.offsetMaxRow >= ex.minRow;

      if (isOverlapping) return true;
    }
    return false;
  }

  function isUIElement(targetEl) {
    return (
      targetEl &&
      (targetEl.closest(".console-box") ||
        targetEl.closest(".console-app-btn") ||
        targetEl.closest(".note") ||
        targetEl.closest(".preview-card"))
    );
  }

  let lastHoverKey = "";
  function handleInteraction(clientX, clientY, targetEl) {
    isHoveringUI = Boolean(isUIElement(targetEl));
    const { col, row } = getGridCoords(clientX, clientY);
    hoverGridPos = { col, row };

    if (isHoveringUI) return;

    const key = `${col},${row}`;
    if (key !== lastHoverKey) {
      lastHoverKey = key;
      const isEven = (col + row) % 2 === 0;
      hoverCells.set(key, {
        col,
        row,
        alpha: 0.5,
        color: isEven ? "#C7DC7C" : "#8B9E44"
      });
    }
  }

  window.addEventListener("mousemove", (e) => {
    handleInteraction(e.clientX, e.clientY, e.target);
  });

  window.addEventListener("mouseleave", () => {
    hoverGridPos = null;
  });

  window.addEventListener("touchmove", (e) => {
    if (e.touches.length > 0) {
      handleInteraction(e.touches[0].clientX, e.touches[0].clientY, e.target);
    }
  }, { passive: true });

  function handlePlantFlower(clientX, clientY, targetEl) {
    if (!flowersList || flowersList.length === 0 || nextFlowerIndex < 0) return;
    if (isUIElement(targetEl)) return;

    const { col, row } = getGridCoords(clientX, clientY);
    const selectedFlower = flowersList[nextFlowerIndex];
    const bounds = getFlowerBounds(col, row, selectedFlower);

    if (checkFlowerOverlap(bounds)) {
      return;
    }

    const selectedPalette = paletteList[paletteIndex % paletteList.length];
    paletteIndex++;

    plantedFlowers.push({
      baseCol: col,
      baseRow: row,
      anchorCol: selectedFlower.anchorCol,
      pattern: selectedFlower.pattern,
      bounds: bounds,
      stemColor: selectedPalette.stem,
      headColor: selectedPalette.head,
      currentRowOffset: 0,
      lastGrowTime: performance.now(),
      growSpeed: 50
    });

    nextFlowerIndex = pickNextFlowerIndex();
  }

  let lastTouchTime = 0;

  window.addEventListener("click", (e) => {
    if (Date.now() - lastTouchTime < 500) return;
    handlePlantFlower(e.clientX, e.clientY, e.target);
  });

  window.addEventListener("touchstart", (e) => {
    lastTouchTime = Date.now();
    if (e.touches.length > 0) {
      handleInteraction(e.touches[0].clientX, e.touches[0].clientY, e.target);
      handlePlantFlower(e.touches[0].clientX, e.touches[0].clientY, e.target);
    }
  }, { passive: true });

  function render(now) {
    const { width: viewWidth, height: viewHeight } = getViewportSize();

    ctx.clearRect(0, 0, viewWidth, viewHeight);

    const { scrollX, scrollY } = getClampedScroll();
    document.body.style.backgroundPosition = `${-scrollX}px ${-scrollY}px`;

    for (const [key, cell] of hoverCells.entries()) {
      const screenX = cell.col * GRID_SIZE - scrollX;
      const screenY = cell.row * GRID_SIZE - scrollY;

      if (
        screenX + GRID_SIZE >= 0 &&
        screenX <= viewWidth &&
        screenY + GRID_SIZE >= 0 &&
        screenY <= viewHeight
      ) {
        ctx.save();
        ctx.globalAlpha = cell.alpha;
        ctx.fillStyle = cell.color;
        ctx.fillRect(screenX + 1, screenY + 1, GRID_SIZE - 1, GRID_SIZE - 1);
        ctx.restore();
      }

      cell.alpha -= 0.02;
      if (cell.alpha <= 0) {
        hoverCells.delete(key);
      }
    }

    for (const flower of plantedFlowers) {
      const pattern = flower.pattern;
      const totalRows = pattern.length;
      const centerOffset = flower.anchorCol;

      if (flower.currentRowOffset < totalRows - 1) {
        if (now - flower.lastGrowTime >= flower.growSpeed) {
          flower.currentRowOffset++;
          flower.lastGrowTime = now;
        }
      }

      for (let step = 0; step <= flower.currentRowOffset; step++) {
        const patternRowIndex = totalRows - 1 - step;
        const rowStr = pattern[patternRowIndex];
        const targetGridRow = flower.baseRow - step;

        for (let c = 0; c < rowStr.length; c++) {
          const pixelType = rowStr[c];
          if (pixelType === ".") continue;

          const targetGridCol = flower.baseCol + (c - centerOffset);
          const screenX = targetGridCol * GRID_SIZE - scrollX;
          const screenY = targetGridRow * GRID_SIZE - scrollY;

          if (
            screenX + GRID_SIZE < 0 ||
            screenX > viewWidth ||
            screenY + GRID_SIZE < 0 ||
            screenY > viewHeight
          ) {
            continue;
          }

          ctx.fillStyle = pixelType === "S" ? flower.stemColor : flower.headColor;
          ctx.fillRect(screenX + 1, screenY + 1, GRID_SIZE - 1, GRID_SIZE - 1);
        }
      }
    }

    if (
      hoverGridPos &&
      !isHoveringUI &&
      flowersList.length > 0 &&
      nextFlowerIndex >= 0
    ) {
      const previewFlower = flowersList[nextFlowerIndex];
      const previewBounds = getFlowerBounds(hoverGridPos.col, hoverGridPos.row, previewFlower);
      const isBlocked = checkFlowerOverlap(previewBounds);

      if (!isBlocked) {
        document.body.style.cursor = "pointer";
        const selectedPalette = paletteList[paletteIndex % paletteList.length];
        const guideColor = selectedPalette.stem || "#556B2F";

        ctx.save();
        ctx.fillStyle = guideColor;

        const minC = previewBounds.offsetMinCol;
        const maxC = previewBounds.offsetMaxCol;
        const minR = previewBounds.offsetMinRow;
        const maxR = previewBounds.offsetMaxRow;

        const cornerCoords = [
          { c: minC, r: minR }, { c: minC + 1, r: minR }, { c: minC, r: minR + 1 },
          { c: maxC, r: minR }, { c: maxC - 1, r: minR }, { c: maxC, r: minR + 1 },
          { c: minC, r: maxR }, { c: minC + 1, r: maxR }, { c: minC, r: maxR - 1 },
          { c: maxC, r: maxR }, { c: maxC - 1, r: maxR }, { c: maxC, r: maxR - 1 }
        ];

        for (const pt of cornerCoords) {
          const screenX = pt.c * GRID_SIZE - scrollX;
          const screenY = pt.r * GRID_SIZE - scrollY;

          if (
            screenX + GRID_SIZE >= 0 &&
            screenX <= viewWidth &&
            screenY + GRID_SIZE >= 0 &&
            screenY <= viewHeight
          ) {
            ctx.fillRect(screenX + 1, screenY + 1, GRID_SIZE - 1, GRID_SIZE - 1);
          }
        }

        const anchorX = hoverGridPos.col * GRID_SIZE - scrollX;
        const anchorY = hoverGridPos.row * GRID_SIZE - scrollY;
        ctx.fillRect(anchorX + 1, anchorY + 1, GRID_SIZE - 1, GRID_SIZE - 1);

        ctx.restore();
      } else {
        document.body.style.cursor = "not-allowed";
      }
    } else {
      document.body.style.cursor = "default";
    }

    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);
})();