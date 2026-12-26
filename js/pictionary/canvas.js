/* Drawing board built on the Canvas API.
   - Strokes are stored as data (normalised to the canvas width), so undo/redo/resize just redraw.
   - Pointer Events handle mouse, touch and pen with one code path; points are clamped to the board.
   - Rendered at devicePixelRatio for sharp lines on high-DPI screens. */
(function (global) {
  'use strict';

  var BG = '#ffffff';
  var SHAPES = { line: 1, rect: 1, ellipse: 1, triangle: 1 };

  function create(canvas, opts) {
    opts = opts || {};
    var ctx = canvas.getContext('2d');
    var st = {
      tool: 'pen', color: '#111111', size: 6,
      strokes: [], redoStack: [], cur: null, pointerId: null,
      enabled: true, singleStroke: false, colorLocked: false,
      w: 1, h: 1
    };
    var ro = null;

    function notify() { if (opts.onChange) opts.onChange(api); }

    /* ---------- sizing ---------- */
    function resize() {
      var r = canvas.getBoundingClientRect();
      var dpr = Math.min(global.devicePixelRatio || 1, 3);
      st.w = Math.max(1, Math.round(r.width));
      st.h = Math.max(1, Math.round(r.height));
      canvas.width = Math.round(st.w * dpr);
      canvas.height = Math.round(st.h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      redraw();
    }

    /* ---------- rendering ---------- */
    function style(s) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = s.tool === 'eraser' ? s.size * 2.2 : s.size;
      ctx.strokeStyle = ctx.fillStyle = s.tool === 'eraser' ? BG : s.color;
    }

    /** Outline shapes are defined by two corner points (a, b) of their bounding box. */
    function drawShape(s) {
      var w = st.w, x1 = s.a.x * w, y1 = s.a.y * w, x2 = s.b.x * w, y2 = s.b.y * w;
      var l = Math.min(x1, x2), r = Math.max(x1, x2), t = Math.min(y1, y2), b = Math.max(y1, y2);
      style(s);
      ctx.beginPath();
      if (s.shape === 'line') { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }
      else if (s.shape === 'rect') { ctx.rect(l, t, r - l, b - t); }
      else if (s.shape === 'ellipse') { ctx.ellipse((l + r) / 2, (t + b) / 2, Math.max(0.5, (r - l) / 2), Math.max(0.5, (b - t) / 2), 0, 0, Math.PI * 2); }
      else { ctx.moveTo((l + r) / 2, t); ctx.lineTo(r, b); ctx.lineTo(l, b); ctx.closePath(); }
      ctx.stroke();
    }

    function drawStroke(s) {
      if (s.shape) { drawShape(s); return; }
      var p = s.pts, w = st.w, n = p.length;
      style(s);
      if (n === 1) {
        ctx.beginPath();
        ctx.arc(p[0].x * w, p[0].y * w, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(p[0].x * w, p[0].y * w);
      for (var i = 1; i < n - 1; i++) {
        ctx.quadraticCurveTo(p[i].x * w, p[i].y * w, (p[i].x + p[i + 1].x) / 2 * w, (p[i].y + p[i + 1].y) / 2 * w);
      }
      ctx.lineTo(p[n - 1].x * w, p[n - 1].y * w);
      ctx.stroke();
    }

    function redraw() {
      ctx.save();
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, st.w, st.h);
      ctx.restore();
      for (var i = 0; i < st.strokes.length; i++) drawStroke(st.strokes[i]);
      if (st.cur) drawStroke(st.cur);
    }

    /** Draws only the newest part of the stroke in progress (cheap, smooth). */
    function drawLive() {
      var s = st.cur, p = s.pts, n = p.length, w = st.w;
      if (n < 2) return;
      style(s);
      ctx.beginPath();
      if (n === 2) {
        ctx.moveTo(p[0].x * w, p[0].y * w);
        ctx.lineTo((p[0].x + p[1].x) / 2 * w, (p[0].y + p[1].y) / 2 * w);
      } else {
        var a = p[n - 3], b = p[n - 2], c = p[n - 1];
        ctx.moveTo((a.x + b.x) / 2 * w, (a.y + b.y) / 2 * w);
        ctx.quadraticCurveTo(b.x * w, b.y * w, (b.x + c.x) / 2 * w, (b.y + c.y) / 2 * w);
      }
      ctx.stroke();
    }

    /* ---------- input ---------- */
    function toPoint(e) {
      var r = canvas.getBoundingClientRect();
      var x = U.clamp(e.clientX - r.left, 0, r.width);
      var y = U.clamp(e.clientY - r.top, 0, r.height);
      return { x: x / st.w, y: y / st.w };
    }

    function blocked() { return st.singleStroke && st.strokes.length > 0; }

    function onDown(e) {
      if (!st.enabled || st.pointerId !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      if (blocked()) { if (opts.onBlocked) opts.onBlocked(); return; }
      st.pointerId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not critical */ }
      var pt = toPoint(e);
      if (SHAPES[st.tool]) {
        st.cur = { tool: 'shape', shape: st.tool, color: st.color, size: st.size, a: pt, b: pt };
        return;
      }
      st.cur = { tool: st.tool, color: st.color, size: st.size, pts: [pt] };
      drawStroke(st.cur);
    }

    function onMove(e) {
      if (e.pointerId !== st.pointerId || !st.cur) return;
      e.preventDefault();
      if (st.cur.shape) { st.cur.b = toPoint(e); redraw(); return; }
      var list = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
      if (!list.length) list = [e];
      for (var i = 0; i < list.length; i++) {
        var pt = toPoint(list[i]);
        var last = st.cur.pts[st.cur.pts.length - 1];
        if (Math.abs(pt.x - last.x) + Math.abs(pt.y - last.y) < 0.0008) continue;
        st.cur.pts.push(pt);
        drawLive();
      }
    }

    function onUp(e) {
      if (e.pointerId !== st.pointerId) return;
      finishStroke();
    }

    function finishStroke() {
      if (!st.cur) { st.pointerId = null; return; }
      var s = st.cur;
      if (s.shape) {
        // a plain tap (no drag) draws nothing
        if (Math.abs(s.a.x - s.b.x) + Math.abs(s.a.y - s.b.y) < 0.008) { st.cur = null; st.pointerId = null; redraw(); return; }
        st.strokes.push(s); st.redoStack = []; st.cur = null; st.pointerId = null; redraw(); notify();
        return;
      }
      var p = s.pts;
      if (p.length > 1) { // close the stroke up to the final point
        style(s);
        ctx.beginPath();
        var a = p[p.length - 2], b = p[p.length - 1];
        ctx.moveTo((a.x + b.x) / 2 * st.w, (a.y + b.y) / 2 * st.w);
        ctx.lineTo(b.x * st.w, b.y * st.w);
        ctx.stroke();
      }
      st.strokes.push(s);
      st.redoStack = [];
      st.cur = null;
      st.pointerId = null;
      notify();
    }

    function stopTouchScroll(e) { e.preventDefault(); }
    function noMenu(e) { e.preventDefault(); }

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('touchstart', stopTouchScroll, { passive: false });
    canvas.addEventListener('touchmove', stopTouchScroll, { passive: false });
    canvas.addEventListener('contextmenu', noMenu);

    if (global.ResizeObserver) { ro = new global.ResizeObserver(function () { resize(); }); ro.observe(canvas); }
    else global.addEventListener('resize', resize);

    /* ---------- public API ---------- */
    var api = {
      setTool: function (t) { st.tool = (t === 'eraser' || SHAPES[t]) ? t : 'pen'; notify(); },
      setColor: function (c) { if (!st.colorLocked && U.isHex(c)) st.color = c; },
      setSize: function (n) { st.size = U.clamp(+n || 6, 1, 60); notify(); },
      lockColor: function (c) { st.color = c; st.colorLocked = true; },
      setSingleStroke: function (on) { st.singleStroke = !!on; },
      enable: function (on) {
        st.enabled = !!on;
        if (!on && st.cur) finishStroke();
      },
      undo: function () {
        if (!st.strokes.length || st.cur) return false;
        st.redoStack.push(st.strokes.pop());
        redraw(); notify(); return true;
      },
      redo: function () {
        if (!st.redoStack.length || st.cur) return false;
        if (blocked()) return false;
        st.strokes.push(st.redoStack.pop());
        redraw(); notify(); return true;
      },
      clear: function () { st.strokes = []; st.redoStack = []; st.cur = null; redraw(); notify(); },
      canUndo: function () { return st.strokes.length > 0; },
      canRedo: function () { return st.redoStack.length > 0 && !blocked(); },
      strokeCount: function () { return st.strokes.length; },
      state: function () { return { tool: st.tool, color: st.color, size: st.size, colorLocked: st.colorLocked }; },
      resize: resize,
      destroy: function () {
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onUp);
        canvas.removeEventListener('touchstart', stopTouchScroll);
        canvas.removeEventListener('touchmove', stopTouchScroll);
        canvas.removeEventListener('contextmenu', noMenu);
        if (ro) ro.disconnect(); else global.removeEventListener('resize', resize);
        st.strokes = []; st.redoStack = []; st.cur = null;
      }
    };

    resize();
    return api;
  }

  global.DrawingCanvas = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
