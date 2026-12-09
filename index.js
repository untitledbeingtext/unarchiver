(async function initPixelGarden() {
  const GRID_SIZE = 8;
  const MAX_WITCH_CARDS = 10;

  // Bảng màu tờ navigation theo từng năm (màu đầu tiên áp dụng cho năm gần nhất bên trái)
  const DEFAULT_NAV_THEME = {
    bg: "#e6f2daf8",
    thBg: "#d7e8c2"
  };

  const YEAR_NAV_THEMES = [
    { bg: "#e6f2daf8", thBg: "#d7e8c2" }, // Năm gần nhất (vd: 2026) - giấy xanh nhạt
    { bg: "#f7ebd2f8", thBg: "#eddab4" }, // Năm kế tiếp (vd: 2025) - giấy vàng kem ấm
    { bg: "#dceef2f8", thBg: "#c4e0e6" }, // Năm xa hơn - giấy xanh trời nhạt
    { bg: "#f3e1ecf8", thBg: "#e6cadc" }, // Giấy hồng tím phấn
    { bg: "#ede6f7f8", thBg: "#dcd0ee" }  // Giấy lavender nhạt
  ];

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

  const navPaneEl = document.getElementById("navPane");
  const sectionPaneEl = document.getElementById("sectionPane");
  const previewStackEl = document.getElementById("previewStack");

  function getCardNativeSize(card, fallbackW = 240, fallbackH = 92) {
    return {
      width: Math.max(16, Math.ceil(card.offsetWidth || fallbackW)),
      height: Math.max(16, Math.ceil(card.offsetHeight || fallbackH))
    };
  }

  async function fetchFirstAvailableJson(paths) {
    for (const p of paths) {
      if (!p) continue;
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

  // Tự động tạo class CSS từ id hoặc title của project (vd: "food fair" -> "preview-card--food-fair")
  function getProjectModifierClass(projectMeta) {
    const raw = String(projectMeta?.id || projectMeta?.title || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return raw ? ` preview-card--${raw}` : "";
  }

  // --- PREVIEW THE WITCH (TỐI ĐA 10 CARDS NGẪU NHIÊN KHÔNG TRÙNG LẶP) ---
  let witchCardsPool = [];

  function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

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

  function renderWitchCardData(witchCardEl, cardData) {
    if (!witchCardEl || !cardData) return;
    const styles = getComputedStyle(witchCardEl);
    const neonPrimary = styles.getPropertyValue("--witch-neon").trim() || "#e7f70e";
    const neonAccent = styles.getPropertyValue("--witch-neon-accent").trim() || "#c7dc7c";

    const cardCols =
      Array.isArray(cardData.pattern) && cardData.pattern[0]
        ? cardData.pattern[0].length
        : 30;
    const offsetCols = 2;

    witchCardEl.dataset.witchCardId = cardData.id || cardData.name || "";
    witchCardEl.style.setProperty("--title-cols", String(cardCols));
    witchCardEl.style.setProperty("--offset-cols", String(offsetCols));

    const cardCanvas = witchCardEl.querySelector(".witch-card-canvas");
    if (cardCanvas && Array.isArray(cardData.pattern)) {
      drawPixelPatternToCanvas(
        cardCanvas,
        cardData.pattern,
        GRID_SIZE,
        neonPrimary,
        neonAccent
      );
    }
  }

  function dealUniqueWitchCards() {
    if (!previewStackEl || !witchCardsPool.length) return [];
    const witchCardEls = Array.from(previewStackEl.querySelectorAll(".preview-card--witch"));
    if (!witchCardEls.length) return [];

    const shuffledPool = shuffleArray(witchCardsPool);
    const selectedCards = shuffledPool.slice(0, Math.min(MAX_WITCH_CARDS, witchCardEls.length));

    witchCardEls.forEach((el, idx) => {
      const cardData = selectedCards[idx];
      if (cardData) {
        renderWitchCardData(el, cardData);
      }
    });

    return selectedCards;
  }

  function swapSingleWitchCardWithoutDuplicate(targetCardEl) {
    if (!previewStackEl || !witchCardsPool.length || !targetCardEl) return;
    const allWitchEls = Array.from(previewStackEl.querySelectorAll(".preview-card--witch"));
    const usedIds = new Set(
      allWitchEls
        .filter((el) => el !== targetCardEl)
        .map((el) => el.dataset.witchCardId)
        .filter(Boolean)
    );

    const availableCards = witchCardsPool.filter(
      (c) => !usedIds.has(c.id || c.name || "") && (c.id || c.name || "") !== targetCardEl.dataset.witchCardId
    );

    if (availableCards.length > 0) {
      const nextCard = availableCards[Math.floor(Math.random() * availableCards.length)];
      renderWitchCardData(targetCardEl, nextCard);
    }
  }

  // --- SẮP XẾP DỰ ÁN THEO THỜI GIAN TỪ GẦN VỀ XA ---
  function getProjectTimestamp(project) {
    if (project.date) {
      const rawDate = String(project.date).trim();
      const parts = rawDate.split(/[/-]/);
      if (parts.length === 3) {
        const [d, m, y] = parts.map(Number);
        if (!Number.isNaN(y)) return Date.UTC(y, (m || 1) - 1, d || 1);
      } else if (parts.length === 2) {
        const [m, y] = parts.map(Number);
        if (!Number.isNaN(y)) return Date.UTC(y, (m || 1) - 1, 1);
      }
      const parsed = Date.parse(rawDate);
      if (!Number.isNaN(parsed)) return parsed;
    }
    if (project.year) {
      const yearNum = parseInt(String(project.year).trim(), 10);
      if (!Number.isNaN(yearNum)) {
        return Date.UTC(yearNum, 0, 1);
      }
    }
    return -Infinity;
  }

  function sortProjectsNewestFirst(projectsList) {
    return [...projectsList].sort((a, b) => {
      const timeA = getProjectTimestamp(a);
      const timeB = getProjectTimestamp(b);
      if (timeB !== timeA) return timeB - timeA;
      return 0;
    });
  }

  // --- TÍNH TOÁN PLACE BÊN TRÁI (SAU NAVIGATION) VÀ BÊN PHẢI (NỬA PHẢI CÒN LẠI) ---
  function getOverlapArea(a, b, pad = 12) {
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

  function rectsOverlap(a, b, pad = 12) {
    return !(
      a.left + a.width + pad <= b.left ||
      a.left - pad >= b.left + b.width ||
      a.top + a.height + pad <= b.top ||
      a.top - pad >= b.top + b.height
    );
  }

  function getConsoleBlockedRect() {
    const consoleBox = document.getElementById("guideConsole");
    if (!consoleBox || consoleBox.style.display === "none") return [];
    const cRect = consoleBox.getBoundingClientRect();
    return [
      {
        left: cRect.left,
        top: cRect.top,
        width: cRect.width,
        height: cRect.height
      }
    ];
  }

  // Vùng bên trái phía sau tờ navigation & console: cho phép tràn qua phải thêm 20% chiều ngang bên trái
  function getLeftBehindNavBounds() {
    const { width: viewW, height: viewH } = getViewportSize();
    if (navPaneEl) {
      const r = navPaneEl.getBoundingClientRect();
      const minLeft = Math.max(GRID_SIZE, snapToGrid(r.left - 16));
      const baseMaxRight = snapToGrid(r.right + 16);
      const leftZoneWidth = Math.max(240, baseMaxRight - minLeft);
      const overflowRight20 = snapToGrid(leftZoneWidth * 0.2);

      return {
        minLeft,
        maxRight: Math.min(viewW - GRID_SIZE, baseMaxRight + overflowRight20),
        minTop: Math.max(GRID_SIZE, snapToGrid(r.top - 8)),
        maxBottom: Math.min(viewH - GRID_SIZE, snapToGrid(Math.max(r.bottom + 48, viewH * 0.85)))
      };
    }

    const fallbackBaseRight = Math.max(460, Math.floor(viewW * 0.42));
    const fallbackOverflow20 = snapToGrid((fallbackBaseRight - GRID_SIZE * 2) * 0.2);

    return {
      minLeft: GRID_SIZE * 2,
      maxRight: Math.min(viewW - GRID_SIZE, fallbackBaseRight + fallbackOverflow20),
      minTop: GRID_SIZE * 2,
      maxBottom: Math.max(520, viewH - GRID_SIZE * 8)
    };
  }

  // Vùng nửa bên phải còn lại (luôn nằm hoàn toàn bên phải tờ navigation)
  function getRightSectionBounds() {
    const { width: viewW, height: viewH } = getViewportSize();
    const navRect = navPaneEl ? navPaneEl.getBoundingClientRect() : null;
    const secRect = sectionPaneEl ? sectionPaneEl.getBoundingClientRect() : null;

    if (viewW <= 820 && secRect) {
      return {
        minLeft: Math.max(GRID_SIZE, snapToGrid(secRect.left)),
        maxRight: Math.min(viewW - GRID_SIZE, snapToGrid(secRect.right)),
        minTop: Math.max(GRID_SIZE, snapToGrid(secRect.top)),
        maxBottom: Math.min(viewH - GRID_SIZE, snapToGrid(secRect.bottom))
      };
    }

    const navRightEdge = navRect ? snapToGrid(navRect.right + GRID_SIZE * 3) : Math.floor(viewW * 0.42);
    const secLeftEdge = secRect ? snapToGrid(secRect.left) : navRightEdge;
    const minLeft = Math.max(GRID_SIZE * 2, navRightEdge, secLeftEdge);
    const maxRight = viewW - GRID_SIZE * 3;
    const minTop = GRID_SIZE * 3;
    const maxBottom = viewH - GRID_SIZE * 3;

    return {
      minLeft: Math.min(minLeft, Math.max(GRID_SIZE, maxRight - 240)),
      maxRight: Math.max(minLeft + 240, maxRight),
      minTop,
      maxBottom: Math.max(minTop + 240, maxBottom)
    };
  }

  function findRandomSpotInBounds(cardW, cardH, bounds, blockedRects = [], enforceNoOverlap = true, pad = 16) {
    const { width: viewW, height: viewH } = getViewportSize();

    const effectiveMinX = Math.min(bounds.minLeft, Math.max(0, viewW - cardW));
    const minX = Math.max(effectiveMinX, Math.min(bounds.minLeft, viewW - cardW));
    const maxX = Math.max(minX, Math.min(bounds.maxRight - cardW, viewW - cardW));
    const minY = Math.max(0, Math.min(bounds.minTop, viewH - cardH));
    const maxY = Math.max(minY, Math.min(bounds.maxBottom - cardH, viewH - cardH));

    const snappedMinX = snapToGrid(minX);
    const snappedMaxX = Math.max(snappedMinX, Math.floor(maxX / GRID_SIZE) * GRID_SIZE);
    const snappedMinY = snapToGrid(minY);
    const snappedMaxY = Math.max(snappedMinY, Math.floor(maxY / GRID_SIZE) * GRID_SIZE);

    if (!enforceNoOverlap) {
      return {
        left: snapToGrid(snappedMinX + Math.random() * Math.max(0, snappedMaxX - snappedMinX)),
        top: snapToGrid(snappedMinY + Math.random() * Math.max(0, snappedMaxY - snappedMinY))
      };
    }

    for (let i = 0; i < 800; i++) {
      const candLeft = snapToGrid(snappedMinX + Math.random() * Math.max(0, snappedMaxX - snappedMinX));
      const candTop = snapToGrid(snappedMinY + Math.random() * Math.max(0, snappedMaxY - snappedMinY));
      const candidate = { left: candLeft, top: candTop, width: cardW, height: cardH };

      if (!blockedRects.some((rect) => rectsOverlap(candidate, rect, pad))) {
        return candidate;
      }
    }

    let bestSpot = { left: snappedMinX, top: snappedMinY };
    let minOverlap = Infinity;

    for (let y = snappedMinY; y <= snappedMaxY; y += GRID_SIZE * 2) {
      for (let x = snappedMinX; x <= snappedMaxX; x += GRID_SIZE * 2) {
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

  // Khôi phục đúng kích thước maxWidth/width gốc khai báo trong JSON của từng item
  function restoreCardCustomDimension(card) {
    const customMaxW = card.dataset.customMaxWidth;
    const customW = card.dataset.customWidth;

    card.style.minWidth = "";
    if (customW) {
      card.style.width = `${customW}px`;
      card.style.maxWidth = `${customW}px`;
    } else if (customMaxW) {
      card.style.width = "";
      card.style.maxWidth = `${customMaxW}px`;
    } else {
      card.style.width = "";
      card.style.maxWidth = "";
    }
  }

  // Sắp xếp Masonry tự cân bằng chiều cao cột, tôn trọng maxWidth riêng của từng item và không out of zone
  function placeCardsNeatlyInCenterZone(cards, rightBounds) {
    if (!cards || !cards.length) return;

    const minGap = GRID_SIZE * 2; // 16px khoảng cách chuẩn lưới
    const zoneW = Math.max(200, rightBounds.maxRight - rightBounds.minLeft);
    const zoneH = Math.max(200, rightBounds.maxBottom - rightBounds.minTop);
    const zoneCenterX = rightBounds.minLeft + zoneW / 2;
    const zoneCenterY = rightBounds.minTop + zoneH / 2;

    // Đo kích thước tự nhiên dựa trên maxWidth riêng của từng thẻ
    const baseItems = cards.map((card) => {
      restoreCardCustomDimension(card);
      const { width, height } = getCardNativeSize(card);
      return {
        card,
        baseW: width,
        baseH: height,
        aspect: height / Math.max(1, width)
      };
    });

    // Mô phỏng chia Masonry vào `numCols` cột (luôn đặt item tiếp theo vào cột đang thấp nhất)
    function buildMasonryLayout(numCols, scale = 1) {
      const cols = Array.from({ length: numCols }, () => ({
        items: [],
        width: 0,
        height: 0
      }));

      baseItems.forEach((item) => {
        const w = Math.max(GRID_SIZE * 10, snapToGrid(item.baseW * scale));
        const h = Math.max(GRID_SIZE * 8, snapToGrid(w * item.aspect));

        let shortestIdx = 0;
        for (let i = 1; i < cols.length; i++) {
          if (cols[i].height < cols[shortestIdx].height) {
            shortestIdx = i;
          }
        }

        const targetCol = cols[shortestIdx];
        const nextY = targetCol.items.length === 0 ? 0 : targetCol.height + minGap;

        targetCol.items.push({ card: item.card, w, h, relY: nextY });
        targetCol.width = Math.max(targetCol.width, w);
        targetCol.height = nextY + h;
      });

      const activeCols = cols.filter((c) => c.items.length > 0);
      const totalW =
        activeCols.reduce((sum, c) => sum + c.width, 0) +
        minGap * Math.max(0, activeCols.length - 1);
      const maxH = activeCols.reduce((max, c) => Math.max(max, c.height), 0);

      return { activeCols, totalW, maxH };
    }

    // Tự động chọn số cột (1 -> 4) cho tỷ lệ cân đối và vừa khít zoneW x zoneH nhất
    const maxPossibleCols = Math.min(4, baseItems.length);
    let bestLayout = null;
    let bestScore = -Infinity;

    for (let c = 1; c <= maxPossibleCols; c++) {
      const rawLayout = buildMasonryLayout(c, 1);
      const scaleW = rawLayout.totalW > zoneW ? zoneW / rawLayout.totalW : 1;
      const scaleH = rawLayout.maxH > zoneH ? zoneH / rawLayout.maxH : 1;
      const fitScale = Math.min(1, scaleW, scaleH);

      const finalLayout = fitScale < 1 ? buildMasonryLayout(c, fitScale) : rawLayout;

      const fillRatio = (finalLayout.totalW * finalLayout.maxH) / (zoneW * zoneH);
      const score = fitScale * 10 + fillRatio;

      if (score > bestScore) {
        bestScore = score;
        bestLayout = { ...finalLayout, fitScale };
      }
    }

    if (!bestLayout) return;

    // Căn giữa toàn bộ khối Masonry vào tâm vùng bên phải và kẹp chặt trong rightBounds
    const startLeft = snapToGrid(
      Math.max(
        rightBounds.minLeft,
        Math.min(zoneCenterX - bestLayout.totalW / 2, rightBounds.maxRight - bestLayout.totalW)
      )
    );
    const startTop = snapToGrid(
      Math.max(
        rightBounds.minTop,
        Math.min(zoneCenterY - bestLayout.maxH / 2, rightBounds.maxBottom - bestLayout.maxH)
      )
    );

    let currentLeft = startLeft;
    bestLayout.activeCols.forEach((col) => {
      col.items.forEach(({ card, w, h, relY }) => {
        card.dataset.userDragged = "false";
        card.classList.add("is-on-right");

        if (bestLayout.fitScale < 0.99) {
          card.style.maxWidth = `${w}px`;
          if (card.dataset.customWidth) {
            card.style.width = `${w}px`;
          }
        }

        // Căn giữa item trong cột nếu cột có nhiều item với maxWidth khác nhau
        const colOffsetX = snapToGrid((col.width - w) / 2);

        const finalLeft = Math.max(
          rightBounds.minLeft,
          Math.min(snapToGrid(currentLeft + colOffsetX), rightBounds.maxRight - w)
        );
        const finalTop = Math.max(
          rightBounds.minTop,
          Math.min(snapToGrid(startTop + relY), rightBounds.maxBottom - h)
        );

        card.style.left = `${finalLeft}px`;
        card.style.top = `${finalTop}px`;
      });

      currentLeft += snapToGrid(col.width + minGap);
    });
  }

  function placeCardsBehindLeftNav(cards, forceResetDragged = false) {
    if (!cards || !cards.length) return;
    const leftBounds = getLeftBehindNavBounds();

    cards.forEach((card) => {
      if (!card) return;
      if (!forceResetDragged && card.dataset.userDragged === "true") return;
      card.dataset.userDragged = "false";
      card.classList.remove("is-on-right");
      restoreCardCustomDimension(card);

      const { width: cardW, height: cardH } = getCardNativeSize(card);
      const spot = findRandomSpotInBounds(cardW, cardH, leftBounds, [], false);
      card.style.left = `${spot.left}px`;
      card.style.top = `${spot.top}px`;
    });
  }

  function placeProjectCardsToRightPane(projectId) {
    if (!previewStackEl) return;
    const allCards = Array.from(previewStackEl.querySelectorAll(".preview-card"));
    const targetCards = allCards.filter((c) => c.getAttribute("data-preview-id") === projectId);
    const otherCards = allCards.filter((c) => c.getAttribute("data-preview-id") !== projectId);

    placeCardsBehindLeftNav(otherCards, false);

    if (!targetCards.length) return;

    if (projectId === "the_witch") {
      dealUniqueWitchCards();
    }

    const rightBounds = getRightSectionBounds();

    // Nếu project có số lượng hình < 10 -> xếp ngay ngắn, không đè lên nhau, tập trung ở center zone bên phải
    if (targetCards.length < 10) {
      placeCardsNeatlyInCenterZone(targetCards, rightBounds);
      return;
    }

    // Nếu project có >= 10 hình -> rải ngẫu nhiên không chồng lấn trong nửa bên phải
    const blockedRects = [...getConsoleBlockedRect()];

    const sortedTargets = [...targetCards].sort((a, b) => {
      restoreCardCustomDimension(a);
      restoreCardCustomDimension(b);
      const sa = getCardNativeSize(a);
      const sb = getCardNativeSize(b);
      return sb.width * sb.height - sa.width * sa.height;
    });

    sortedTargets.forEach((card) => {
      card.dataset.userDragged = "false";
      card.classList.add("is-on-right");

      const { width: cardW, height: cardH } = getCardNativeSize(card);
      const spot = findRandomSpotInBounds(cardW, cardH, rightBounds, blockedRects, true, 16);

      card.style.left = `${spot.left}px`;
      card.style.top = `${spot.top}px`;

      blockedRects.push({
        left: spot.left,
        top: spot.top,
        width: cardW,
        height: cardH
      });
    });
  }

  function keepAllElementsInViewport() {
    const { width: viewW, height: viewH } = getViewportSize();

    if (navPaneEl && navPaneEl.style.position === "fixed") {
      const maxLeft = Math.max(0, Math.floor((viewW - navPaneEl.offsetWidth) / GRID_SIZE) * GRID_SIZE);
      const maxTop = Math.max(0, Math.floor((viewH - navPaneEl.offsetHeight) / GRID_SIZE) * GRID_SIZE);
      const curLeft = parseInt(navPaneEl.style.left, 10) || 0;
      const curTop = parseInt(navPaneEl.style.top, 10) || 0;
      navPaneEl.style.left = `${Math.max(0, Math.min(snapToGrid(curLeft), maxLeft))}px`;
      navPaneEl.style.top = `${Math.max(0, Math.min(snapToGrid(curTop), maxTop))}px`;
    }

    if (previewStackEl) {
      previewStackEl.querySelectorAll(".preview-card").forEach((card) => {
        const { width: cardW, height: cardH } = getCardNativeSize(card);
        const maxLeft = Math.max(0, Math.floor((viewW - cardW) / GRID_SIZE) * GRID_SIZE);
        const maxTop = Math.max(0, Math.floor((viewH - cardH) / GRID_SIZE) * GRID_SIZE);
        const curLeft = parseInt(card.style.left, 10) || 0;
        const curTop = parseInt(card.style.top, 10) || 0;

        card.style.left = `${Math.max(0, Math.min(snapToGrid(curLeft), maxLeft))}px`;
        card.style.top = `${Math.max(0, Math.min(snapToGrid(curTop), maxTop))}px`;
      });
    }
  }

  // --- DRAGGABLE SNAP GRID ---
  function makeDraggable(targetEl, handleEl, options = {}) {
    const {
      ignoreSelector = "button, a",
      onDragStart = null,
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

      targetEl.style.position = "fixed";
      targetEl.style.margin = "0";
      targetEl.style.left = `${initialLeft}px`;
      targetEl.style.top = `${initialTop}px`;
      targetEl.style.right = "auto";
      targetEl.style.bottom = "auto";

      startX = clientX;
      startY = clientY;

      if (onDragStart) onDragStart();
    }

    function onMove(clientX, clientY) {
      if (!isDragging) return;
      const dx = clientX - startX;
      const dy = clientY - startY;

      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        hasMoved = true;
      }

      const { width: viewW, height: viewH } = getViewportSize();
      const elW = targetEl.offsetWidth || 100;
      const elH = targetEl.offsetHeight || 100;

      const maxLeft = Math.max(0, Math.floor((viewW - elW) / GRID_SIZE) * GRID_SIZE);
      const maxTop = Math.max(0, Math.floor((viewH - elH) / GRID_SIZE) * GRID_SIZE);

      const snappedLeft = snapToGrid(initialLeft + dx);
      const snappedTop = snapToGrid(initialTop + dy);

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
      if (ignoreSelector && e.target.closest(ignoreSelector)) return;
      onStart(e.clientX, e.clientY);
    });

    window.addEventListener("mousemove", (e) => onMove(e.clientX, e.clientY));
    window.addEventListener("mouseup", onEnd);

    handleEl.addEventListener(
      "touchstart",
      (e) => {
        if (ignoreSelector && e.target.closest(ignoreSelector)) return;
        if (e.touches.length > 0) onStart(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true }
    );

    window.addEventListener(
      "touchmove",
      (e) => {
        if (isDragging && e.touches.length > 0) onMove(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true }
    );

    window.addEventListener("touchend", onEnd);

    return () => hasMoved;
  }

  // --- CHUẨN HÓA DỮ LIỆU PROJECT THÀNH MẢNG ITEMS THỐNG NHẤT ---
  function normalizeProjectItems(projectMeta, rawDetail, fallbackLegacyNote, fridgeFallback) {
    const projectId = projectMeta.id;
    const legacy = { ...(fallbackLegacyNote || {}), ...(rawDetail || {}) };

    // THE WITCH: pull tối đa 10 cards (hoặc toàn bộ nếu < 10)
    if (projectId === "the_witch" || legacy.layout === "witch") {
      const count = witchCardsPool.length > 0
        ? Math.min(MAX_WITCH_CARDS, witchCardsPool.length)
        : 1;
      return Array.from({ length: count }, (_, idx) => ({
        type: "witch_card",
        _index: idx
      }));
    }

    // 1. Nếu file JSON chi tiết đã theo chuẩn mới có mảng `items`
    if (rawDetail && Array.isArray(rawDetail.items) && rawDetail.items.length > 0) {
      return rawDetail.items.map((entry, idx) => ({
        ...entry,
        type: entry.type || (entry.img ? "image" : "note"),
        _index: idx
      }));
    }

    // 2. Chuyển đổi dữ liệu cũ (notes.json / fridge_note.json) sang chuẩn `items[]`
    if (legacy.layout === "mong_cheese" || Array.isArray(legacy.sprites)) {
      return (legacy.sprites || []).map((sp) => ({
        type: "sprite",
        label: sp.label || "",
        img: sp.img || "",
        width: sp.width,
        maxWidth: sp.maxWidth
      }));
    }

    if (legacy.layout === "stacked_toys" || Array.isArray(legacy.items)) {
      return (legacy.items || []).map((it) => ({
        type: "image",
        label: it.label || "",
        title: it.title || "",
        img: it.img || "",
        width: it.width,
        maxWidth: it.maxWidth
      }));
    }

    if (legacy.layout === "fridge" || projectId === "untitled_being_2026") {
      const mergedFridge = { ...(fridgeFallback || {}), ...legacy };
      return [
        {
          type: "fridge",
          backgroundColor: mergedFridge.backgroundImage || mergedFridge.backgroundColor || "#fef782",
          boxBg: mergedFridge.boxBg || "#f5f5dc",
          arrowIcon: mergedFridge.arrowIcon || "",
          headline: mergedFridge.headline || {},
          fridgeImages: mergedFridge.fridgeImages || {},
          compartments: mergedFridge.compartments || [],
          section: mergedFridge.section || mergedFridge.featuredSection || {},
          width: mergedFridge.width,
          maxWidth: mergedFridge.maxWidth
        }
      ];
    }

    if (legacy.layout === "embed") {
      return [
        {
          type: "embed",
          backgroundColor: legacy.backgroundImage || legacy.backgroundColor || "#fffbe0",
          embedSrc: legacy.embedSrc || "",
          embedWidth: legacy.embedWidth || 404,
          embedHeight: legacy.embedHeight || 316,
          width: legacy.width,
          maxWidth: legacy.maxWidth
        }
      ];
    }

    return [
      {
        type: "note",
        title: projectMeta.title || "",
        date: projectMeta.date || projectMeta.year || "",
        description: projectMeta.description || "",
        width: projectMeta.width,
        maxWidth: projectMeta.maxWidth
      }
    ];
  }

  // Tạo chuỗi thuộc tính data-* và inline style cho width / maxWidth từng item
  function buildItemDimensionAttrs(itemObj, extraInlineCss = "") {
    const customMaxW = itemObj.maxWidth ? Number(itemObj.maxWidth) : null;
    const customW = itemObj.width ? Number(itemObj.width) : null;

    const dataAttrs = [
      customMaxW ? `data-custom-max-width="${customMaxW}"` : "",
      customW ? `data-custom-width="${customW}"` : ""
    ]
      .filter(Boolean)
      .join(" ");

    const styleParts = [];
    if (extraInlineCss) styleParts.push(extraInlineCss);
    if (customW) {
      styleParts.push(`width: ${customW}px; max-width: ${customW}px;`);
    } else if (customMaxW) {
      styleParts.push(`max-width: ${customMaxW}px;`);
    }

    const styleAttr = styleParts.length > 0 ? ` style="${styleParts.join(" ")}"` : "";
    return `${dataAttrs ? ` ${dataAttrs}` : ""}${styleAttr}`;
  }

  // --- RENDER TỪNG ITEM DỰA TRÊN `item.type` ---
  function renderSingleItemHtml(projectMeta, itemObj, itemIdx) {
    const projectId = projectMeta.id;
    const type = itemObj.type || "note";
    const modClass = getProjectModifierClass(projectMeta);

    if (type === "witch_card") {
      const dimAttrs = buildItemDimensionAttrs(itemObj);
      return `
        <aside class="preview-card preview-card--witch${modClass}"${dimAttrs}
          data-preview-id="${projectId}"
          data-item-index="${itemIdx}"
          aria-label="${projectMeta.title || "THE WITCH"} ${itemIdx + 1}">
          <canvas class="witch-card-canvas"></canvas>
        </aside>
      `;
    }

    if (type === "sprite") {
      const label = itemObj.label || `0${itemIdx + 1}`;
      const imgSrc = itemObj.img || "";
      const dimAttrs = buildItemDimensionAttrs(itemObj);
      const visualHtml = imgSrc
        ? `<img class="mong-cheese-img" src="${imgSrc}" alt="${projectMeta.title || ""} ${label}" draggable="false" onerror="this.style.display='none'">`
        : `<span class="mong-cheese-badge">${label}</span>`;

      return `
        <aside class="preview-card preview-card--mong-cheese${modClass}"${dimAttrs}
          data-preview-id="${projectId}"
          data-item-index="${itemIdx}"
          aria-label="${projectMeta.title || ""} ${label}">
          ${visualHtml}
        </aside>
      `;
    }

    if (type === "image") {
      const label = itemObj.label || `0${itemIdx + 1}`;
      const title = itemObj.title || `${projectMeta.title || "ITEM"} ${label}`;
      const dimAttrs = buildItemDimensionAttrs(itemObj);
      const fallbackBoxW = itemObj.maxWidth || itemObj.width || 240;
      const imgHtml = itemObj.img
        ? `<img class="stacked-toy-img" src="${itemObj.img}" alt="${title}" draggable="false" onerror="this.style.display='none'">`
        : `<div class="stacked-toy-img" style="width:${fallbackBoxW}px;height:200px;display:flex;align-items:center;justify-content:center;font-weight:bold;background:#fffbe0;border:0.75px solid #4e4035;">${title}</div>`;

      return `
        <aside class="preview-card preview-card--stacked-toy${modClass}"${dimAttrs}
          data-preview-id="${projectId}"
          data-item-index="${itemIdx}"
          aria-label="${title}">
          ${imgHtml}
        </aside>
      `;
    }

    if (type === "fridge") {
      const h = itemObj.headline || {};
      const imgs = itemObj.fridgeImages || {};
      const comps = itemObj.compartments || [];
      const sec = itemObj.section || {};
      const dimAttrs = buildItemDimensionAttrs(
        itemObj,
        `--note-bg: ${itemObj.backgroundColor || "#fef782"};`
      );
      const prefixHtml =
        h.prefix || (Array.isArray(h.lines) ? `${h.lines.join("<br>")}<br>` : "");

      const boxesHtml = comps
        .map(
          (name, i) => `
          <div class="fridge-box" data-name="${name}" style="--box-bg: ${itemObj.boxBg || "#f5f5dc"}"></div>
          ${i < comps.length - 1 ? `<div class="fridge-arrow" style="background-image: url('${itemObj.arrowIcon || ""}')"></div>` : ""}
        `
        )
        .join("");

      return `
        <aside class="preview-card preview-card--fridge${modClass}"${dimAttrs}
          data-preview-id="${projectId}"
          data-item-index="${itemIdx}"
          aria-label="${projectMeta.title || ""}">
          <div class="fridge-match-text">
            ${prefixHtml}<span class="fridge-highlight"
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
              ${sec.descriptionBefore || sec.description || ""}<span style="background-color: #e7f70e">${sec.descriptionHighlight || sec.highlightText || ""}</span>
            </div>
          </div>
        </aside>
      `;
    }

    if (type === "embed") {
      const embedSrc = itemObj.embedSrc || "";
      const embedW = itemObj.embedWidth || 404;
      const embedH = itemObj.embedHeight || 316;
      const cardBg = itemObj.backgroundColor || "#fffbe0";
      const dimAttrs = buildItemDimensionAttrs(itemObj, `background-color: ${cardBg};`);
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
        <aside class="preview-card preview-card--embed${modClass}"${dimAttrs}
          data-preview-id="${projectId}"
          data-item-index="${itemIdx}"
          aria-label="${projectMeta.title || ""}">
          ${iframeHtml}
        </aside>
      `;
    }

    const dimAttrs = buildItemDimensionAttrs(itemObj);
    return `
      <aside class="preview-card${modClass}"${dimAttrs}
        data-preview-id="${projectId}"
        data-item-index="${itemIdx}"
        aria-label="${itemObj.title || projectMeta.title || ""}">
        <div class="preview-card-header">
          <span>${itemObj.title || projectMeta.title || ""}</span>
          <span>${itemObj.date || projectMeta.date || itemObj.year || projectMeta.year || ""}</span>
        </div>
        <div class="preview-subtitle">${itemObj.description || projectMeta.description || ""}</div>
      </aside>
    `;
  }

  // --- QUẢN LÝ CONSOLE (TÁCH RỜI HOÀN TOÀN VỚI NAVIGATION KHI DRAG) ---
  const guideConsole = document.getElementById("guideConsole");
  const consoleToggleBtn = document.getElementById("consoleToggleBtn");
  const consoleCloseBtn = document.getElementById("consoleCloseBtn");
  const consoleAppBtn = document.getElementById("consoleAppBtn");
  const consoleHeader = guideConsole ? guideConsole.querySelector(".console-header") : null;

  let hasUserDraggedConsole = false;
  let hasUserDraggedAppBtn = false;
  let initialConsoleAnchor = null;

  function computeInitialConsoleAnchor() {
    if (initialConsoleAnchor) return initialConsoleAnchor;
    const { width: viewW, height: viewH } = getViewportSize();
    const navRect = navPaneEl
      ? navPaneEl.getBoundingClientRect()
      : { left: 24, width: 440, bottom: 320 };
    initialConsoleAnchor = {
      centerX: navRect.left + navRect.width / 2,
      maxWidth: Math.max(240, Math.min(navRect.width, viewW - GRID_SIZE * 2)),
      defaultBottom: viewH - GRID_SIZE * 2
    };
    return initialConsoleAnchor;
  }

  function positionConsoleElements() {
    const { width: viewW, height: viewH } = getViewportSize();
    const anchor = computeInitialConsoleAnchor();

    if (guideConsole && guideConsole.style.display !== "none") {
      if (!hasUserDraggedConsole) {
        guideConsole.style.maxWidth = `${anchor.maxWidth}px`;
        guideConsole.style.position = "fixed";
        guideConsole.style.right = "auto";
        guideConsole.style.bottom = "auto";

        const boxWidth = guideConsole.offsetWidth;
        const boxHeight = guideConsole.offsetHeight;

        const targetLeft = snapToGrid(
          Math.max(GRID_SIZE, Math.min(anchor.centerX - boxWidth / 2, viewW - boxWidth - GRID_SIZE))
        );
        const targetTop = snapToGrid(Math.max(GRID_SIZE, viewH - boxHeight - GRID_SIZE * 2));

        guideConsole.style.left = `${targetLeft}px`;
        guideConsole.style.top = `${targetTop}px`;
      } else {
        const maxLeft = Math.max(0, Math.floor((viewW - guideConsole.offsetWidth) / GRID_SIZE) * GRID_SIZE);
        const maxTop = Math.max(0, Math.floor((viewH - guideConsole.offsetHeight) / GRID_SIZE) * GRID_SIZE);
        const curLeft = parseInt(guideConsole.style.left, 10) || 0;
        const curTop = parseInt(guideConsole.style.top, 10) || 0;
        guideConsole.style.left = `${Math.max(0, Math.min(snapToGrid(curLeft), maxLeft))}px`;
        guideConsole.style.top = `${Math.max(0, Math.min(snapToGrid(curTop), maxTop))}px`;
      }
    }

    if (consoleAppBtn && consoleAppBtn.style.display !== "none") {
      if (!hasUserDraggedAppBtn) {
        consoleAppBtn.style.position = "fixed";
        consoleAppBtn.style.right = "auto";
        consoleAppBtn.style.bottom = "auto";

        const btnWidth = consoleAppBtn.offsetWidth || 35;
        const btnHeight = consoleAppBtn.offsetHeight || 35;

        const targetLeft = snapToGrid(
          Math.max(GRID_SIZE, Math.min(anchor.centerX - btnWidth / 2, viewW - btnWidth - GRID_SIZE))
        );
        const targetTop = snapToGrid(Math.max(GRID_SIZE, viewH - btnHeight - GRID_SIZE * 2));

        consoleAppBtn.style.left = `${targetLeft}px`;
        consoleAppBtn.style.top = `${targetTop}px`;
      } else {
        const maxLeft = Math.max(0, Math.floor((viewW - (consoleAppBtn.offsetWidth || 35)) / GRID_SIZE) * GRID_SIZE);
        const maxTop = Math.max(0, Math.floor((viewH - (consoleAppBtn.offsetHeight || 35)) / GRID_SIZE) * GRID_SIZE);
        const curLeft = parseInt(consoleAppBtn.style.left, 10) || 0;
        const curTop = parseInt(consoleAppBtn.style.top, 10) || 0;
        consoleAppBtn.style.left = `${Math.max(0, Math.min(snapToGrid(curLeft), maxLeft))}px`;
        consoleAppBtn.style.top = `${Math.max(0, Math.min(snapToGrid(curTop), maxTop))}px`;
      }
    }
  }

  // --- QUẢN LÝ NAVIGATION BAR & HOVER PLACE QUA PHẢI ---
  let currentHoveredProjectId = null;

  function updateActiveNavHighlight(projectId) {
    const tbodyEl = document.getElementById("archiveTableBody");
    if (!tbodyEl) return;

    tbodyEl.querySelectorAll("tr").forEach((row) => {
      const rowId = row.getAttribute("data-project-id");
      const isSelected = Boolean(projectId && rowId === projectId);
      row.classList.toggle("is-active", isSelected);
      const trigger = row.querySelector(".title-trigger");
      if (trigger) {
        trigger.classList.toggle("is-active", isSelected);
      }
    });
  }

  function setupNavPaneDraggable() {
    if (!navPaneEl) return;
    let navWasDragged = false;

    makeDraggable(navPaneEl, navPaneEl, {
      ignoreSelector: "a, button, .note-top-bar, .year-cell",
      onDragEnd: (moved) => {
        navWasDragged = moved;
      }
    });

    navPaneEl.addEventListener(
      "click",
      (e) => {
        if (navWasDragged) {
          e.preventDefault();
          e.stopPropagation();
          navWasDragged = false;
        }
      },
      true
    );
  }

  function bindAllCardsDraggable() {
    if (!previewStackEl) return;

    previewStackEl.querySelectorAll(".preview-card").forEach((card) => {
      const previewId = card.getAttribute("data-preview-id");

      if (previewId === "the_witch") {
        let witchHoveredRecently = false;
        card.addEventListener("mouseenter", () => {
          if (!witchHoveredRecently) {
            swapSingleWitchCardWithoutDuplicate(card);
            witchHoveredRecently = true;
            setTimeout(() => {
              witchHoveredRecently = false;
            }, 150);
          }
        });
      }

      let cardWasDragged = false;
      makeDraggable(card, card, {
        ignoreSelector: "a, button, .preview-embed-box",
        onDragStart: () => {
          card.dataset.userDragged = "true";
          card.classList.add("is-on-right");
        },
        onDragEnd: (moved) => {
          cardWasDragged = moved;
          if (moved) {
            card.dataset.userDragged = "true";
          }
        }
      });

      card.addEventListener(
        "click",
        (e) => {
          if (cardWasDragged) {
            e.preventDefault();
            e.stopPropagation();
            cardWasDragged = false;
          }
        },
        true
      );
    });
  }

  async function initArchiveAndNotes() {
    const topBarEl = document.getElementById("noteTopBar");
    const yearsBarEl = document.getElementById("noteYearsBar");
    const theadRow = document.getElementById("archiveTableHead");
    const tbodyEl = document.getElementById("archiveTableBody");

    if (!theadRow || !tbodyEl || !previewStackEl) return;

    try {
      const manifest = await fetchFirstAvailableJson([
        "./data/projects.json",
        "./archive.json"
      ]);

      if (!manifest) return;

      const [legacyNotesRes, legacyFridgeRes, cardsJson, sharedIllustrationsBundle] = await Promise.all([
        fetch("./notes.json").catch(() => null),
        fetch("./fridge_note.json").catch(() => null),
        fetchFirstAvailableJson([
          "./witch_cards.json",
          "./data/witch_cards.json",
          "./witch/witch_cards.json"
        ]),
        fetchFirstAvailableJson([
          "./data/projects/illustrations.json",
          "./data/illustrations.json"
        ])
      ]);

      const legacyNotes = legacyNotesRes && legacyNotesRes.ok ? await legacyNotesRes.json() : {};
      const legacyFridge = legacyFridgeRes && legacyFridgeRes.ok ? await legacyFridgeRes.json() : null;
      const illustrationsBundle = sharedIllustrationsBundle || {};

      if (cardsJson && Array.isArray(cardsJson.cards) && cardsJson.cards.length > 0) {
        witchCardsPool = cardsJson.cards;
      }

      const rawProjects = manifest.projects || manifest.items || [];
      const sortedProjects = sortProjectsNewestFirst(rawProjects);

      // Sắp xếp năm: gần nhất bên trái (vd: 2026), xa nhất bên phải (vd: 2025)
      const uniqueYears = Array.from(
        new Set(
          sortedProjects
            .map((p) => {
              if (p.year) return String(p.year).trim();
              if (p.date) {
                const match = String(p.date).match(/\b(20\d{2})\b/);
                return match ? match[1] : "";
              }
              return "";
            })
            .filter(Boolean)
        )
      ).sort((a, b) => Number(b) - Number(a));

      const defaultYear = uniqueYears.includes("2026")
        ? "2026"
        : (uniqueYears[0] || null);

      let activeYearFilter = defaultYear;
      const yearThemeMap = new Map();

      uniqueYears.forEach((yr, idx) => {
        yearThemeMap.set(yr, YEAR_NAV_THEMES[idx % YEAR_NAV_THEMES.length]);
      });

      function applyNavThemeForYear(yearStr) {
        if (!navPaneEl) return;
        const theme = yearStr && yearThemeMap.has(yearStr)
          ? yearThemeMap.get(yearStr)
          : DEFAULT_NAV_THEME;
        navPaneEl.style.setProperty("--nav-bg", theme.bg);
        navPaneEl.style.setProperty("--nav-th-bg", theme.thBg);
      }

      // Luôn lọc theo 1 năm cụ thể, không bao giờ gộp chung các năm
      function selectYear(yearStr) {
        if (!yearStr) return;
        activeYearFilter = yearStr;
        applyNavThemeForYear(yearStr);

        if (yearsBarEl) {
          yearsBarEl.querySelectorAll(".year-cell").forEach((cell) => {
            cell.classList.toggle("is-active", cell.dataset.year === yearStr);
          });
        }
        tbodyEl.querySelectorAll("tr[data-project-id]").forEach((row) => {
          const rowYear = row.getAttribute("data-year") || "";
          row.style.display = rowYear === yearStr ? "" : "none";
        });
      }

      if (yearsBarEl) {
        yearsBarEl.innerHTML = uniqueYears
          .map((yr) => `<div class="year-cell" data-year="${yr}" title="Year ${yr}">${yr}</div>`)
          .join("");

        yearsBarEl.querySelectorAll(".year-cell").forEach((cell) => {
          cell.addEventListener("click", (e) => {
            e.stopPropagation();
            const clickedYear = cell.dataset.year;
            if (clickedYear && clickedYear !== activeYearFilter) {
              selectYear(clickedYear);
            }
          });
        });
      }

      if (topBarEl && manifest.header) {
        topBarEl.textContent = manifest.header;
        topBarEl.addEventListener("click", () => {
          currentHoveredProjectId = null;
          updateActiveNavHighlight(null);
          if (defaultYear) {
            selectYear(defaultYear);
          }
          const allCards = Array.from(previewStackEl.querySelectorAll(".preview-card"));
          placeCardsBehindLeftNav(allCards, true);
        });
      }

      const columns = (manifest.columns || []).filter((col) => col.key !== "link");
      theadRow.innerHTML = columns
        .map((col) => `<th class="col-${col.key}">${col.label}</th>`)
        .join("");

      tbodyEl.innerHTML = sortedProjects
        .map((item, idx) => {
          const isPosted = Boolean(item.posted);
          const itemId = item.id || `item_${idx}`;
          const itemYear = item.year
            ? String(item.year).trim()
            : (String(item.date || "").match(/\b(20\d{2})\b/)?.[1] || "");
          const dateDisplay = item.date || item.year || "";
          const titleHtml = item.url
            ? `<a href="${item.url}" target="_blank" rel="noopener noreferrer" class="title-trigger" data-project-id="${itemId}">${item.title || ""}</a>`
            : `<span class="title-trigger" data-project-id="${itemId}">${item.title || ""}</span>`;

          return `
            <tr data-posted="${isPosted}" data-project-id="${itemId}" data-year="${itemYear}">
              <td class="col-posted">
                <span class="status-dot" aria-label="${isPosted ? "Posted" : "Not posted"}"></span>
              </td>
              <td class="col-title">
                ${titleHtml}
              </td>
              <td class="col-description">${item.description || ""}</td>
              <td class="col-date">${dateDisplay}</td>
            </tr>
          `;
        })
        .join("");

      // Mặc định vào trang chọn ngay năm 2026 (không combine các năm)
      if (defaultYear) {
        selectYear(defaultYear);
      }

      const allCardsHtml = await Promise.all(
        sortedProjects.map(async (projectMeta) => {
          let detailJson = null;

          // 1. Ưu tiên nếu project khai báo sẵn items trực tiếp trong projects.json
          if (Array.isArray(projectMeta.items) && projectMeta.items.length > 0) {
            detailJson = {
              items: projectMeta.items,
              width: projectMeta.width,
              maxWidth: projectMeta.maxWidth
            };
          } else {
            const fetched = await fetchFirstAvailableJson([
              projectMeta.dataFile,
              `./data/projects/${projectMeta.id}.json`,
              `./${projectMeta.id}.json`
            ]);

            if (fetched) {
              // 2. Nếu file JSON trỏ tới là file bundle nhiều project (key theo id)
              if (!Array.isArray(fetched.items) && fetched[projectMeta.id]) {
                detailJson = fetched[projectMeta.id];
              } else {
                detailJson = fetched;
              }
            } else if (illustrationsBundle[projectMeta.id]) {
              // 3. Tự tìm theo id trong file illustrations.json chung nếu không ghi dataFile
              detailJson = illustrationsBundle[projectMeta.id];
            }
          }

          // Kế thừa maxWidth / width cấp project cho các item chưa khai báo riêng
          const projectDefaultWidth = detailJson?.width ?? projectMeta.width ?? null;
          const projectDefaultMaxWidth = detailJson?.maxWidth ?? projectMeta.maxWidth ?? null;

          const normalizedItems = normalizeProjectItems(
            projectMeta,
            detailJson,
            legacyNotes[projectMeta.id],
            legacyFridge
          ).map((it) => ({
            ...it,
            width: it.width ?? projectDefaultWidth,
            maxWidth: it.maxWidth ?? projectDefaultMaxWidth
          }));

          return normalizedItems
            .map((itemObj, itemIdx) => renderSingleItemHtml(projectMeta, itemObj, itemIdx))
            .join("");
        })
      );

      previewStackEl.innerHTML = allCardsHtml.join("");
      dealUniqueWitchCards();
      bindAllCardsDraggable();
      setupNavPaneDraggable();
      positionConsoleElements();

      const allCards = Array.from(previewStackEl.querySelectorAll(".preview-card"));
      placeCardsBehindLeftNav(allCards, true);

      previewStackEl.querySelectorAll("img").forEach((img) => {
        if (!img.complete) {
          img.addEventListener(
            "load",
            () => {
              const card = img.closest(".preview-card");
              const cardProjId = card?.getAttribute("data-preview-id");
              if (currentHoveredProjectId && cardProjId === currentHoveredProjectId) {
                placeProjectCardsToRightPane(currentHoveredProjectId);
              } else if (!currentHoveredProjectId) {
                placeCardsBehindLeftNav([card], false);
              }
            },
            { once: true }
          );
        }
      });

      tbodyEl.querySelectorAll("tr[data-project-id]").forEach((row) => {
        const id = row.getAttribute("data-project-id");

        row.addEventListener("mouseenter", () => {
          if (currentHoveredProjectId === id) return;
          currentHoveredProjectId = id;
          updateActiveNavHighlight(id);
          placeProjectCardsToRightPane(id);
        });
      });

      window.addEventListener(
        "load",
        () => {
          positionConsoleElements();
          if (currentHoveredProjectId) {
            placeProjectCardsToRightPane(currentHoveredProjectId);
          } else {
            placeCardsBehindLeftNav(
              Array.from(previewStackEl.querySelectorAll(".preview-card")),
              false
            );
          }
        },
        { once: true }
      );
    } catch (err) {
      console.warn("Không thể tải dữ liệu dự án:", err);
    }
  }

  await initArchiveAndNotes();

  // --- SỰ KIỆN CONSOLE HƯỚNG DẪN (DRAG ĐỘC LẬP) ---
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
        if (moved) hasUserDraggedAppBtn = true;
      }
    });

    const toggleMinimize = () => {
      const isMinimized = guideConsole.classList.toggle("minimized");
      consoleToggleBtn.textContent = isMinimized ? "+" : "-";
      consoleToggleBtn.title = isMinimized ? "Mở rộng" : "Thu lại";
      positionConsoleElements();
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
      const consoleRect = guideConsole.getBoundingClientRect();
      guideConsole.style.display = "none";
      consoleAppBtn.style.display = "flex";
      consoleAppBtn.style.position = "fixed";
      consoleAppBtn.style.left = `${snapToGrid(consoleRect.left)}px`;
      consoleAppBtn.style.top = `${snapToGrid(consoleRect.top)}px`;
      hasUserDraggedAppBtn = true;
    });

    consoleAppBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (appBtnWasDragged) {
        appBtnWasDragged = false;
        return;
      }
      const btnRect = consoleAppBtn.getBoundingClientRect();
      consoleAppBtn.style.display = "none";
      guideConsole.style.display = "block";
      guideConsole.style.position = "fixed";
      guideConsole.style.left = `${snapToGrid(btnRect.left)}px`;
      guideConsole.style.top = `${snapToGrid(btnRect.top)}px`;
      hasUserDraggedConsole = true;
      positionConsoleElements();
    });

    positionConsoleElements();
  }

  // --- CANVAS & LOGIC TRỒNG CÂY ---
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

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = getViewportSize();

    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    positionConsoleElements();
    if (currentHoveredProjectId) {
      placeProjectCardsToRightPane(currentHoveredProjectId);
    } else {
      keepAllElementsInViewport();
    }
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

  window.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches.length > 0) {
        handleInteraction(e.touches[0].clientX, e.touches[0].clientY, e.target);
      }
    },
    { passive: true }
  );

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

  window.addEventListener(
    "touchstart",
    (e) => {
      lastTouchTime = Date.now();
      if (e.touches.length > 0) {
        handleInteraction(e.touches[0].clientX, e.touches[0].clientY, e.target);
        handlePlantFlower(e.touches[0].clientX, e.touches[0].clientY, e.target);
      }
    },
    { passive: true }
  );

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