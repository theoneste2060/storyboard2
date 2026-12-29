function readFileAsData(f, cb) { const r = new FileReader(); r.addEventListener("load", function () { cb(r.result); }); r.readAsDataURL(f); }
export function initializeMedia({ $, board, setStatus, addNote, render, scheduleSync, boardScale }) {
const PEN_COLORS = ["#22303f", "#337ab7", "#c0392b", "#1e7d46", "#e67e22", "#7d3c98"];
/* ---------- images ---------- */
let pendingImageNote = null;
function pickImageFor(n) { if (n.locked) {
    setStatus("🔒 Sticky is locked — unlock it to edit", true);
    return;
} pendingImageNote = n; $("fileInput").click(); }
$("addImgBtn").addEventListener("click", function () { pendingImageNote = "__new__"; $("fileInput").click(); });
$("fileInput").addEventListener("change", function () {
    const f = this.files && this.files[0];
    this.value = "";
    if (!f)
        return;
    readFileAsData(f, function (data) {
        if (pendingImageNote === "__new__") {
            addNote({ image_data: data });
        }
        else if (pendingImageNote) {
            pendingImageNote.image_data = data;
            pendingImageNote.image_media_id = null;
            pendingImageNote.image_url = null;
            render();
            scheduleSync();
        }
        pendingImageNote = null;
    });
});
$("boardInner").addEventListener("dragover", function (e) { e.preventDefault(); });
$("boardInner").addEventListener("drop", function (e) {
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f)
        return;
    const r = board.getBoundingClientRect();
    const x = Math.round((e.clientX - r.left) / boardScale()), y = Math.round((e.clientY - r.top) / boardScale());
    readFileAsData(f, function (data) { addNote({ image_data: data, x: x, y: y }); });
});
document.addEventListener("paste", function (e) {
    const items = (e.clipboardData || {}).items || [];
    for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf("image") === 0) {
            (function (it) { if (it.getAsFile())
                readFileAsData(it.getAsFile(), function (d) { addNote({ image_data: d }); }); })(items[i]);
            break;
        }
    }
});
function openLightbox(src) { $("lightboxImg").src = src; $("lightbox").classList.add("open"); }
$("lightbox").addEventListener("click", function () { $("lightbox").classList.remove("open"); });
/* ---------- drawing ---------- */
let drawNote = null, penColor = PEN_COLORS[0], erasing = false, drawing = false, lastPt = null;
const dctx = $("drawCanvas").getContext("2d");
function buildPalette() {
    const pal = $("palette");
    pal.innerHTML = "";
    PEN_COLORS.forEach(function (c) {
        const b = document.createElement("button");
        b.className = "swatch" + (c === penColor ? " on" : "");
        b.style.background = c;
        b.addEventListener("click", function () { penColor = c; erasing = false; $("eraserBtn").textContent = "🧽 Eraser"; buildPalette(); });
        pal.appendChild(b);
    });
}
buildPalette();
$("eraserBtn").addEventListener("click", function () { erasing = !erasing; this.textContent = erasing ? "🖊️ Pen" : "🧽 Eraser"; });
$("clearDrawBtn").addEventListener("click", function () { dctx.clearRect(0, 0, 760, 440); });
function openDrawing(n) {
    if (n.locked) {
        setStatus("🔒 Sticky is locked — unlock it to edit", true);
        return;
    }
    drawNote = n;
    erasing = false;
    dctx.clearRect(0, 0, 760, 440);
    dctx.lineCap = "round";
    dctx.lineJoin = "round";
    const existing = n.drawing_data || n.drawing_url;
    $("drawOverlay").classList.add("open");
    if (existing) {
        const im = new Image();
        im.addEventListener("load", function () { dctx.drawImage(im, 0, 0, 760, 440); });
        im.src = existing;
    }
}
$("cancelDrawBtn").addEventListener("click", function () { $("drawOverlay").classList.remove("open"); });
$("saveDrawBtn").addEventListener("click", function () {
    if (drawNote) {
        drawNote.drawing_data = $("drawCanvas").toDataURL("image/png");
        drawNote.drawing_media_id = null;
        drawNote.drawing_url = null;
        render();
        scheduleSync();
    }
    $("drawOverlay").classList.remove("open");
});
(function () {
    const cv = $("drawCanvas");
    function pos(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * 760 / r.width, y: (e.clientY - r.top) * 440 / r.height }; }
    cv.addEventListener("pointerdown", function (e) { drawing = true; lastPt = pos(e); cv.setPointerCapture(e.pointerId); });
    cv.addEventListener("pointermove", function (e) {
        if (!drawing)
            return;
        const p = pos(e);
        dctx.globalCompositeOperation = erasing ? "destination-out" : "source-over";
        dctx.strokeStyle = penColor;
        dctx.lineWidth = erasing ? 26 : parseInt($("brushSize").value, 10);
        dctx.beginPath();
        dctx.moveTo(lastPt.x, lastPt.y);
        dctx.lineTo(p.x, p.y);
        dctx.stroke();
        lastPt = p;
    });
    ["pointerup", "pointercancel"].forEach(function (t) { cv.addEventListener(t, function () { drawing = false; }); });
})();
/* ---------- voice notes ---------- */
let recorder = null, recChunks = [], voiceNote = null, recTimer = null;
function toggleVoice(n, btn) {
    if (n.locked) {
        setStatus("🔒 Sticky is locked — unlock it to edit", true);
        return;
    }
    if (recorder && voiceNote === n) {
        stopVoice();
        return;
    }
    if (recorder)
        stopVoice();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
        alert("Voice recording needs microphone permission in a secure (https or localhost) browser context.");
        return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        recorder = new MediaRecorder(stream);
        recChunks = [];
        voiceNote = n;
        const t0 = Date.now();
        btn.textContent = "⏹ Stop (0:00)";
        btn.classList.add("rec");
        recTimer = setInterval(function () { const s = Math.floor((Date.now() - t0) / 1000); btn.textContent = "⏹ Stop (" + Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2) + ")"; }, 250);
        recorder.ondataavailable = function (e) { if (e.data && e.data.size)
            recChunks.push(e.data); };
        recorder.onstop = function () {
            clearInterval(recTimer);
            stream.getTracks().forEach(function (t) { t.stop(); });
            const blob = new Blob(recChunks, { type: recorder.mimeType || "audio/webm" });
            const r = new FileReader();
            r.addEventListener("load", function () { n.audio_data = r.result; n.audio_mime = blob.type; n.audio_media_id = null; n.audio_url = null; render(); scheduleSync(); });
            r.readAsDataURL(blob);
            recorder = null;
            voiceNote = null;
        };
        recorder.start();
        return null;
    }).catch(function () { alert("Microphone permission denied — allow mic access for this app to record voice notes."); });
}
function stopVoice() { if (recorder && recorder.state !== "inactive")
    recorder.stop(); }

return { pickImageFor, openLightbox, openDrawing, toggleVoice };
}
