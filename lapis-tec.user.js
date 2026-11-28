// ==UserScript==
// @name Lápis TEC — escrever com a caneta no TEC Concursos
// @namespace lapis-tec
// @version 1.1
// @description Escreva com a S Pen por cima das questões do TEC Concursos. A caneta escreve, o dedo usa o site; ao passar a questão, apaga tudo.
// @match https://www.tecconcursos.com.br/*
// @match https://tecconcursos.com.br/*
// @run-at document-idle
// @grant none
// @noframes
// @updateURL https://raw.githubusercontent.com/Guivfsantos/lapis-tec/main/lapis-tec.user.js
// @downloadURL https://raw.githubusercontent.com/Guivfsantos/lapis-tec/main/lapis-tec.user.js
// ==/UserScript==

window.__tecCadernoAuto = true;
/*! Lápis TEC 1.1 - escreva com a S Pen por cima das questoes do TEC Concursos.
    Caneta escreve | dedo usa o site | ao passar a questao, apaga tudo. */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.__tecCaderno) { W.__tecCaderno.toggle(); return; }
  if (!D.body || !D.documentElement.attachShadow) { alert('Caderno TEC: este navegador não é compatível.'); return; }

  // ---------------------------------------------------------------- config
  var VER = '1.1';
  // Modo automático (extensão Tampermonkey/Violentmonkey): liga sozinho quando há questão na tela
  // e desliga fora delas, para a caneta funcionar normal no resto do site.
  var AUTO = !!W.__tecCadernoAuto;
  var KEY = 'tecCaderno.v1';
  var PEN_COLORS = ['#1f2328', '#1a5fd0', '#d93025', '#188038'];
  var HL_COLORS = ['#ffe94d', '#9cf06a', '#ff9ccb', '#7fd8ff'];
  var SIZES = { pen: [1.4, 2.4, 4], hl: [10, 16, 26], er: [12, 24, 48] };
  var DOTS = { pen: [5, 9, 14], hl: [9, 14, 21], er: [9, 15, 23] };
  var SIZE_NAMES = ['Fino', 'Médio', 'Grosso'];
  var NEXT_SEL = '.questao-navegacao-botao-proxima-cinza,.questao-navegacao-botao-proxima,[aria-label="Próxima questão"],[ng-click*="questaoSeguinte"]';
  var NAV_SEL = NEXT_SEL + ',.questao-navegacao-botao-anterior-cinza,.questao-navegacao-botao-anterior,[ng-click*="questaoAnterior"]';
  var SIG_SEL = 'a.id-questao';

  var DEF = { pc: 0, ps: 1, hc: 0, hs: 1, es: 1, whole: false, finger: false, auto: true, back: true,
              pressure: true, hover: false, side: 'right', y: 0.5, min: false, sheetH: 0.5, hint: false };
  var S = (function () {
    var o = null, s = {}, k;
    try { o = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    o = o || {};
    for (k in DEF) s[k] = (typeof o[k] === typeof DEF[k]) ? o[k] : DEF[k];
    return s;
  })();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  // ---------------------------------------------------------------- state
  var tool = 'pen', lastDraw = 'pen', active = true, sheetOn = false;
  var strokes = [], undos = [], redos = [], cur = null;
  var dpr = 1, vw = 0, vh = 0, paperW = 0, paperH = 0, raf = 0, rsz = 0, Z0 = [0, 0];
  var blockTouchUntil = 0, lastStrokeEnd = 0, lastPenAt = 0, hoverLock = false, hoverT = 0, eatClick = false;
  var fing = {}, panning = false, panC = null;
  var lastSig = null, lastPath = location.pathname + location.search, sigT = 0;
  function now() { return (W.performance && performance.now) ? performance.now() : Date.now(); }

  // ---------------------------------------------------------------- icons
  function svg(d) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>'; }
  var I = {
    pen: svg('<path d="M4 20l1.1-4.6L15.6 4.9a2.1 2.1 0 0 1 3 3L8.1 18.4z"/><path d="M13.6 6.9l3 3"/>'),
    hl: svg('<path d="M14.8 3.8l5.4 5.4-8.7 8.7-5.4-5.4z"/><path d="M6.1 12.5l-2.5 5.7 2.2 2.2 5.7-2.5"/><path class="hlbar" d="M14 21h7"/>'),
    er: svg('<path d="M9 20.5h11"/><path d="M4.5 15.3l9.1-9.1a2 2 0 0 1 2.8 0l3.1 3.1a2 2 0 0 1 0 2.8l-7.7 8.4H8.9l-4.4-4.4a.6.6 0 0 1 0-.8z"/><path d="M8.6 11.2l5 5"/>'),
    hand: svg('<path d="M8.5 12.5V5.8a1.6 1.6 0 0 1 3.2 0v5.7"/><path d="M11.7 10.6V9a1.6 1.6 0 0 1 3.2 0v2.5"/><path d="M14.9 10.9a1.6 1.6 0 0 1 3.2 0v4.3a6.3 6.3 0 0 1-6.3 6.3h-.9a6 6 0 0 1-4.9-2.6l-2.4-3.6a1.6 1.6 0 0 1 2.6-1.8l2.3 2.6"/>'),
    undo: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    redo: svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
    trash: svg('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/>'),
    sheet: svg('<rect x="6" y="3" width="13" height="18" rx="1.5"/><path d="M3.5 7.5h4M3.5 12h4M3.5 16.5h4"/><path d="M10.5 8h5.5M10.5 12h5.5M10.5 16h3.5"/>'),
    next: svg('<path d="M5 5.5v13l9.5-6.5z"/><path d="M18.5 5v14"/>'),
    cfg: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
    chev: svg('<path d="M9 6l6 6-6 6"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    grip: '<svg viewBox="0 0 24 12" aria-hidden="true"><circle cx="8" cy="3" r="1.4"/><circle cx="12" cy="3" r="1.4"/><circle cx="16" cy="3" r="1.4"/><circle cx="8" cy="9" r="1.4"/><circle cx="12" cy="9" r="1.4"/><circle cx="16" cy="9" r="1.4"/></svg>'
  };

  // ---------------------------------------------------------------- styles + markup
  var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
  var CSS = [
    '*{box-sizing:border-box}',
    '[hidden]{display:none!important}',
    'canvas{position:absolute;left:0;top:0;pointer-events:none}',
    '#inp{position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;touch-action:none}',
    '#inp.on{pointer-events:auto}',
    '#cur{position:absolute;left:0;top:0;border:1.5px solid rgba(60,64,67,.85);background:rgba(255,255,255,.4);border-radius:50%;pointer-events:none;display:none}',
    '#sheet{position:absolute;left:0;right:0;bottom:0;display:flex;flex-direction:column;pointer-events:auto;touch-action:none;box-shadow:0 -8px 28px rgba(0,0,0,.22)}',
    '#sbar{flex:none;height:36px;display:flex;align-items:center;gap:8px;padding:0 6px 0 14px;background:#ebe8de;border-top:1px solid #d3cfc2;border-bottom:1px solid #d3cfc2;cursor:ns-resize;touch-action:none;font:600 13px/1 ' + FONT + ';color:#4a4a4a;user-select:none;-webkit-user-select:none}',
    '#sbar .h{width:34px;height:4px;border-radius:2px;background:#b3ae9f}',
    '#sbar .sp{flex:1}',
    '#sbar button{width:36px;height:30px}',
    '#paper{position:relative;flex:1;overflow:hidden;isolation:isolate;background-color:#fffdf7;background-image:linear-gradient(90deg,transparent 54px,#f0b4b4 54px,#f0b4b4 56px,transparent 56px),repeating-linear-gradient(180deg,transparent 0,transparent 31px,#d3e2f4 31px,#d3e2f4 32px)}',
    '#shl{mix-blend-mode:multiply}',
    '#bar{position:absolute;pointer-events:auto;width:50px;padding:4px 5px 6px;display:flex;flex-direction:column;align-items:center;background:#fff;border-radius:16px;box-shadow:0 6px 22px rgba(0,0,0,.2),0 0 0 1px rgba(0,0,0,.07);max-height:calc(100% - 12px);overflow-y:auto;overflow-x:hidden;scrollbar-width:none;touch-action:pan-y;user-select:none;-webkit-user-select:none}',
    '#bar::-webkit-scrollbar{display:none}',
    'button{all:unset;box-sizing:border-box;display:grid;place-items:center;flex:none;position:relative;width:40px;height:38px;border-radius:10px;color:#3c4043;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}',
    'button:active{background:#eceff3}',
    'button.on{background:#dfe9fd;color:#0b57d0}',
    'button.dis{opacity:.3}',
    'svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}',
    '.hlbar{stroke-width:3}',
    '.grip{flex:none;width:40px;height:18px;display:grid;place-items:center;color:#9aa0a6;cursor:grab;touch-action:none}',
    '.grip svg{width:24px;height:12px;fill:currentColor;stroke:none}',
    '.sep{flex:none;width:28px;height:1px;background:#e3e5e8;margin:4px 0}',
    '.sws{flex:none;display:grid;grid-template-columns:20px 20px;gap:5px 0;justify-content:space-between;width:40px;padding:4px 0}',
    '.sw{width:20px;height:20px;border-radius:50%}',
    '.sw i,.dot{display:block;border-radius:50%;pointer-events:none}',
    '.sw i{width:16px;height:16px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.2)}',
    '.sw.on{background:none;box-shadow:inset 0 0 0 2px #0b57d0}',
    '.sw.on i{width:12px;height:12px}',
    '.badge{position:absolute;right:2px;bottom:2px;font:700 9px/1 ' + FONT + ';color:#fff;background:#0b57d0;border-radius:4px;padding:2px 3px;display:none}',
    '.badge.on{display:block}',
    '.next{background:#0b57d0;color:#fff;margin:3px 0}',
    '.next:active{background:#0842a0}',
    '.min{height:24px}',
    '.min svg{width:18px;height:18px}',
    '.left .min svg{transform:rotate(180deg)}',
    '#fab{position:absolute;pointer-events:auto;width:48px;height:48px;border-radius:50%;background:#fff;box-shadow:0 4px 16px rgba(0,0,0,.25),0 0 0 1px rgba(0,0,0,.07)}',
    '.pop{position:absolute;pointer-events:auto;background:#fff;border-radius:14px;box-shadow:0 8px 28px rgba(0,0,0,.22),0 0 0 1px rgba(0,0,0,.07);font:14px/1.35 ' + FONT + ';color:#202124;user-select:none;-webkit-user-select:none}',
    '#fly{display:flex;gap:4px;padding:6px}',
    '#fly button{width:48px;height:48px}',
    '#cfg{width:290px;padding:12px 14px 14px;max-height:calc(100% - 16px);overflow-y:auto}',
    '.ph{font-weight:700;font-size:15px;margin:0 0 6px}',
    '.row{display:flex;align-items:center;gap:12px;padding:9px 0;border-top:1px solid #eef0f1;cursor:pointer}',
    '.row span{flex:1}',
    '.row b{display:block;font-weight:600}',
    '.row small{display:block;color:#5f6368;font-size:12px;margin-top:2px}',
    '.row input{position:absolute;opacity:0;pointer-events:none}',
    '.tg{flex:none;width:40px;height:24px;border-radius:12px;background:#c4c7c5;position:relative;transition:background .15s}',
    '.tg:after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.3);transition:transform .15s}',
    '.row input:checked+.tg{background:#0b57d0}',
    '.row input:checked+.tg:after{transform:translateX(16px)}',
    '.seg{display:flex;align-items:center;gap:6px;padding:10px 0;border-top:1px solid #eef0f1}',
    '.seg span{flex:1;font-weight:600}',
    '.seg button{width:auto;height:32px;padding:0 12px;border-radius:8px;background:#f1f3f4;font:600 13px/32px ' + FONT + '}',
    '.seg button.on{background:#dfe9fd;color:#0b57d0}',
    '.off{width:100%;height:40px;margin-top:6px;border-radius:10px;background:#fce8e6;color:#c5221f;font:600 14px/40px ' + FONT + ';text-align:center}',
    '.ver{color:#80868b;font-size:11.5px;text-align:center;margin-top:8px}',
    '#toast{position:absolute;left:50%;bottom:28px;transform:translate(-50%,16px);opacity:0;transition:opacity .2s,transform .2s;background:rgba(32,33,36,.93);color:#fff;font:500 14px/1.35 ' + FONT + ';padding:10px 16px;border-radius:22px;pointer-events:none;max-width:86%;text-align:center}',
    '#toast.on{opacity:1;transform:translate(-50%,0)}'
  ].join('');

  function btn(a, label, icon, cls) {
    return '<button data-a="' + a + '" title="' + label + '" aria-label="' + label + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + icon + '</button>';
  }
  var BAR = '<div class="grip" title="Arrastar a barra">' + I.grip + '</div>' +
    btn('t-pen', 'Lápis', I.pen) +
    btn('t-hl', 'Marca-texto', I.hl) +
    btn('t-er', 'Borracha (toque de novo para trocar o tipo)', I.er + '<span class="badge">T</span>') +
    btn('t-hand', 'Mão: a caneta volta a mexer no site', I.hand) +
    '<div class="sep"></div><div class="sws">' +
    [0, 1, 2, 3].map(function (i) { return '<button class="sw" data-a="c' + i + '" aria-label="Cor ' + (i + 1) + '"><i></i></button>'; }).join('') +
    '</div>' +
    btn('size', 'Espessura', '<i class="dot"></i>') +
    '<div class="sep"></div>' +
    btn('undo', 'Desfazer', I.undo) +
    btn('redo', 'Refazer', I.redo) +
    btn('clear', 'Limpar tudo', I.trash) +
    '<div class="sep"></div>' +
    btn('sheet', 'Folha de rascunho', I.sheet) +
    btn('next', 'Próxima questão (apaga e passa)', I.next, 'next') +
    btn('cfg', 'Ajustes', I.cfg) +
    btn('min', 'Esconder a barra', I.chev, 'min');

  var HTML = '<style>' + CSS + '</style>' +
    '<canvas id="ink"></canvas>' +
    '<div id="inp"></div>' +
    '<div id="sheet" hidden><div id="sbar"><span class="h"></span><span>Rascunho</span><span class="sp"></span>' +
      btn('sclear', 'Limpar o rascunho', I.trash) + btn('sclose', 'Fechar o rascunho', I.close) +
    '</div><div id="paper"><canvas id="shl"></canvas><canvas id="sink"></canvas></div></div>' +
    '<div id="cur"></div>' +
    '<div id="bar" role="toolbar" aria-label="Caderno TEC">' + BAR + '</div>' +
    '<button id="fab" hidden title="Mostrar a barra" aria-label="Mostrar a barra">' + I.pen + '</button>' +
    '<div id="fly" class="pop" hidden></div>' +
    '<div id="cfg" class="pop" hidden></div>' +
    '<div id="toast" role="status"></div>';

  // ---------------------------------------------------------------- DOM
  function makeHost(tag, z, extra) {
    var h = D.createElement(tag);
    h.setAttribute('style', 'all:initial!important;position:fixed!important;left:0!important;top:0!important;' +
      'width:100%!important;height:100%!important;display:block!important;pointer-events:none!important;' +
      'margin:0!important;padding:0!important;border:0!important;z-index:' + z + '!important;' + (extra || ''));
    return h;
  }
  // Marca-texto fica numa camada separada com "multiply": o texto continua legível por baixo.
  var hostHl = makeHost('tec-caderno-marca', 2147483645, 'mix-blend-mode:multiply!important;');
  var hostUi = makeHost('tec-caderno', 2147483646);
  var shHl = hostHl.attachShadow({ mode: 'open' });
  shHl.innerHTML = '<style>canvas{position:absolute;left:0;top:0;pointer-events:none}</style><canvas></canvas>';
  var sh = hostUi.attachShadow({ mode: 'open' });
  sh.innerHTML = HTML;
  function $(q) { return sh.querySelector(q); }
  var cPageHl = shHl.querySelector('canvas'), cPageInk = $('#ink'), inp = $('#inp'), sheet = $('#sheet'), sbar = $('#sbar'),
      paper = $('#paper'), cSheetHl = $('#shl'), cSheetInk = $('#sink'), cursorEl = $('#cur'), bar = $('#bar'),
      fab = $('#fab'), fly = $('#fly'), cfg = $('#cfg'), toastEl = $('#toast'), grip = $('.grip');
  var X = { page: [cPageHl.getContext('2d'), cPageInk.getContext('2d')], sheet: [cSheetHl.getContext('2d'), cSheetInk.getContext('2d')] };
  D.documentElement.appendChild(hostHl);
  D.documentElement.appendChild(hostUi);

  // ---------------------------------------------------------------- helpers
  function has(path, node) { return path.indexOf(node) >= 0; }
  function inUi(path) {
    for (var i = 0; i < path.length; i++) {
      var n = path[i];
      if (n === hostUi) return false;
      if (n === bar || n === fab || n === fly || n === cfg || n === sbar) return true;
    }
    return false;
  }
  function stop(e) { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); }
  function kindOf(e) { return e.pointerType === 'touch' ? 'touch' : e.pointerType === 'pen' ? 'pen' : 'mouse'; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function colorTool() { return (tool === 'hl' || ((tool === 'er' || tool === 'hand') && lastDraw === 'hl')) ? 'hl' : 'pen'; }
  var toastT = 0;
  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove('on'); }, ms || 1700);
  }
  function fingerMode() { return S.finger && tool !== 'hand'; }
  function setInput() {
    inp.classList.toggle('on', !!(active && (cur || panning || hoverLock || fingerMode())));
  }

  // ---------------------------------------------------------------- geometry / anchors
  // Cada traço guarda a rolagem (da janela e de containers roláveis) do momento em que foi feito.
  // Assim a tinta acompanha o texto quando a página rola, como se estivesse escrita no papel.
  function anchorsAt(x, y) {
    var a = [{ e: null, x: W.pageXOffset, y: W.pageYOffset }], t = null, i, n, list = [];
    try { list = D.elementsFromPoint(x, y) || []; } catch (err) {}
    for (i = 0; i < list.length; i++) {
      n = list[i];
      if (n !== hostUi && n !== hostHl && n !== D.documentElement && n !== D.body) { t = n; break; }
    }
    for (n = t; n && n !== D.body && n !== D.documentElement; n = n.parentElement) {
      if (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1) {
        var cs = getComputedStyle(n);
        if (/(auto|scroll|overlay)/.test(cs.overflowY + ' ' + cs.overflowX)) a.push({ e: n, x: n.scrollLeft, y: n.scrollTop });
      }
    }
    return a;
  }
  function off(s) {
    var a = s.a, dx = 0, dy = 0, i, q;
    if (!a) return Z0;
    for (i = 0; i < a.length; i++) {
      q = a[i];
      if (q.e) { dx += q.x - q.e.scrollLeft; dy += q.y - q.e.scrollTop; }
      else { dx += q.x - W.pageXOffset; dy += q.y - W.pageYOffset; }
    }
    return [dx, dy];
  }

  // ---------------------------------------------------------------- rendering
  function fit(c, w, h) {
    var cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
    if (c.width !== cw) c.width = cw;
    if (c.height !== ch) c.height = ch;
    c.style.width = w + 'px';
    c.style.height = h + 'px';
  }
  function wid(s, i) { return s.k === 'pen' ? Math.max(0.5, s.w * (0.45 + 1.1 * s.p[i * 3 + 2])) : s.w; }
  // Desenha os segmentos [from..to] (curvas quadráticas pelos pontos médios) e, se tail, o trecho final.
  function paint(x, s, from, to, tail, o) {
    var p = s.p, n = p.length / 3, lw = -1, open = false, k, w;
    if (!n) return;
    x.setTransform(dpr, 0, 0, dpr, o[0] * dpr, o[1] * dpr);
    x.globalCompositeOperation = s.k === 'er' ? 'destination-out' : 'source-over';
    x.strokeStyle = x.fillStyle = s.c;
    x.lineCap = 'round';
    x.lineJoin = 'round';
    if (from <= 0) {
      x.beginPath(); x.arc(p[0], p[1], wid(s, 0) / 2, 0, 6.2832); x.fill();
      from = 1;
    }
    if (to > n - 2) to = n - 2;
    function startAt(k2, w2) {
      if (open) x.stroke();
      x.beginPath();
      x.lineWidth = w2;
      if (k2 === 1) x.moveTo(p[0], p[1]);
      else x.moveTo((p[k2 * 3 - 3] + p[k2 * 3]) / 2, (p[k2 * 3 - 2] + p[k2 * 3 + 1]) / 2);
      lw = w2; open = true;
    }
    for (k = from; k <= to; k++) {
      w = Math.round(wid(s, k) * 4) / 4;
      if (w !== lw || !open) startAt(k, w);
      x.quadraticCurveTo(p[k * 3], p[k * 3 + 1], (p[k * 3] + p[k * 3 + 3]) / 2, (p[k * 3 + 1] + p[k * 3 + 4]) / 2);
    }
    if (tail && n >= 2) {
      k = n - 1;
      w = Math.round(wid(s, k) * 4) / 4;
      if (w !== lw || !open) startAt(k, w);
      x.lineTo(p[k * 3], p[k * 3 + 1]);
    }
    if (open) x.stroke();
  }
  function paintStroke(s, from, to, tail, o) {
    var x = X[s.L];
    o = o || off(s);
    if (s.k === 'pen') paint(x[1], s, from, to, tail, o);
    else if (s.k === 'hl') paint(x[0], s, from, to, tail, o);
    else { paint(x[0], s, from, to, tail, o); paint(x[1], s, from, to, tail, o); }
  }
  function renderLayer(L) {
    var x = X[L], j, i, s, o, b, n, live, cw = L === 'page' ? vw : paperW, ch = L === 'page' ? vh : paperH;
    for (j = 0; j < 2; j++) {
      x[j].setTransform(1, 0, 0, 1, 0, 0);
      x[j].globalCompositeOperation = 'source-over';
      x[j].clearRect(0, 0, x[j].canvas.width, x[j].canvas.height);
    }
    if (L === 'sheet' && !sheetOn) return;
    for (i = 0; i < strokes.length; i++) {
      s = strokes[i];
      if (s.L !== L) continue;
      o = off(s); b = s.bb;
      if (b[2] + o[0] < 0 || b[0] + o[0] > cw || b[3] + o[1] < 0 || b[1] + o[1] > ch) continue;
      n = s.p.length / 3;
      live = cur && cur.s === s;
      paintStroke(s, 0, n - 2, !live, o);
      if (live) cur.n = Math.max(0, n - 2);
    }
  }
  function renderAll() { renderLayer('page'); renderLayer('sheet'); }
  function onScroll() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; renderLayer('page'); }); }
  function resize() {
    dpr = Math.min(W.devicePixelRatio || 1, 3);
    vw = hostUi.clientWidth || W.innerWidth;
    vh = hostUi.clientHeight || W.innerHeight;
    fit(cPageHl, vw, vh);
    fit(cPageInk, vw, vh);
    if (sheetOn) layoutSheet();
    renderAll();
    placeBar();
    closePops();
  }
  function onResize() { if (!rsz) rsz = requestAnimationFrame(function () { rsz = 0; resize(); }); }

  // ---------------------------------------------------------------- strokes
  function begin(e, k, t, L) {
    var kind = t === 'er' ? 'er' : t === 'hl' ? 'hl' : 'pen', c, w, r = null;
    if (kind === 'pen') { c = PEN_COLORS[S.pc]; w = SIZES.pen[S.ps]; }
    else if (kind === 'hl') { c = HL_COLORS[S.hc]; w = SIZES.hl[S.hs]; }
    else { c = '#000'; w = SIZES.er[S.es]; }
    var s = { k: kind, L: L, c: c, w: w, p: [], a: L === 'page' ? anchorsAt(e.clientX, e.clientY) : null, bb: [1e9, 1e9, -1e9, -1e9] };
    if (L === 'sheet') r = paper.getBoundingClientRect();
    cur = { s: s, pid: e.pointerId, k: k, n: 0, pr: -1, t: now(), ox: r ? r.left : 0, oy: r ? r.top : 0,
            whole: kind === 'er' && S.whole, del: [], lx: e.clientX, ly: e.clientY };
    if (k !== 'mouse') blockTouchUntil = Infinity;
    if (k === 'pen') lastPenAt = now();
    setInput();
    try { inp.setPointerCapture(e.pointerId); } catch (err) {}
    if (kind === 'er') showCursor(e.clientX, e.clientY, w);
    if (cur.whole) { eraseAlong(e.clientX, e.clientY, e.clientX, e.clientY); return; }
    strokes.push(s);
    addPoint(e);
    paintStroke(s, 0, 0, false);
  }
  function addPoint(ev) {
    var s = cur.s, o = off(s), p = s.p, n = p.length, b = s.bb, m = s.w;
    var x = ev.clientX - cur.ox - o[0], y = ev.clientY - cur.oy - o[1];
    var pr = (cur.k === 'pen' && S.pressure && ev.pressure > 0) ? ev.pressure : 0.5;
    cur.pr = cur.pr < 0 ? pr : cur.pr * 0.6 + pr * 0.4;
    if (n) {
      var dx = x - p[n - 3], dy = y - p[n - 2];
      if (dx * dx + dy * dy < 0.36) return false;
    }
    p.push(x, y, cur.pr);
    if (x - m < b[0]) b[0] = x - m;
    if (y - m < b[1]) b[1] = y - m;
    if (x + m > b[2]) b[2] = x + m;
    if (y + m > b[3]) b[3] = y + m;
    return true;
  }
  function progress() {
    var s = cur.s, n = s.p.length / 3;
    if (n - 2 > cur.n) { paintStroke(s, cur.n + 1, n - 2, false); cur.n = n - 2; }
  }
  function finish() {
    var c = cur, s = c.s;
    cur = null;
    if (c.whole) { if (c.del.length) pushUndo({ t: 'del', d: c.del }); }
    else { paintStroke(s, c.n + 1, s.p.length / 3 - 2, true); pushUndo({ t: 'add', s: s }); }
    hideCursor();
    if (c.k !== 'mouse') blockTouchUntil = now() + 350; // o "touchend" da própria caneta ainda vai chegar
    eatClick = true; // e o "click" que o navegador gera ao soltar
    lastStrokeEnd = now();
    try { inp.releasePointerCapture(c.pid); } catch (err) {}
    setInput();
    refresh();
  }
  function cancelStroke() {
    var c = cur, i;
    if (!c) return;
    cur = null;
    if (c.whole) { if (c.del.length) pushUndo({ t: 'del', d: c.del }); }
    else { i = strokes.indexOf(c.s); if (i >= 0) strokes.splice(i, 1); renderLayer(c.s.L); }
    hideCursor();
    blockTouchUntil = now() + 350;
    try { inp.releasePointerCapture(c.pid); } catch (err) {}
    setInput();
  }
  function showCursor(x, y, w) {
    cursorEl.style.display = 'block';
    cursorEl.style.width = cursorEl.style.height = w + 'px';
    cursorEl.style.transform = 'translate(' + (x - w / 2) + 'px,' + (y - w / 2) + 'px)';
  }
  function hideCursor() { cursorEl.style.display = 'none'; }

  // Borracha "traço inteiro": remove qualquer traço que a borracha encostar.
  function dSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    var qx = ax + t * dx - px, qy = ay + t * dy - py;
    return Math.sqrt(qx * qx + qy * qy);
  }
  function crosses(ax, ay, bx, by, cx, cy, dx, dy) {
    var d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx),
        d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  }
  function segSeg(ax, ay, bx, by, cx, cy, dx, dy) {
    if (crosses(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
    return Math.min(dSeg(ax, ay, cx, cy, dx, dy), dSeg(bx, by, cx, cy, dx, dy), dSeg(cx, cy, ax, ay, bx, by), dSeg(dx, dy, ax, ay, bx, by));
  }
  function eraseAlong(x0, y0, x1, y1) {
    var L = cur.s.L, r = cur.s.w / 2, removed = false, i, j, s, o, ax, ay, bx, by, rr, b, p, n, hit;
    x0 -= cur.ox; y0 -= cur.oy; x1 -= cur.ox; y1 -= cur.oy;
    for (i = strokes.length - 1; i >= 0; i--) {
      s = strokes[i];
      if (s.L !== L || s.k === 'er') continue;
      o = off(s); ax = x0 - o[0]; ay = y0 - o[1]; bx = x1 - o[0]; by = y1 - o[1]; rr = r + s.w / 2 + 1; b = s.bb;
      if (Math.max(ax, bx) + rr < b[0] || Math.min(ax, bx) - rr > b[2] || Math.max(ay, by) + rr < b[1] || Math.min(ay, by) - rr > b[3]) continue;
      p = s.p; n = p.length / 3; hit = false;
      if (n === 1) hit = dSeg(p[0], p[1], ax, ay, bx, by) <= rr;
      for (j = 0; !hit && j < n - 1; j++) hit = segSeg(p[j * 3], p[j * 3 + 1], p[j * 3 + 3], p[j * 3 + 4], ax, ay, bx, by) <= rr;
      if (hit) { cur.del.push({ s: s, i: i }); strokes.splice(i, 1); removed = true; }
    }
    cur.lx = x1 + cur.ox; cur.ly = y1 + cur.oy;
    if (removed) renderLayer(L);
  }

  // ---------------------------------------------------------------- undo / clear
  function pushUndo(a) { undos.push(a); if (undos.length > 300) undos.shift(); redos.length = 0; refresh(); }
  function undo() {
    var a, j;
    if (cur || !(a = undos.pop())) return;
    if (a.t === 'add') { j = strokes.lastIndexOf(a.s); if (j >= 0) strokes.splice(j, 1); }
    else if (a.t === 'del') { for (j = a.d.length - 1; j >= 0; j--) strokes.splice(a.d[j].i, 0, a.d[j].s); }
    else if (a.t === 'clr') strokes = a.before.slice();
    redos.push(a);
    renderAll(); refresh();
  }
  function redo() {
    var a, j;
    if (cur || !(a = redos.pop())) return;
    if (a.t === 'add') strokes.push(a.s);
    else if (a.t === 'del') { for (j = 0; j < a.d.length; j++) strokes.splice(a.d[j].i, 1); }
    else if (a.t === 'clr') strokes = a.after.slice();
    undos.push(a);
    renderAll(); refresh();
  }
  function clearLayer(which) {
    if (cur) cancelStroke();
    var before = strokes.slice();
    var after = which === 'all' ? [] : strokes.filter(function (s) { return s.L !== which; });
    if (after.length === before.length) return false;
    strokes = after;
    pushUndo({ t: 'clr', before: before, after: after.slice() });
    renderAll();
    return true;
  }

  // ---------------------------------------------------------------- input (window, fase de captura)
  // Caneta (e mouse) desenham; o dedo passa direto para o site (rolar, marcar a resposta, passar).
  function onDown(e) {
    if (!active) return;
    var path = e.composedPath ? e.composedPath() : [e.target], k = kindOf(e), t;
    eatClick = false; // um novo toque começou: o clique pendente não é mais do traço
    if (cur && now() - cur.t > 2500) finish(); // segurança: traço "preso"
    if (k !== 'touch' && !cur) blockTouchUntil = 0;
    if (cur) {
      if (k === 'touch') {
        if (cur.k === 'touch' && !fing[e.pointerId]) { // 2º dedo no modo "dedo escreve": vira rolagem
          cancelStroke();
          fing[e.pointerId] = [e.clientX, e.clientY];
          startPan();
        }
        stop(e); // palma da mão enquanto a caneta escreve
      }
      return;
    }
    if (inUi(path)) { if (!has(path, fly) && !has(path, cfg) && !has(path, bar)) closePops(); return; }
    closePops();
    if (e.target && e.target.closest && e.target.closest('[data-caderno-livre]')) return; // elemento sempre clicável
    var onSheet = sheetOn && has(path, paper);
    if (k === 'touch') {
      if (!fingerMode()) return; // dedo usa o site (ou fica bloqueado pela folha de rascunho)
      fing[e.pointerId] = [e.clientX, e.clientY];
      if (panning || Object.keys(fing).length > 1) { startPan(); stop(e); return; }
    } else if (tool === 'hand' || (k === 'mouse' && e.button !== 0)) return;
    t = tool === 'hand' ? lastDraw : tool;
    if (k === 'pen' && (e.button === 2 || e.button === 5 || (e.buttons & 34))) t = 'er'; // botão da S Pen = borracha
    stop(e);
    begin(e, k, t, onSheet ? 'sheet' : 'page');
  }
  function onMove(e) {
    if (!active) return;
    var k = kindOf(e), list, i, last;
    if (k === 'pen' && !e.buttons && !cur) { if (S.hover && tool !== 'hand') armHover(); return; }
    if (cur && e.pointerId === cur.pid) {
      stop(e);
      cur.t = now();
      list = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
      if (!list.length) list = [e];
      if (cur.whole) {
        for (i = 0; i < list.length; i++) eraseAlong(cur.lx, cur.ly, list[i].clientX, list[i].clientY);
      } else {
        var added = false;
        for (i = 0; i < list.length; i++) added = addPoint(list[i]) || added;
        if (added) progress();
      }
      if (cur.s.k === 'er') { last = list[list.length - 1]; showCursor(last.clientX, last.clientY, cur.s.w); }
      return;
    }
    if (k === 'touch') {
      if (fing[e.pointerId]) { fing[e.pointerId] = [e.clientX, e.clientY]; if (panning) panStep(); stop(e); return; }
      if (cur) stop(e);
    }
  }
  function onUp(e) {
    if (!active) return;
    var k = kindOf(e);
    if (cur && e.pointerId === cur.pid) { stop(e); finish(); }
    else if (k === 'touch' && fing[e.pointerId]) { stop(e); }
    else if (k === 'touch' && cur) { stop(e); }
    if (k === 'touch' && fing[e.pointerId]) {
      delete fing[e.pointerId];
      if (!Object.keys(fing).length) { panning = false; panC = null; setInput(); }
      else panC = centroid();
    }
  }
  function centroid() {
    var x = 0, y = 0, n = 0, id;
    for (id in fing) { x += fing[id][0]; y += fing[id][1]; n++; }
    return n ? [x / n, y / n] : null;
  }
  function startPan() { panning = true; panC = centroid(); setInput(); }
  function panStep() {
    var c = centroid();
    if (c && panC) W.scrollBy(panC[0] - c[0], panC[1] - c[1]);
    panC = c;
  }
  // Bloqueia os eventos de toque gerados pela caneta: o site não rola nem "arrasta" a questão.
  function onTouch(e) {
    if (!active) return;
    if (cur && now() - cur.t > 2500) finish();
    if ((cur && cur.k !== 'mouse') || now() < blockTouchUntil) {
      stop(e);
      if ((e.type === 'touchend' || e.type === 'touchcancel') && !e.touches.length && !cur) blockTouchUntil = 0;
    }
  }
  function onClick(e) {
    if (!active) return;
    var path = e.composedPath ? e.composedPath() : [e.target];
    if (has(path, hostUi)) return;
    if (eatClick) { eatClick = false; if (now() - lastStrokeEnd < 600) { stop(e); return; } }
    var t = e.target;
    if (t && t.closest && t.closest(NAV_SEL)) newQuestion(); // tocou na seta do TEC: limpa já
  }
  function onContext(e) { if (active && (cur || now() - lastPenAt < 800)) stop(e); }
  function onSelect(e) { if (active && cur) stop(e); }
  function armHover() {
    hoverLock = true; setInput();
    clearTimeout(hoverT);
    hoverT = setTimeout(function () { hoverLock = false; setInput(); }, 900);
  }

  // ---------------------------------------------------------------- troca de questão
  function readSig() {
    var a = D.querySelector(SIG_SEL), t = a ? (a.textContent || '').replace(/\s+/g, '') : '';
    return t || null;
  }
  function checkQ() {
    sigT = 0;
    var s = readSig(), path = location.pathname + location.search, changed = false;
    if (s) { if (lastSig && s !== lastSig) changed = true; lastSig = s; lastPath = path; }
    else if (path !== lastPath) { lastPath = path; lastSig = null; changed = true; }
    if (changed) newQuestion();
    if (AUTO && !!s !== active) setActive(!!s, true);
  }
  function schedQ() { if (!sigT) sigT = setTimeout(checkQ, 90); }
  function newQuestion() {
    if (!S.auto) return;
    var had = clearLayer('all');
    if (sheetOn) setSheet(false);
    if (S.back && tool !== 'pen') setTool('pen');
    if (had && active) toast('Nova questão — anotações apagadas', 1300);
  }
  function visible(el) { return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length); }
  function goNext() {
    var list = D.querySelectorAll(NEXT_SEL), b = null, i;
    for (i = 0; i < list.length; i++) if (visible(list[i])) { b = list[i]; break; }
    if (!b && list.length) b = list[0];
    newQuestion();
    if (b) { b.click(); return; }
    var opts = { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, which: 39, bubbles: true, cancelable: true };
    D.dispatchEvent(new KeyboardEvent('keydown', opts));
    D.dispatchEvent(new KeyboardEvent('keyup', opts));
  }

  // ---------------------------------------------------------------- folha de rascunho
  function layoutSheet() {
    var h = Math.round(clamp(vh * S.sheetH, Math.min(150, vh - 40), vh - 40));
    sheet.style.height = h + 'px';
    paperW = paper.clientWidth; paperH = paper.clientHeight;
    fit(cSheetHl, paperW, paperH);
    fit(cSheetInk, paperW, paperH);
  }
  function setSheet(on) {
    if (cur) cancelStroke();
    sheetOn = on;
    sheet.hidden = !on;
    if (on) { layoutSheet(); if (tool === 'hand') setTool(lastDraw); }
    renderLayer('sheet');
    refresh();
  }
  sbar.addEventListener('pointerdown', function (e) {
    if (e.target.closest && e.target.closest('button')) return;
    e.preventDefault();
    try { sbar.setPointerCapture(e.pointerId); } catch (err) {}
    var y0 = e.clientY, h0 = sheet.offsetHeight;
    function mv(ev) {
      var h = clamp(h0 + (y0 - ev.clientY), Math.min(150, vh - 40), vh - 40);
      sheet.style.height = h + 'px';
      S.sheetH = h / vh;
    }
    function up() {
      sbar.removeEventListener('pointermove', mv);
      sbar.removeEventListener('pointerup', up);
      sbar.removeEventListener('pointercancel', up);
      layoutSheet(); renderLayer('sheet'); save();
    }
    sbar.addEventListener('pointermove', mv);
    sbar.addEventListener('pointerup', up);
    sbar.addEventListener('pointercancel', up);
  });
  sbar.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-a]');
    if (!b) return;
    if (b.getAttribute('data-a') === 'sclose') setSheet(false);
    else if (clearLayer('sheet')) toast('Rascunho apagado — ↶ desfaz');
  });

  // ---------------------------------------------------------------- barra
  function setTool(t) {
    tool = t;
    if (t === 'pen' || t === 'hl') lastDraw = t;
    closePops(); setInput(); refresh();
  }
  function placeBar() {
    var el = S.min ? fab : bar, h, top;
    bar.hidden = S.min; fab.hidden = !S.min;
    bar.classList.toggle('left', S.side === 'left');
    h = el.offsetHeight;
    top = clamp(Math.round(S.y * vh - h / 2), 6, Math.max(6, vh - h - 6));
    el.style.top = top + 'px';
    el.style.left = S.side === 'left' ? '6px' : 'auto';
    el.style.right = S.side === 'left' ? 'auto' : '6px';
    var gap = (S.min ? 60 : 64) + 'px';
    sbar.style.paddingLeft = S.side === 'left' ? gap : '14px';
    sbar.style.paddingRight = S.side === 'left' ? '6px' : gap;
  }
  function refresh() {
    var i, b, list = bar.querySelectorAll('[data-a]'), ct = colorTool(), cols = ct === 'hl' ? HL_COLORS : PEN_COLORS,
        ci = ct === 'hl' ? S.hc : S.pc, st = tool === 'er' ? 'er' : ct, si = st === 'er' ? S.es : st === 'hl' ? S.hs : S.ps;
    for (i = 0; i < list.length; i++) {
      b = list[i];
      var a = b.getAttribute('data-a');
      if (a.indexOf('t-') === 0) b.classList.toggle('on', a === 't-' + tool);
      else if (/^c\d$/.test(a)) {
        var ix = +a.charAt(1);
        b.firstChild.style.background = cols[ix];
        b.classList.toggle('on', ix === ci && tool !== 'er' && tool !== 'hand');
      }
    }
    var dot = bar.querySelector('.dot'), d = DOTS[st][si];
    dot.style.width = dot.style.height = d + 'px';
    dot.style.background = st === 'er' ? '#fff' : cols[ci];
    dot.style.boxShadow = st === 'er' ? 'inset 0 0 0 1.5px #5f6368' : (st === 'hl' ? 'inset 0 0 0 1px rgba(0,0,0,.15)' : 'none');
    bar.querySelector('.badge').classList.toggle('on', S.whole);
    bar.querySelector('[data-a="undo"]').classList.toggle('dis', !undos.length);
    bar.querySelector('[data-a="redo"]').classList.toggle('dis', !redos.length);
    bar.querySelector('[data-a="sheet"]').classList.toggle('on', sheetOn);
    var hb = bar.querySelector('.hlbar');
    if (hb) hb.style.stroke = HL_COLORS[S.hc];
    fab.style.color = tool === 'hand' ? '#5f6368' : PEN_COLORS[S.pc];
    fab.innerHTML = tool === 'hand' ? I.hand : tool === 'hl' ? I.hl : tool === 'er' ? I.er : I.pen;
  }
  function closePops() { fly.hidden = true; cfg.hidden = true; }
  function openPop(pop, anchor) {
    pop.hidden = false;
    var br = bar.getBoundingClientRect(), ar = anchor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
    pop.style.left = clamp(S.side === 'left' ? br.right + 8 : br.left - 8 - pw, 6, Math.max(6, vw - pw - 6)) + 'px';
    pop.style.top = clamp(ar.top + ar.height / 2 - ph / 2, 6, Math.max(6, vh - ph - 6)) + 'px';
  }
  function togglePop(pop, anchor, build) {
    if (!pop.hidden) { pop.hidden = true; return; }
    closePops(); build(); openPop(pop, anchor);
  }
  function buildFly() {
    var st = tool === 'er' ? 'er' : colorTool(), sel = st === 'er' ? S.es : st === 'hl' ? S.hs : S.ps,
        col = st === 'er' ? '#fff' : st === 'hl' ? HL_COLORS[S.hc] : PEN_COLORS[S.pc];
    fly.setAttribute('data-t', st);
    fly.innerHTML = [0, 1, 2].map(function (i) {
      var d = DOTS[st][i];
      return '<button data-s="' + i + '" class="' + (i === sel ? 'on' : '') + '" title="' + SIZE_NAMES[i] + '" aria-label="' + SIZE_NAMES[i] + '">' +
        '<i class="dot" style="width:' + d + 'px;height:' + d + 'px;background:' + col +
        (st === 'er' ? ';box-shadow:inset 0 0 0 1.5px #5f6368' : st === 'hl' ? ';box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)' : '') + '"></i></button>';
    }).join('');
  }
  function row(k, label, help) {
    return '<label class="row"><span><b>' + label + '</b>' + (help ? '<small>' + help + '</small>' : '') + '</span>' +
      '<input type="checkbox" data-k="' + k + '"' + (S[k] ? ' checked' : '') + '><i class="tg"></i></label>';
  }
  function buildCfg() {
    cfg.innerHTML = '<div class="ph">Ajustes do Caderno</div>' +
      row('auto', 'Apagar ao passar a questão') +
      row('back', 'Voltar ao lápis na questão nova') +
      row('pressure', 'Traço sensível à pressão') +
      row('whole', 'Borracha apaga o traço inteiro', 'Desligado: apaga só onde passar.') +
      row('finger', 'Dedo também escreve', 'Use se a caneta não estiver escrevendo. Role com 2 dedos.') +
      row('hover', 'Travar a página com a caneta perto', 'Use se a página rolar enquanto você escreve.') +
      '<div class="seg"><span>Barra</span><button data-a="side-left" class="' + (S.side === 'left' ? 'on' : '') + '">Esquerda</button>' +
      '<button data-a="side-right" class="' + (S.side === 'right' ? 'on' : '') + '">Direita</button></div>' +
      (AUTO ? '<div class="ver">Caderno TEC ' + VER + ' · liga sozinho nas questões do TEC</div>'
            : '<button class="off" data-a="off">Desligar o Caderno</button>' +
              '<div class="ver">Caderno TEC ' + VER + ' · toque no favorito de novo para ligar</div>');
  }
  bar.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-a]'), a, i, ct;
    if (!b) return;
    a = b.getAttribute('data-a');
    if (a === 't-pen') setTool('pen');
    else if (a === 't-hl') setTool('hl');
    else if (a === 't-er') {
      if (tool === 'er') { S.whole = !S.whole; save(); refresh(); toast(S.whole ? 'Borracha: apaga o traço inteiro' : 'Borracha: apaga só onde passar'); }
      else setTool('er');
    }
    else if (a === 't-hand') setTool('hand');
    else if (/^c\d$/.test(a)) { i = +a.charAt(1); ct = colorTool(); if (ct === 'hl') S.hc = i; else S.pc = i; save(); setTool(ct); }
    else if (a === 'size') togglePop(fly, b, buildFly);
    else if (a === 'undo') undo();
    else if (a === 'redo') redo();
    else if (a === 'clear') { if (clearLayer(sheetOn ? 'sheet' : 'page')) toast('Apagado — ↶ desfaz'); }
    else if (a === 'sheet') setSheet(!sheetOn);
    else if (a === 'next') goNext();
    else if (a === 'cfg') togglePop(cfg, b, buildCfg);
    else if (a === 'min') { S.min = true; save(); closePops(); placeBar(); }
  });
  fly.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-s]'), i, st;
    if (!b) return;
    i = +b.getAttribute('data-s'); st = fly.getAttribute('data-t');
    if (st === 'er') S.es = i; else if (st === 'hl') S.hs = i; else S.ps = i;
    save(); closePops();
    if (tool === 'hand') setTool(st); else refresh();
  });
  cfg.addEventListener('change', function (e) {
    var k = e.target.getAttribute && e.target.getAttribute('data-k');
    if (!k) return;
    S[k] = !!e.target.checked; save();
    if (k === 'hover' && !S.hover) hoverLock = false;
    setInput(); refresh();
    if (k === 'finger') toast(S.finger ? 'O dedo agora escreve. Role a página com 2 dedos.' : 'O dedo volta a usar o site');
  });
  cfg.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button[data-a]'), a;
    if (!b) return;
    a = b.getAttribute('data-a');
    if (a === 'off') { setActive(false); return; }
    S.side = a === 'side-left' ? 'left' : 'right'; save();
    placeBar(); buildCfg(); openPop(cfg, bar.querySelector('[data-a="cfg"]'));
  });
  fab.addEventListener('click', function () { S.min = false; save(); placeBar(); refresh(); });
  grip.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    try { grip.setPointerCapture(e.pointerId); } catch (err) {}
    var r = bar.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, moved = false;
    closePops();
    function mv(ev) {
      moved = true;
      bar.style.left = clamp(ev.clientX - dx, 0, vw - r.width) + 'px';
      bar.style.right = 'auto';
      bar.style.top = clamp(ev.clientY - dy, 0, vh - r.height) + 'px';
    }
    function up() {
      grip.removeEventListener('pointermove', mv);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      if (moved) {
        var rr = bar.getBoundingClientRect();
        S.side = rr.left + rr.width / 2 < vw / 2 ? 'left' : 'right';
        S.y = clamp((rr.top + rr.height / 2) / vh, 0, 1);
        save();
      }
      placeBar();
    }
    grip.addEventListener('pointermove', mv);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  });
  // O que acontece na barra não "vaza" para o site (ex.: o arrastar de questões do TEC).
  ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'dblclick', 'contextmenu'].forEach(function (t) {
    sh.addEventListener(t, function (e) { e.stopPropagation(); });
  });

  // ---------------------------------------------------------------- liga / desliga
  var L = [];
  function on(t, type, fn, opts) { t.addEventListener(type, fn, opts); L.push([t, type, fn, opts]); }
  var CAP = { capture: true, passive: false };
  on(W, 'pointerdown', onDown, CAP);
  on(W, 'pointermove', onMove, CAP);
  on(W, 'pointerup', onUp, CAP);
  on(W, 'pointercancel', onUp, CAP);
  on(W, 'touchstart', onTouch, CAP);
  on(W, 'touchmove', onTouch, CAP);
  on(W, 'touchend', onTouch, CAP);
  on(W, 'touchcancel', onTouch, CAP);
  on(W, 'click', onClick, true);
  on(W, 'contextmenu', onContext, true);
  on(W, 'dragstart', onSelect, true);
  on(D, 'selectstart', onSelect, true);
  on(D, 'scroll', onScroll, { capture: true, passive: true });
  on(W, 'resize', onResize, false);
  if (W.visualViewport) on(W.visualViewport, 'resize', onResize, false);
  on(W, 'popstate', schedQ, false);
  on(W, 'hashchange', schedQ, false);
  on(W, 'blur', function () { if (cur) finish(); }, false);
  on(inp, 'lostpointercapture', function (e) { if (cur && e.pointerId === cur.pid) finish(); }, false);
  var mo = new MutationObserver(schedQ);
  mo.observe(D.body, { childList: true, subtree: true, characterData: true });
  lastSig = readSig();

  function setActive(v, quiet) {
    active = v;
    if (!v) { if (cur) cancelStroke(); closePops(); fing = {}; panning = false; hoverLock = false; }
    hostUi.style.setProperty('display', v ? 'block' : 'none', 'important');
    hostHl.style.setProperty('display', v ? 'block' : 'none', 'important');
    setInput();
    if (v) { resize(); refresh(); if (!quiet) toast('Caderno ligado', 1100); else hint(); }
  }
  function hint() {
    if (!S.hint) { S.hint = true; save(); toast('Caneta escreve · dedo usa o site (rolar, marcar, passar)', 4200); }
  }
  function destroy() {
    if (cur) cancelStroke();
    mo.disconnect();
    L.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
    hostUi.remove(); hostHl.remove();
    try { delete W.__tecCaderno; } catch (e) { W.__tecCaderno = undefined; }
  }
  W.__tecCaderno = {
    version: VER,
    toggle: function () { setActive(!active); },
    destroy: destroy,
    clear: function () { clearLayer('all'); },
    _dbg: function () {
      return { active: active, tool: tool, strokes: strokes.length, page: strokes.filter(function (s) { return s.L === 'page'; }).length,
               sheet: sheetOn, undos: undos.length, redos: redos.length, input: inp.classList.contains('on'), sig: lastSig, S: S };
    }
  };

  resize();
  refresh();
  placeBar();
  if (AUTO) setActive(!!lastSig, true);
  else if (!S.hint) hint();
  else toast('Caderno ligado', 1100);
})();
