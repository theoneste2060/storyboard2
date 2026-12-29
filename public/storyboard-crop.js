function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

/** Keep a crop rectangle inside the image and above a usable minimum size. */
export function constrainCropRect(rect, width, height, minSize = 24) {
    const w = clamp(Math.abs(rect.w || 0), Math.min(minSize, width), width);
    const h = clamp(Math.abs(rect.h || 0), Math.min(minSize, height), height);
    return {
        x: clamp(rect.x || 0, 0, width - w),
        y: clamp(rect.y || 0, 0, height - h),
        w,
        h,
    };
}

/**
 * Canvas cropper used by both new uploads and existing sticky images.
 * The modal owns its DOM; callers only provide the resulting data URL.
 */
export function initializeCropper({ $ }) {
    const overlay = $("cropOverlay");
    if (!overlay) return { openCrop: function () {} };
    const canvas = $("cropCanvas");
    const preview = $("cropPreviewCanvas");
    const status = $("cropStatus");
    const ctx = canvas.getContext("2d");
    const previewCtx = preview.getContext("2d");
    let image = null;
    let sourceScale = 1;
    let cropRect = null;
    let drag = null;
    let applyCallback = null;
    let loadToken = 0;

    function setStatus(message, isError) {
        status.textContent = message || "";
        status.className = isError ? "crop-status error" : "crop-status";
    }

    function defaultRect() {
        const w = canvas.width;
        const h = canvas.height;
        return { x: Math.round(w * 0.08), y: Math.round(h * 0.08), w: Math.round(w * 0.84), h: Math.round(h * 0.84) };
    }

    function drawPreview() {
        if (!image || !cropRect) return;
        const aspect = cropRect.w / Math.max(1, cropRect.h);
        let width = 240;
        let height = Math.round(width / aspect);
        if (height > 180) {
            height = 180;
            width = Math.round(height * aspect);
        }
        preview.width = Math.max(1, width);
        preview.height = Math.max(1, height);
        previewCtx.clearRect(0, 0, preview.width, preview.height);
        previewCtx.drawImage(
            image,
            cropRect.x / sourceScale,
            cropRect.y / sourceScale,
            cropRect.w / sourceScale,
            cropRect.h / sourceScale,
            0,
            0,
            preview.width,
            preview.height,
        );
    }

    function drawHandle(x, y) {
        ctx.beginPath();
        ctx.rect(x - 4, y - 4, 8, 8);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "#1a73e8";
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }

    function draw() {
        if (!image || !cropRect) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        // Dim everything outside the selection without erasing the image.
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, canvas.width, canvas.height);
        ctx.rect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
        ctx.fillStyle = "rgba(15, 23, 42, .58)";
        ctx.fill("evenodd");
        ctx.restore();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.strokeRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
        ctx.strokeStyle = "#1a73e8";
        ctx.lineWidth = 1;
        ctx.strokeRect(cropRect.x + 1, cropRect.y + 1, cropRect.w - 2, cropRect.h - 2);
        const midX = cropRect.x + cropRect.w / 2;
        const midY = cropRect.y + cropRect.h / 2;
        [[cropRect.x, cropRect.y], [midX, cropRect.y], [cropRect.x + cropRect.w, cropRect.y],
            [cropRect.x, midY], [cropRect.x + cropRect.w, midY], [cropRect.x, cropRect.y + cropRect.h],
            [midX, cropRect.y + cropRect.h], [cropRect.x + cropRect.w, cropRect.y + cropRect.h]].forEach(function (point) {
            drawHandle(point[0], point[1]);
        });
        drawPreview();
    }

    function setup(nextImage) {
        image = nextImage;
        const scale = Math.min(1, 900 / image.naturalWidth, 520 / image.naturalHeight);
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        sourceScale = canvas.width / image.naturalWidth;
        cropRect = defaultRect();
        setStatus("Drag the box or its handles. The preview updates as you crop.");
        draw();
    }

    function openCrop(src, onApply) {
        if (!src) return;
        const token = ++loadToken;
        applyCallback = onApply || null;
        image = null;
        cropRect = null;
        drag = null;
        overlay.classList.add("open");
        setStatus("Loading image…");
        const nextImage = new Image();
        // Same-origin media and data URLs work directly; CORS is requested for
        // remote URLs so the canvas can read pixels for cropping.
        if (/^https?:\/\//i.test(src)) nextImage.crossOrigin = "anonymous";
        nextImage.addEventListener("load", function () {
            if (token === loadToken) setup(nextImage);
        });
        nextImage.addEventListener("error", function () {
            if (token !== loadToken) return;
            setStatus("This image could not be cropped. Try uploading it again.", true);
        });
        nextImage.src = src;
    }

    function close() {
        overlay.classList.remove("open");
        drag = null;
    }

    function point(event) {
        const bounds = canvas.getBoundingClientRect();
        return {
            x: (event.clientX - bounds.left) * canvas.width / Math.max(1, bounds.width),
            y: (event.clientY - bounds.top) * canvas.height / Math.max(1, bounds.height),
        };
    }

    function hitTest(p) {
        if (!cropRect) return null;
        const r = cropRect;
        const tolerance = 14;
        const insideBounds = p.x >= r.x - tolerance && p.x <= r.x + r.w + tolerance && p.y >= r.y - tolerance && p.y <= r.y + r.h + tolerance;
        if (!insideBounds) return null;
        const west = Math.abs(p.x - r.x) <= tolerance;
        const east = Math.abs(p.x - (r.x + r.w)) <= tolerance;
        const north = Math.abs(p.y - r.y) <= tolerance;
        const south = Math.abs(p.y - (r.y + r.h)) <= tolerance;
        if (west && north) return "nw";
        if (east && north) return "ne";
        if (west && south) return "sw";
        if (east && south) return "se";
        if (west) return "w";
        if (east) return "e";
        if (north) return "n";
        if (south) return "s";
        return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h ? "move" : null;
    }

    canvas.addEventListener("pointerdown", function (event) {
        if (!cropRect || event.button !== 0) return;
        const mode = hitTest(point(event));
        if (!mode) return;
        event.preventDefault();
        canvas.setPointerCapture(event.pointerId);
        drag = { mode, start: point(event), original: { ...cropRect } };
    });

    canvas.addEventListener("pointermove", function (event) {
        if (!drag || !cropRect) return;
        event.preventDefault();
        const p = point(event);
        const dx = p.x - drag.start.x;
        const dy = p.y - drag.start.y;
        const original = drag.original;
        if (drag.mode === "move") {
            cropRect = constrainCropRect({ ...original, x: original.x + dx, y: original.y + dy }, canvas.width, canvas.height);
        } else {
            let left = original.x;
            let right = original.x + original.w;
            let top = original.y;
            let bottom = original.y + original.h;
            const min = Math.min(24, canvas.width, canvas.height);
            if (drag.mode.includes("w")) left = clamp(original.x + dx, 0, right - min);
            if (drag.mode.includes("e")) right = clamp(original.x + original.w + dx, left + min, canvas.width);
            if (drag.mode.includes("n")) top = clamp(original.y + dy, 0, bottom - min);
            if (drag.mode.includes("s")) bottom = clamp(original.y + original.h + dy, top + min, canvas.height);
            cropRect = constrainCropRect({ x: left, y: top, w: right - left, h: bottom - top }, canvas.width, canvas.height);
        }
        draw();
    });

    ["pointerup", "pointercancel"].forEach(function (type) {
        canvas.addEventListener(type, function () { drag = null; });
    });

    $("cropResetBtn").addEventListener("click", function () {
        if (!image) return;
        cropRect = defaultRect();
        draw();
    });
    $("cropCancelBtn").addEventListener("click", function () { loadToken += 1; applyCallback = null; close(); });
    $("cropCloseBtn").addEventListener("click", function () { loadToken += 1; applyCallback = null; close(); });
    overlay.addEventListener("click", function (event) {
        if (event.target === overlay) { loadToken += 1; applyCallback = null; close(); }
    });
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && overlay.classList.contains("open")) {
            loadToken += 1;
            applyCallback = null;
            close();
        }
    });
    $("cropSaveBtn").addEventListener("click", function () {
        if (!image || !cropRect || !applyCallback) return;
        try {
            const sx = cropRect.x / sourceScale;
            const sy = cropRect.y / sourceScale;
            const sw = cropRect.w / sourceScale;
            const sh = cropRect.h / sourceScale;
            const output = document.createElement("canvas");
            output.width = Math.max(1, Math.round(sw));
            output.height = Math.max(1, Math.round(sh));
            const outputCtx = output.getContext("2d");
            outputCtx.imageSmoothingEnabled = true;
            outputCtx.drawImage(image, sx, sy, sw, sh, 0, 0, output.width, output.height);
            const data = output.toDataURL("image/png");
            const callback = applyCallback;
            applyCallback = null;
            close();
            callback(data);
        } catch (error) {
            setStatus(error instanceof Error ? error.message : "Could not apply this crop. Try another image.", true);
        }
    });

    return { openCrop };
}
