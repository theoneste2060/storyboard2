import { buildCalendarGrid, buildDayAgenda, buildWeekGrid, buildYearGrid, shiftDate, shiftMonth, shiftYear } from './storyboard-text-tools.js';

/* Calendar alt-view: year / month / week / day scales over the board's dated stickies. */
export function createCalendarView(deps) {
    const { altView, noteTitle, jumpToFreeform, todayLocal, addDatedNote } = deps;
    let calAnchor = null;
    let calView = "month";
    function calChip(n) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "cal-note";
        chip.style.background = n.color || "#fff3a6";
        chip.textContent = noteTitle(n);
        chip.addEventListener("click", function () { jumpToFreeform(n); });
        return chip;
    }
    function renderCalendar(list) {
        if (!calAnchor) {
            const dates = list.map(function (n) { return n.date; }).filter(Boolean).toSorted();
            calAnchor = dates.length ? dates[dates.length - 1] : todayLocal();
        }
        if (!["year", "month", "week", "day"].includes(calView))
            calView = "month";
        const step = calView === "year" ? function (dir) { return shiftYear(calAnchor, dir); } : calView === "month" ? function (dir) { return shiftMonth(calAnchor, dir); } : calView === "week" ? function (dir) { return shiftDate(calAnchor, dir * 7); } : function (dir) { return shiftDate(calAnchor, dir); };
        const bar = document.createElement("div");
        bar.className = "cal-bar";
        const seg = document.createElement("div");
        seg.className = "cal-seg";
        seg.setAttribute("role", "group");
        seg.setAttribute("aria-label", "Calendar scale");
        ["year", "month", "week", "day"].forEach(function (scale) {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "cal-seg-btn" + (calView === scale ? " on" : "");
            b.textContent = scale.charAt(0).toUpperCase() + scale.slice(1);
            b.addEventListener("click", function () { calView = scale; deps.renderAltView(); });
            seg.appendChild(b);
        });
        const prev = document.createElement("button");
        prev.type = "button";
        prev.textContent = "\u2039";
        prev.title = "Previous " + calView;
        prev.setAttribute("aria-label", "Previous " + calView);
        prev.addEventListener("click", function () { calAnchor = step(-1); deps.renderAltView(); });
        const label = document.createElement("strong");
        const next = document.createElement("button");
        next.type = "button";
        next.textContent = "\u203a";
        next.title = "Next " + calView;
        next.setAttribute("aria-label", "Next " + calView);
        next.addEventListener("click", function () { calAnchor = step(1); deps.renderAltView(); });
        const todayBtn = document.createElement("button");
        todayBtn.type = "button";
        todayBtn.textContent = "Today";
        todayBtn.title = "Jump to today";
        todayBtn.addEventListener("click", function () { calAnchor = todayLocal(); deps.renderAltView(); });
        const addBtn = document.createElement("button");
        addBtn.type = "button";
        addBtn.className = "cal-add";
        addBtn.textContent = "+ Add new";
        addBtn.title = "New activity on " + calAnchor;
        addBtn.setAttribute("aria-label", "Add new activity on " + calAnchor);
        addBtn.addEventListener("click", function () { if (addDatedNote) addDatedNote(calAnchor); });
        bar.append(seg, prev, label, next, todayBtn, addBtn);
        altView.appendChild(bar);
        if (calView === "year")
            renderCalendarYear(list, label);
        else if (calView === "week")
            renderCalendarWeek(list, label);
        else if (calView === "day")
            renderCalendarDay(list, label);
        else
            renderCalendarMonth(list, label);
    }
    function renderCalendarMonth(list, label) {
        const grid = buildCalendarGrid(list, calAnchor);
        label.textContent = grid.label;
        const cal = document.createElement("div");
        cal.className = "cal-grid";
        ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach(function (d) {
            const head = document.createElement("div");
            head.className = "cal-head";
            head.textContent = d;
            cal.appendChild(head);
        });
        grid.weeks.flat().forEach(function (cell) {
            const box = document.createElement("div");
            box.className = "cal-cell" + (cell.inMonth ? "" : " out");
            const day = document.createElement("div");
            day.className = "cal-day";
            day.textContent = String(Number(cell.date.slice(8, 10)));
            box.appendChild(day);
            cell.notes.slice(0, 3).forEach(function (n) { box.appendChild(calChip(n)); });
            cal.appendChild(box);
        });
        altView.appendChild(cal);
    }
    function renderCalendarYear(list, label) {
        const yearGrid = buildYearGrid(list, calAnchor);
        label.textContent = yearGrid.label;
        const wrap = document.createElement("div");
        wrap.className = "cal-year";
        yearGrid.months.forEach(function (m) {
            const card = document.createElement("div");
            card.className = "cal-mcard";
            const title = document.createElement("button");
            title.type = "button";
            title.className = "cal-mtitle";
            title.textContent = m.label;
            title.title = "Open " + m.label + " " + m.monthKey.slice(0, 4);
            title.addEventListener("click", function () { calAnchor = m.monthKey + "-01"; calView = "month"; deps.renderAltView(); });
            const count = document.createElement("span");
            count.className = "cal-mcount";
            count.textContent = m.count ? m.count + (m.count === 1 ? " note" : " notes") : "";
            const mg = document.createElement("div");
            mg.className = "cal-mgrid";
            ["S", "M", "T", "W", "T", "F", "S"].forEach(function (l) {
                const dow = document.createElement("div");
                dow.className = "cal-mdow";
                dow.textContent = l;
                mg.appendChild(dow);
            });
            m.weeks.flat().forEach(function (cell) {
                const el = document.createElement(cell.notes.length ? "button" : "div");
                el.className = "cal-mday" + (cell.notes.length ? " has" : "") + (cell.inMonth ? "" : " dim");
                el.textContent = String(Number(cell.date.slice(8, 10)));
                if (cell.notes.length) {
                    el.type = "button";
                    el.title = cell.notes.map(noteTitle).join(" \u00b7 ");
                    el.addEventListener("click", function () { calAnchor = cell.date; calView = "month"; deps.renderAltView(); });
                }
                mg.appendChild(el);
            });
            card.append(title, count, mg);
            wrap.appendChild(card);
        });
        altView.appendChild(wrap);
    }
    function renderCalendarWeek(list, label) {
        const week = buildWeekGrid(list, calAnchor);
        label.textContent = week.label;
        const today = todayLocal();
        const wrap = document.createElement("div");
        wrap.className = "cal-week";
        week.days.forEach(function (day) {
            const col = document.createElement("div");
            col.className = "cal-wcol" + (day.date === today ? " today" : "");
            const head = document.createElement("button");
            head.type = "button";
            head.className = "cal-whead";
            head.textContent = day.weekday + " " + Number(day.date.slice(8, 10));
            head.title = "Open " + day.date;
            head.addEventListener("click", function () { calAnchor = day.date; calView = "day"; deps.renderAltView(); });
            col.appendChild(head);
            if (!day.notes.length) {
                const empty = document.createElement("div");
                empty.className = "cal-wempty";
                empty.textContent = "\u2014";
                col.appendChild(empty);
            }
            day.notes.forEach(function (n) { col.appendChild(calChip(n)); });
            wrap.appendChild(col);
        });
        altView.appendChild(wrap);
    }
    function renderCalendarDay(list, label) {
        const agenda = buildDayAgenda(list, calAnchor);
        label.textContent = agenda.label;
        const h = document.createElement("div");
        h.className = "cal-dayhead";
        h.textContent = agenda.notes.length + (agenda.notes.length === 1 ? " activity" : " activities");
        altView.appendChild(h);
        if (!agenda.notes.length) {
            const p = document.createElement("p");
            p.className = "alt-empty";
            p.textContent = "No activities on this day.";
            altView.appendChild(p);
            return;
        }
        const rows = document.createElement("div");
        rows.className = "alt-list";
        agenda.notes.forEach(function (n) {
            const row = document.createElement("button");
            row.type = "button";
            row.className = "alt-row";
            row.style.background = n.color || "#fff3a6";
            const main = document.createElement("span");
            main.className = "alt-row-main";
            const title = document.createElement("strong");
            title.textContent = noteTitle(n);
            const snippet = document.createElement("span");
            snippet.textContent = (n.text || "").split("\n").slice(1).join(" ").trim() || "\u2014";
            main.append(title, snippet);
            row.appendChild(main);
            row.addEventListener("click", function () { jumpToFreeform(n); });
            rows.appendChild(row);
        });
        altView.appendChild(rows);
    }

    return {
        render: renderCalendar,
        getView: function () { return calView; },
        setView: function (v) { calView = v; },
        getAnchor: function () { return calAnchor; },
        setAnchor: function (a) { calAnchor = a; },
        reset: function () { calAnchor = null; calView = "month"; },
    };
}
