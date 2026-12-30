import { initializeCropper } from "./storyboard-crop.js";
import { icon } from "./storyboard-note-ui.js";
import { transcribeAudio } from "./storyboard-whisper.js";
import { withMediaText } from "./storyboard-text-tools.js";

function readFileAsData(f, cb) { const r = new FileReader(); r.addEventListener("load", function () { cb(r.result); }); r.readAsDataURL(f); }
function voiceTip(btn, label) {
    btn.dataset.tip = label;
    btn.setAttribute("aria-label", label);
    btn.title = label;
}
export function initializeMedia({ $, board, setStatus, addNote, render, scheduleSync, boardScale, getNote }) {
const PEN_COLORS = ["#202124", "#1a73e8", "#d93025", "#137333", "#e8710a", "#9334e6"];
const cropper = initializeCropper({ $ });
function currentNote(target) {
    if (!target || target === "__new__") return target;
    return getNote ? getNote(target.client_key) : target;
}
/* ---------- images ---------- */
let pendingImageNote = null;
function stageImage(data, target, extra) {
    cropper.openCrop(data, function (cropped) {
        if (target === "__new__") {
            addNote(Object.assign({}, extra || {}, { image_data: cropped }));
        }
        else {
            const note = currentNote(target);
            if (note && !note.locked) {
                note.image_data = cropped;
                note.image_media_id = null;
                note.image_url = null;
                render();
                scheduleSync();
                setStatus("● Image cropped and saved on this sticky");
            }
        }
    });
}
function pickImageFor(n) { if (n.locked) {
    setStatus("🔒 Sticky is locked — unlock it to edit", true);
    return;
} pendingImageNote = n; $("fileInput").click(); }
$("addImgBtn").addEventListener("click", function () { pendingImageNote = "__new__"; $("fileInput").click(); });
$("fileInput").addEventListener("change", function () {
    const f = this.files && this.files[0];
    const target = pendingImageNote;
    this.value = "";
    pendingImageNote = null;
    if (!f || !target)
        return;
    readFileAsData(f, function (data) { stageImage(data, target); });
});
$("boardInner").addEventListener("dragover", function (e) { e.preventDefault(); });
$("boardInner").addEventListener("drop", function (e) {
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f)
        return;
    const r = board.getBoundingClientRect();
    const x = Math.round((e.clientX - r.left) / boardScale()), y = Math.round((e.clientY - r.top) / boardScale());
    readFileAsData(f, function (data) { stageImage(data, "__new__", { x: x, y: y }); });
});
document.addEventListener("paste", function (e) {
    const items = (e.clipboardData || {}).items || [];
    for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf("image") === 0) {
            (function (it) { if (it.getAsFile())
                readFileAsData(it.getAsFile(), function (d) { stageImage(d, "__new__"); }); })(items[i]);
            break;
        }
    }
});
function cropImageFor(n, kind) {
    const field = kind === "drawing" ? "drawing" : "image";
    if (n.locked) {
        setStatus("🔒 Sticky is locked — unlock it to edit", true);
        return;
    }
    const src = field === "drawing" ? (n.drawing_data || n.drawing_url) : (n.image_data || n.image_url);
    if (!src)
        return;
    cropper.openCrop(src, function (cropped) {
        const note = currentNote(n);
        if (!note || note.locked) return;
        note[field + "_data"] = cropped;
        note[field + "_media_id"] = null;
        note[field + "_url"] = null;
        render();
        scheduleSync();
        setStatus("● Image cropped and saved on this sticky");
    });
}
function openLightbox(src) { $("lightboxImg").src = src; $("lightbox").classList.add("open"); }
function closeLightbox() { $("lightbox").classList.remove("open"); }
$("lightbox").addEventListener("click", function (event) {
    if (event.target === this || event.target.id === "lightboxCloseBtn") closeLightbox();
});
$("lightboxCloseBtn").addEventListener("click", closeLightbox);
document.addEventListener("keydown", function (event) { if (event.key === "Escape") closeLightbox(); });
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
function transcribeRecorded(note, blob) {
    setStatus("🎙️ Transcribing voice note on-device…");
    transcribeAudio(blob, function (msg) { setStatus("🎙️ " + msg); }).then(function (text) {
        if (!text) { setStatus("No speech heard in that recording."); return; }
        if (note.locked) return;
        note.text = withMediaText(note.text || "", "transcript", text);
        render();
        scheduleSync();
        setStatus("● Voice transcribed ✓ — search can find it");
    }).catch(function () {
        setStatus("Voice transcription unavailable here — add a transcript from the reading view.", true);
    });
}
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
        btn.innerHTML = icon("stop");
        voiceTip(btn, "Stop voice recording");
        btn.classList.add("rec");
        recTimer = setInterval(function () {
            const s = Math.floor((Date.now() - t0) / 1000);
            voiceTip(btn, "Stop voice · " + Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2));
        }, 250);
        recorder.ondataavailable = function (e) { if (e.data && e.data.size)
            recChunks.push(e.data); };
        recorder.onstop = function () {
            clearInterval(recTimer);
            stream.getTracks().forEach(function (t) { t.stop(); });
            const blob = new Blob(recChunks, { type: recorder.mimeType || "audio/webm" });
            const r = new FileReader();
            r.addEventListener("load", function () { n.audio_data = r.result; n.audio_mime = blob.type; n.audio_media_id = null; n.audio_url = null; render(); scheduleSync(); transcribeRecorded(n, blob); });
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

return { pickImageFor, cropImageFor, openLightbox, openDrawing, toggleVoice };
}
