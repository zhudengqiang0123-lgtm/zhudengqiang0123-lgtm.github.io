// 分享链接（GitHub Pages 版）：链接始终拼 GitHub Pages 公开地址（绝不能用
// Muse 应用内部的 hatch-spaces:// 地址，也不用国内没 VPN 打不开的
// muse.ai 地址），微信里直接打开就是这棵树：
// 内置《祝你生日快乐》、照片挂在树上。两种生成方式，生成前在弹窗里说清楚：
// 1) 短链接（推荐）：照片上传到原项目的分享服务器，链接只带一个编号，
//    微信里好打开，24 张（最多 25 张）都能带过去，之后可在「管理分享」撤销。
// 2) 不上传：照片压缩后直接编码进链接，不经过服务器，但链接很长、画质压得更狠。
// 旧版 #t= 链接继续兼容打开。
(function () {
  'use strict';

  var MAX_LINK_LENGTH = 140000; // 不上传方式的链接上限，超过就明确提示，绝不静默丢照片
  var MAX_PHOTOS = 25;
  // 公开分享地址：部署在用户自己的 GitHub Pages 上，国内微信能直接打开、
  // 全屏。在 Muse 应用里打开时 location 是 hatch-spaces:// 内部地址，
  // 拼出来的链接微信打不开，所以分享链接和海报二维码一律以此为底。
  var PUBLIC_BASE = 'https://zhudengqiang0123-lgtm.github.io/';
  var SHARE_API = 'https://zpqbbawremufcxxszgde.supabase.co/functions/v1/tree-share';
  var SHARE_KEY = 'sb_publishable_TrHJT1OLWQ-mmoypikTASw_u9oHFaYi';
  var IDENTITY_KEY = 'galaxy_tree_share_identity';
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  var HEX64_RE = /^[a-f0-9]{64}$/;
  var DEFAULT_BLESSING = {
    to: 'TO: 司一凡',
    lines: ['24岁生日快乐！', '愿新的一岁，', '眼里有光，心里有梦，', '所愿皆所得，', '岁岁平安，万事顺意。'],
    sender: '',
    fireworkText: ''
  };

  // 旧版默认文案迁移：手机里存过的、或旧分享链接里带的旧默认祝福，
  // 打开/重新生成海报时一律换成司一凡的24岁生日版；用户自己改过的
  // 自定义祝福不动。旧字符串用转义写，避免页面源码再出现旧字样。
  var OLD_GREETING = '\u004d\u0065\u0072\u0072\u0079 \u0043\u0068\u0072\u0069\u0073\u0074\u006d\u0061\u0073';
  var OLD_BLESSING_LINES = ['\u5723\u8bde\u5feb\u4e50\uff01',
    '\u4f46\u613f\u8fd9\u4e2a\u51ac\u5929\uff0c\u7231\u4e0e\u597d\u8fd0\u540c\u5728\uff0c',
    '\u5728\u65e0\u6cd5\u9884\u6599\u7684\u672a\u6765\u91cc\uff0c',
    '\u6211\u4eec\u5e73\u5b89\u5c31\u597d\u3002',
    '\u795d\u7709\u76ee\u8212\u5c55\uff0c\u987a\u95ee\u51ac\u5b89\u3002'];
  var OLD_FIREWORK = '\u5723\u8bde\u5feb\u4e50';

  function normalizeGreeting(greeting) {
    var g = str(greeting, 80).trim();
    return (!g || g === OLD_GREETING) ? 'Happy Birthday' : g;
  }

  function isOldDefaultBlessing(lines) {
    return lines.length === OLD_BLESSING_LINES.length &&
      lines.every(function (l, i) { return l.trim() === OLD_BLESSING_LINES[i]; });
  }

  function b64UrlEncode(bytes) {
    var bin = '';
    var CHUNK = 0x8000;
    for (var i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function b64UrlDecode(text) {
    var b64 = text.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function dataUrlBytes(dataUrl) {
    var comma = dataUrl.indexOf(',');
    return b64UrlDecode(dataUrl.slice(comma + 1).replace(/\+/g, '-').replace(/\//g, '_'));
  }

  function str(v, max) {
    return typeof v === 'string' ? v.slice(0, max) : '';
  }

  function sanitizeBlessing(b) {
    b = b && typeof b === 'object' ? b : {};
    var lines = Array.isArray(b.lines)
      ? b.lines.filter(function (l) { return typeof l === 'string'; }).slice(0, 12)
          .map(function (l) { return l.slice(0, 80); })
      : [];
    var fireworkText = str(b.fireworkText, 24);
    if (fireworkText.trim() === OLD_FIREWORK) fireworkText = '生日快乐';
    if (lines.length && isOldDefaultBlessing(lines)) {
      return {
        to: DEFAULT_BLESSING.to,
        lines: DEFAULT_BLESSING.lines.slice(),
        sender: str(b.sender, 24),
        fireworkText: fireworkText
      };
    }
    return {
      to: str(b.to, 60),
      lines: lines.length ? lines : DEFAULT_BLESSING.lines.slice(),
      sender: str(b.sender, 24),
      fireworkText: fireworkText
    };
  }

  function payloadFromParts(greeting, blessing, themeId, sharer, photos) {
    var cleanBlessing = sanitizeBlessing(blessing);
    if (!cleanBlessing.sender && sharer) cleanBlessing.sender = sharer;
    return {
      greeting: normalizeGreeting(greeting),
      blessing: cleanBlessing,
      themeId: str(themeId, 40) || 'classicEmerald',
      sharer: str(sharer, 24),
      photos: photos.slice(0, MAX_PHOTOS)
    };
  }

  // 旧版 #t=：整个 JSON（含照片 data URL）再 base64 一层。
  function decodeV1(text) {
    var payload = JSON.parse(new TextDecoder().decode(b64UrlDecode(text)));
    if (!payload || payload.v !== 1) return null;
    var photos = (Array.isArray(payload.p) ? payload.p : [])
      .filter(function (p) {
        return typeof p === 'string' && p.indexOf('data:image/') === 0 && p.length < 400000;
      })
      .map(function (url, i) { return { id: 'shared-photo-' + (i + 1), url: url }; });
    return payloadFromParts(payload.g, payload.b, payload.t, str(payload.s, 24), photos);
  }

  // 新版不上传 #t2=：头部 JSON 与每张照片的原始字节各一段 base64url，
  // 只编码一层，比旧版短约四分之一。
  function decodeV2(text) {
    var parts = text.split('.');
    if (!parts.length) return null;
    var head = JSON.parse(new TextDecoder().decode(b64UrlDecode(parts[0])));
    if (!head || head.v !== 2) return null;
    var format = head.f === 'jpeg' ? 'jpeg' : 'webp';
    var photos = parts.slice(1)
      .filter(function (seg) { return /^[A-Za-z0-9_-]+$/.test(seg) && seg.length < 400000; })
      .map(function (seg, i) {
        var b64 = seg.replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        return { id: 'shared-photo-' + (i + 1), url: 'data:image/' + format + ';base64,' + b64 };
      });
    return payloadFromParts(head.g, head.b, head.t, str(head.s, 24), photos);
  }

  function decodeCloudSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return null;
    var photos = (Array.isArray(snapshot.photos) ? snapshot.photos : [])
      .filter(function (p) {
        return p && typeof p.url === 'string' && p.url.indexOf('https://') === 0;
      })
      .map(function (p, i) {
        return { id: str(p.id, 60) || ('shared-photo-' + (i + 1)), url: p.url };
      });
    return payloadFromParts(
      snapshot.greeting, snapshot.blessing, snapshot.themeId,
      snapshot.blessing && str(snapshot.blessing.sender, 24), photos);
  }

  // ---------- 云端分享接口（原项目分享服务器） ----------
  function shareApi(payload) {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 45000) : null;
    return fetch(SHARE_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SHARE_KEY },
      body: JSON.stringify(Object.assign({ protocolVersion: 1 }, payload)),
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok) throw new Error(body.error || '分享服务暂时不可用，请稍后重试');
        return body;
      });
    }).catch(function (err) {
      if (err && err.name === 'AbortError') throw new Error('分享请求超时，请重试');
      if (err instanceof TypeError) throw new Error('无法连接分享服务，请检查网络后重试');
      throw err;
    }).then(function (body) {
      if (timer) clearTimeout(timer);
      return body;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function randomHex64() {
    var bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  function newUuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    var bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    var hex = Array.from(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' +
      hex.slice(16, 20) + '-' + hex.slice(20);
  }

  function sha256Hex(bytes) {
    return crypto.subtle.digest('SHA-256', bytes).then(function (buf) {
      return Array.from(new Uint8Array(buf), function (b) {
        return b.toString(16).padStart(2, '0');
      }).join('');
    });
  }

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }

  function loadIdentity() {
    var saved = readJson(IDENTITY_KEY);
    if (saved && UUID_RE.test(saved.browserId || '') && HEX64_RE.test(saved.browserKey || '')) {
      return saved;
    }
    return null;
  }

  function ensureIdentity() {
    var identity = loadIdentity();
    if (identity) return identity;
    identity = { browserId: newUuid(), browserKey: randomHex64() };
    try {
      localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
    } catch (e) {
      throw new Error('浏览器无法保存分享凭证，请允许使用本地存储后重试');
    }
    return identity;
  }

  // ---------- 打开分享链接 ----------
  var sharedPayload = null;
  var cloudFetchStarted = false;

  function cloudCacheKey(shareId) { return 'galaxy_tree_cloud_share:' + shareId; }

  function showCloudOverlay(message, isError) {
    if (typeof document === 'undefined' || !document.body) return null;
    var old = document.getElementById('cloud-share-overlay');
    if (old) old.remove();
    var overlay = document.createElement('div');
    overlay.id = 'cloud-share-overlay';
    overlay.setAttribute('role', 'status');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;' +
      'flex-direction:column;align-items:center;justify-content:center;gap:16px;' +
      'background:#050308;color:#fff3da;font:15px/1.6 system-ui,-apple-system,"PingFang SC",sans-serif;' +
      'text-align:center;padding:24px';
    var text = document.createElement('div');
    text.textContent = message;
    overlay.appendChild(text);
    if (isError) {
      var row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center';
      var retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '重新打开';
      retry.className = 'tool-btn active';
      retry.addEventListener('click', function () {
        try { sessionStorage.removeItem(cloudCacheKey(overlay.dataset.shareId) + ':tried'); } catch (e) {}
        window.location.reload();
      });
      var dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.textContent = '先看生日惊喜';
      dismiss.className = 'tool-btn';
      dismiss.addEventListener('click', function () { overlay.remove(); });
      row.append(retry, dismiss);
      overlay.appendChild(row);
    }
    document.body.appendChild(overlay);
    return overlay;
  }

  // 云端照片先转成 data URL 再挂树：跨域图片直接做 WebGL 纹理时，
  // 只要图片服务器没给跨域头，照片在树上就是黑的/看不见；转成本地
  // 数据后纹理一定能显示。转失败才退回原地址。
  function photoToDataUrl(url) {
    if (url.indexOf('data:image/') === 0) return Promise.resolve(url);
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error('photo fetch failed');
      return res.blob();
    }).then(function (blob) {
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(reader.result); };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }).catch(function () { return url; });
  }

  // 把分享内容直接应用到已经打开的这棵树上，不刷新页面：
  // 公开链接的外壳和微信里，刷新后 #s= / ?s= 参数可能就丢了，
  // 一刷新接收方看到的就变成没有照片的默认树。
  function applySharedPayload(payload) {
    var tries = 0;
    return new Promise(function (resolve) {
      (function waitUi() {
        var ui = window.__treeUI;
        if (ui && ui.experience && ui.experience.photoWall) {
          resolve(ui);
        } else if (++tries > 150) {
          resolve(null);
        } else {
          setTimeout(waitUi, 100);
        }
      })();
    }).then(function (ui) {
      if (!ui) return false;
      var jobs = payload.photos.map(function (p) { return photoToDataUrl(p.url); });
      return Promise.all(jobs).then(function (urls) {
        ui.shared = true;
        ui.blessing = payload.blessing;
        ui.savedGreeting = payload.greeting;
        if (ui.greetingEl) ui.greetingEl.textContent = payload.greeting;
        document.body.classList.add('shared-mode');
        try {
          ui.experience.setTheme(payload.themeId);
          ui.applyThemeUI(ui.experience.themeId);
        } catch (e) { /* 主题应用失败不挡照片 */ }
        if (ui.btnBlessing) ui.btnBlessing.classList.add('hidden');
        var editActions = document.getElementById('photo-edit-actions');
        if (editActions) editActions.classList.add('hidden');
        var makeOwn = document.getElementById('make-own-tree');
        if (makeOwn) makeOwn.classList.remove('hidden');
        ui.experience.photoWall.clear();
        urls.forEach(function (url, i) {
          ui.experience.photoWall.addPhoto({
            id: payload.photos[i].id || ('shared-photo-' + (i + 1)),
            dataUrl: url
          });
        });
        ui.experience.photoWall.setVisible(true);
        if (ui.experience.setMode) ui.experience.setMode('TREE');
        ui.refreshPhotoUI();
        if (ui.syncModeUI) ui.syncModeUI();
        return true;
      });
    });
  }

  function openCloudShare(shareId) {
    if (cloudFetchStarted) return;
    cloudFetchStarted = true;
    var overlay = showCloudOverlay('正在打开司一凡的24岁，照片马上挂好...', false);
    shareApi({ action: 'read', shareId: shareId }).then(function (body) {
      var payload = decodeCloudSnapshot(body.snapshot);
      if (!payload) throw new Error('这份分享读不出来，可能已经失效');
      sharedPayload = payload;
      try {
        sessionStorage.setItem(cloudCacheKey(shareId), JSON.stringify(payload));
      } catch (e) { /* 缓存只是兜底，挂不上也不影响本次打开 */ }
      // 直接把照片挂到当前这棵树上，不刷新：刷新后分享参数可能被
      // 公开链接外壳或微信丢掉，接收方就会看到没有照片的默认树。
      return applySharedPayload(payload).then(function (applied) {
        if (overlay) overlay.remove();
        if (!applied) {
          var failed = showCloudOverlay('分享的照片没能挂上，请重新打开链接试试。', true);
          if (failed) failed.dataset.shareId = shareId;
        }
      });
    }).catch(function (err) {
      if (overlay) overlay.remove();
      var failed = showCloudOverlay(err.message || '分享的照片没能打开', true);
      if (failed) failed.dataset.shareId = shareId;
    });
  }

  // app.js 初始化时调用：链接里带分享参数就按分享内容打开这棵树。
  window.__parseSharedTree = function () {
    try {
      var hash = window.location.hash || '';
      // 短链接用 ?s=（公开链接外壳更容易把 # 后面的参数丢掉），
      // 旧的 #s= 链接也继续认。
      if (hash.indexOf('#t2=') !== 0 && hash.indexOf('#t=') !== 0 &&
          hash.indexOf('#s=') !== 0 && window.location.search) {
        var queryId = new URLSearchParams(window.location.search).get('s');
        if (queryId && UUID_RE.test(queryId)) hash = '#s=' + queryId;
      }
      if (hash.indexOf('#t2=') === 0) {
        sharedPayload = decodeV2(hash.slice(4));
      } else if (hash.indexOf('#t=') === 0) {
        sharedPayload = decodeV1(hash.slice(3));
      } else if (hash.indexOf('#s=') === 0) {
        var shareId = hash.slice(3);
        if (!UUID_RE.test(shareId)) return undefined;
        var cached = null;
        try { cached = JSON.parse(sessionStorage.getItem(cloudCacheKey(shareId)) || 'null'); } catch (e) {}
        if (cached && Array.isArray(cached.photos)) {
          sharedPayload = payloadFromParts(
            cached.greeting, cached.blessing, cached.themeId, cached.sharer,
            cached.photos.filter(function (p) {
              return p && typeof p.url === 'string' &&
                (p.url.indexOf('https://') === 0 || p.url.indexOf('data:image/') === 0);
            }).map(function (p, i) {
              return { id: str(p.id, 60) || ('shared-photo-' + (i + 1)), url: p.url };
            }));
          setTimeout(function () { applySharedPayload(sharedPayload); }, 0);
          return sharedPayload;
        }
        openCloudShare(shareId);
        return undefined;
      } else {
        return undefined;
      }
      return sharedPayload || undefined;
    } catch (e) {
      return undefined;
    }
  };

  if (typeof document === 'undefined') return;

  function currentState() {
    if (sharedPayload) {
      return {
        greeting: sharedPayload.greeting,
        blessing: sharedPayload.blessing,
        themeId: sharedPayload.themeId,
        sharer: sharedPayload.sharer
      };
    }
    var greetingEl = document.getElementById('greeting');
    var blessing = DEFAULT_BLESSING;
    try {
      var saved = JSON.parse(localStorage.getItem('galaxy_tree_blessing') || 'null');
      if (saved) blessing = sanitizeBlessing(saved);
    } catch (e) { /* 用默认祝福 */ }
    var activeDot = document.querySelector('.theme-dot.active');
    var sharer = '';
    try { sharer = localStorage.getItem('galaxy_tree_sharer_name') || ''; } catch (e) { /* 忽略 */ }
    return {
      greeting: normalizeGreeting(greetingEl && greetingEl.textContent),
      blessing: blessing,
      themeId: (activeDot && activeDot.dataset.themeId) || 'classicEmerald',
      sharer: sharer
    };
  }

  function currentPhotos() {
    var imgs = document.querySelectorAll('#photo-grid .photo-thumb-card img');
    var list = [];
    imgs.forEach(function (img) {
      if (img.src && (img.src.indexOf('data:image/') === 0 || img.src.indexOf('https://') === 0)) {
        list.push(img.src);
      }
    });
    return list;
  }

  // ---------- 照片压缩 ----------
  var webpSupported = null;

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      if (/^https?:\/\//i.test(src)) img.crossOrigin = 'anonymous';
      img.onerror = function () { reject(new Error('有一张照片读不出来，请换一张再试')); };
      img.onload = function () { resolve(img); };
      img.src = src;
    });
  }

  // square=true 时先居中裁成方形：树上挂件本来就是方形裁切显示，不损失画面。
  function encodePhoto(img, side, quality, format, square) {
    var srcW = img.naturalWidth || img.width;
    var srcH = img.naturalHeight || img.height;
    var crop = square ? Math.min(srcW, srcH) : 0;
    var outW, outH;
    if (square) {
      outW = outH = Math.max(1, Math.min(side, crop));
    } else {
      var scale = Math.min(1, side / Math.max(srcW, srcH, 1));
      outW = Math.max(1, Math.round(srcW * scale));
      outH = Math.max(1, Math.round(srcH * scale));
    }
    var canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    var ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法压缩照片');
    ctx.fillStyle = '#09070c';
    ctx.fillRect(0, 0, outW, outH);
    if (square) {
      ctx.drawImage(img, (srcW - crop) / 2, (srcH - crop) / 2, crop, crop, 0, 0, outW, outH);
    } else {
      ctx.drawImage(img, 0, 0, outW, outH);
    }
    if (format === 'webp') {
      if (webpSupported === null) {
        webpSupported = canvas.toDataURL('image/webp', 0.5).indexOf('data:image/webp') === 0;
      }
      if (webpSupported) return { dataUrl: canvas.toDataURL('image/webp', quality), format: 'webp' };
    }
    return { dataUrl: canvas.toDataURL('image/jpeg', quality), format: 'jpeg' };
  }

  function dataUrlByteLength(dataUrl) {
    var b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    var pad = b64.endsWith('==') ? 2 : (b64.endsWith('=') ? 1 : 0);
    return Math.floor(b64.length * 3 / 4) - pad;
  }

  // 短链接用：900px JPEG，单张控制在约 320KB 内，24 张画质都够点开放大看。
  function compressForCloud(src) {
    return loadImage(src).then(function (img) {
      var ladder = [[900, 0.72], [900, 0.6], [800, 0.55], [720, 0.5], [640, 0.45], [560, 0.4]];
      var last = null;
      for (var i = 0; i < ladder.length; i++) {
        last = encodePhoto(img, ladder[i][0], ladder[i][1], 'jpeg', false).dataUrl;
        if (dataUrlByteLength(last) <= 320 * 1024) break;
      }
      return last;
    });
  }

  // 分享链接的底址：已经在 GitHub Pages 页面上就用当前地址，
  // 否则（Muse 应用内部 hatch-spaces://、本地预览等）一律用
  // GitHub Pages 公开地址，绝不拼 muse.ai 或内部地址。
  function publicBase() {
    try {
      var loc = window.location;
      if (loc.protocol === 'https:' && /\.github\.io$/.test(loc.hostname)) {
        return loc.origin + loc.pathname;
      }
    } catch (e) { /* 用默认公开地址 */ }
    return PUBLIC_BASE;
  }

  function pageUrlWithHash(hash) {
    return publicBase() + '#' + hash;
  }

  // ---------- 短链接：上传到分享服务器 ----------
  function makeCloudLink(state, sharer, selected, onProgress) {
    if (!window.crypto || !crypto.subtle) {
      return Promise.reject(new Error('当前浏览器不支持短链接分享，请改用「不上传」方式'));
    }
    var blessing = sanitizeBlessing(state.blessing);
    if (sharer) blessing.sender = sharer;
    var manifest = {
      greeting: state.greeting,
      blessing: blessing,
      themeId: state.themeId,
      photos: [],
      files: []
    };
    var unique = new Map();
    var chain = Promise.resolve();
    selected.forEach(function (src, index) {
      chain = chain.then(function () {
        onProgress('正在整理照片 ' + (index + 1) + ' / ' + selected.length + '…');
        return compressForCloud(src).then(function (dataUrl) {
          var bytes = dataUrlBytes(dataUrl);
          return sha256Hex(bytes).then(function (hash) {
            var entry = unique.get(hash);
            if (!entry) {
              entry = {
                file: { fileId: 'photo-' + (unique.size + 1), bytes: bytes.length, sha256: hash },
                dataUrl: dataUrl
              };
              unique.set(hash, entry);
              manifest.files.push(entry.file);
            }
            manifest.photos.push({ fileId: entry.file.fileId });
          });
        });
      });
    });
    return chain.then(function () {
      var identity = ensureIdentity();
      return sha256Hex(new TextEncoder().encode(JSON.stringify(manifest))).then(function (manifestHash) {
        var pendingKey = 'galaxy_tree_share_pending:' + identity.browserId + ':' + manifestHash;
        var pending = readJson(pendingKey);
        if (!pending || !UUID_RE.test(pending.shareId || '') ||
            !HEX64_RE.test(pending.managementKey || '')) {
          pending = { shareId: newUuid(), managementKey: randomHex64() };
          try { localStorage.setItem(pendingKey, JSON.stringify(pending)); } catch (e) { /* 忽略 */ }
        }
        var session = Object.assign({}, identity, pending);
        onProgress('正在检查云端空间…');
        return shareApi(Object.assign({ action: 'begin', manifest: manifest }, session))
          .then(function (beginBody) {
            var uploaded = new Set(beginBody.uploadedIds || []);
            var uploadChain = Promise.resolve();
            unique.forEach(function (entry) {
              uploadChain = uploadChain.then(function () {
                if (uploaded.has(entry.file.fileId)) return;
                onProgress('正在上传照片 ' + (uploaded.size + 1) + ' / ' + unique.size + '…');
                return shareApi(Object.assign(
                  { action: 'upload', fileId: entry.file.fileId, dataUrl: entry.dataUrl }, session)
                ).then(function () { uploaded.add(entry.file.fileId); });
              });
            });
            return uploadChain;
          })
          .then(function () {
            onProgress('正在发布生日惊喜…');
            return shareApi(Object.assign({ action: 'finish' }, session));
          })
          .then(function (finishBody) {
            try { localStorage.removeItem(pendingKey); } catch (e) { /* 忽略 */ }
            return publicBase() + '?s=' + (finishBody.shareId || pending.shareId);
          })
          .catch(function (err) {
            if (err.message === '上传会话已关闭' || err.message === '此分享链接已失效，请重新分享') {
              try { localStorage.removeItem(pendingKey); } catch (e) { /* 忽略 */ }
            }
            throw err;
          });
      });
    });
  }

  // ---------- 不上传：照片编码进链接 ----------
  // 按张数算每张的字节预算，逐档压小直到装得下，24 张也能全带上。
  function makeInlineLink(state, sharer, selected, onProgress) {
    var blessing = sanitizeBlessing(state.blessing);
    var head = { v: 2, g: state.greeting, b: blessing, t: state.themeId, s: sharer, f: 'webp' };
    var headSegment = b64UrlEncode(new TextEncoder().encode(JSON.stringify(head)));
    var baseLength = pageUrlWithHash('t2=').length + headSegment.length + selected.length;
    var perPhotoChars = selected.length
      ? Math.max(800, Math.floor((MAX_LINK_LENGTH - baseLength) / selected.length))
      : 0;
    var byteBudget = Math.floor(perPhotoChars * 3 / 4);
    var ladder = [
      [720, 0.72], [640, 0.68], [560, 0.64], [512, 0.6], [448, 0.57], [384, 0.54],
      [320, 0.5], [288, 0.47], [256, 0.44], [224, 0.42], [192, 0.4], [160, 0.36],
      [144, 0.33], [128, 0.3], [112, 0.28]
    ];
    var startAt = byteBudget >= 30000 ? 0
      : byteBudget >= 20000 ? 2
      : byteBudget >= 13000 ? 4
      : byteBudget >= 9000 ? 5
      : byteBudget >= 6500 ? 6
      : byteBudget >= 5000 ? 7
      : byteBudget >= 3800 ? 8
      : 9;
    var segments = [];
    var format = 'webp';
    var chain = Promise.resolve();
    selected.forEach(function (src, index) {
      chain = chain.then(function () {
        onProgress('正在把照片装进链接 ' + (index + 1) + ' / ' + selected.length + '…');
        return loadImage(src).then(function (img) {
          var encoded = null;
          for (var i = startAt; i < ladder.length; i++) {
            encoded = encodePhoto(img, ladder[i][0], ladder[i][1], 'webp', true);
            if (dataUrlByteLength(encoded.dataUrl) <= byteBudget) break;
          }
          format = encoded.format;
          segments.push(b64UrlEncode(dataUrlBytes(encoded.dataUrl)));
        });
      });
    });
    return chain.then(function () {
      head.f = format;
      headSegment = b64UrlEncode(new TextEncoder().encode(JSON.stringify(head)));
      var link = pageUrlWithHash('t2=' + [headSegment].concat(segments).join('.'));
      if (link.length > MAX_LINK_LENGTH) {
        var perPhoto = selected.length ? link.length / selected.length : link.length;
        var fit = Math.max(0, Math.floor(MAX_LINK_LENGTH / perPhoto));
        throw new Error(
          '选了 ' + selected.length + ' 张照片，不上传的链接装不下。' +
          '请减少到 ' + fit + ' 张以内，或改用短链接（照片上传分享服务器）。不会偷偷丢照片。'
        );
      }
      return link;
    });
  }

  // ---------- 分享弹窗 ----------
  function el(tag, text, className) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  var dialog = document.getElementById('tree-share-dialog');
  var title = document.getElementById('tree-share-title');
  var content = document.getElementById('tree-share-content');
  var status = document.getElementById('tree-share-status');
  if (!dialog || !content) return;

  // ---------- 分享海报（第一版样式） ----------
  // 深色底、金边圆角框，上半部星河生日树 + 祝福语，下半部左下白色
  // 二维码、右侧金色「微信扫码」。二维码编码的就是公开 https 分享
  // 链接（生日歌 + 照片挂树版本），扫码打开同一棵树。链接太长
  // （不上传方式）时返回 null，由调用方提示改用短链接出海报。
  var THEME_NAMES = {
    classicEmerald: '经典绿金', pinkGold: '粉金星河',
    auroraIce: '冰蓝极光', violetNebula: '紫罗兰星云'
  };
  var THEME_PALETTES = {
    classicEmerald: { bg: '#0b2015', dots: ['#c9f7d8', '#7ee2a8', '#eafff1', '#f8d47b', '#fff3da', '#ffb7a5'] },
    pinkGold: { bg: '#22101c', dots: ['#ffd7ec', '#ff9ecb', '#fff0f7', '#f8d47b', '#ffe9bb', '#ffb7a5'] },
    auroraIce: { bg: '#0a1a26', dots: ['#c9f2ff', '#7fd4ff', '#eaffff', '#a8ffd8', '#f8d47b', '#fff3da'] },
    violetNebula: { bg: '#180f2b', dots: ['#e3d0ff', '#b48cff', '#f3eaff', '#ff9ecb', '#f8d47b', '#fff3da'] }
  };

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function seededRand(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function fitText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    var out = text;
    while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
      out = out.slice(0, -1);
    }
    return out + '…';
  }

  function drawPosterTree(ctx, cx, top, bottom, palette, rand) {
    var i, t, x, y, halfW, u;
    // 背景星点
    for (i = 0; i < 300; i++) {
      ctx.globalAlpha = 0.12 + rand() * 0.55;
      ctx.fillStyle = rand() < 0.3 ? '#f8d47b' : '#fff6e8';
      ctx.beginPath();
      ctx.arc(84 + rand() * 912, 84 + rand() * 856, 0.7 + rand() * 1.7, 0, 6.2832);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    // 粒子树身：分层锥形，边缘带波浪，越往下越宽
    for (i = 0; i < 5600; i++) {
      t = Math.pow(rand(), 0.82);
      y = top + t * (bottom - top);
      halfW = (24 + 338 * Math.pow(t, 1.12)) * (0.93 + 0.1 * Math.sin(t * 24));
      u = rand() * 2 - 1;
      x = cx + (u < 0 ? -1 : 1) * Math.pow(Math.abs(u), 0.72) * halfW;
      var band = 0.5 + 0.5 * Math.sin(t * 46 + Math.abs(u) * 2.2);
      ctx.globalAlpha = 0.16 + 0.62 * band * (0.35 + rand() * 0.65);
      ctx.fillStyle = palette.dots[Math.floor(rand() * palette.dots.length)];
      ctx.beginPath();
      ctx.arc(x, y, 0.8 + rand() * 1.9 + t * 0.9, 0, 6.2832);
      ctx.fill();
    }
    // 金色光带：一层层垂下来的弧线
    ctx.fillStyle = '#ffd98a';
    for (var tier = 0; tier < 7; tier++) {
      var tt = 0.14 + tier * 0.125;
      var y0 = top + tt * (bottom - top);
      var w0 = (24 + 338 * Math.pow(tt, 1.12)) * 0.96;
      for (i = 0; i <= 90; i++) {
        var f = i / 90;
        ctx.globalAlpha = 0.25 + rand() * 0.6;
        ctx.beginPath();
        ctx.arc(cx - w0 + f * w0 * 2, y0 + Math.sin(f * Math.PI) * 30 + (rand() - 0.5) * 5,
          1 + rand() * 1.6, 0, 6.2832);
        ctx.fill();
      }
    }
    // 发光彩球
    for (i = 0; i < 110; i++) {
      t = Math.pow(rand(), 0.8);
      y = top + 24 + t * (bottom - top - 40);
      halfW = (24 + 330 * Math.pow(t, 1.12)) * 0.92;
      u = rand() * 2 - 1;
      x = cx + u * halfW;
      var r = 3 + rand() * 6;
      var color = palette.dots[Math.floor(rand() * palette.dots.length)];
      var grad = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
      grad.addColorStop(0, color);
      grad.addColorStop(0.35, color + 'aa');
      grad.addColorStop(1, color + '00');
      ctx.globalAlpha = 0.35 + rand() * 0.45;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.4, 0, 6.2832);
      ctx.fill();
    }
    // 树下星光地面
    for (i = 0; i < 700; i++) {
      u = rand() * 2 - 1;
      x = cx + u * 430;
      y = bottom + 6 + Math.pow(rand(), 1.6) * 34;
      ctx.globalAlpha = (1 - Math.abs(u)) * (0.15 + rand() * 0.6);
      ctx.fillStyle = rand() < 0.45 ? '#f8d47b' : palette.dots[1];
      ctx.beginPath();
      ctx.arc(x, y, 0.7 + rand() * 1.8, 0, 6.2832);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // 星光
    ctx.strokeStyle = 'rgba(255,250,238,0.55)';
    ctx.lineCap = 'round';
    var flakes = [[196, 470, 20], [884, 430, 24], [252, 690, 15], [848, 700, 17], [150, 850, 13], [930, 860, 14]];
    flakes.forEach(function (flake) {
      ctx.lineWidth = 2.2;
      for (var arm = 0; arm < 6; arm++) {
        var ang = arm * Math.PI / 3;
        var ex = flake[0] + Math.cos(ang) * flake[2];
        var ey = flake[1] + Math.sin(ang) * flake[2];
        ctx.beginPath();
        ctx.moveTo(flake[0], flake[1]);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        [0.55, 0.8].forEach(function (k) {
          var bx = flake[0] + Math.cos(ang) * flake[2] * k;
          var by = flake[1] + Math.sin(ang) * flake[2] * k;
          [-0.7, 0.7].forEach(function (off) {
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(ang + off) * flake[2] * 0.32,
              by + Math.sin(ang + off) * flake[2] * 0.32);
            ctx.stroke();
          });
        });
      }
    });
    // 树顶星光
    var starGrad = ctx.createRadialGradient(cx, top - 16, 0, cx, top - 16, 86);
    starGrad.addColorStop(0, 'rgba(255,240,200,0.95)');
    starGrad.addColorStop(0.25, 'rgba(248,212,123,0.45)');
    starGrad.addColorStop(1, 'rgba(248,212,123,0)');
    ctx.fillStyle = starGrad;
    ctx.beginPath();
    ctx.arc(cx, top - 16, 86, 0, 6.2832);
    ctx.fill();
    ctx.fillStyle = '#fff3da';
    ctx.beginPath();
    ctx.moveTo(cx, top - 52);
    ctx.quadraticCurveTo(cx + 7, top - 23, cx + 38, top - 16);
    ctx.quadraticCurveTo(cx + 7, top - 9, cx, top + 20);
    ctx.quadraticCurveTo(cx - 7, top - 9, cx - 38, top - 16);
    ctx.quadraticCurveTo(cx - 7, top - 23, cx, top - 52);
    ctx.fill();
  }

  function makePoster(link, info) {
    if (!window.qrcode || link.length > 1200) return null;
    var qr;
    try {
      qr = window.qrcode(0, 'M');
      qr.addData(link);
      qr.make();
    } catch (e) {
      return null;
    }
    info = info || {};
    var palette = THEME_PALETTES[info.themeId] || THEME_PALETTES.classicEmerald;
    var themeName = THEME_NAMES[info.themeId] || '经典绿金';
    var recipient = String(info.recipient || '').replace(/^TO\s*[:：]\s*/i, '').trim() || '司一凡';
    var greeting = normalizeGreeting(info.greeting);
    var sharer = String(info.sharer || '').trim();
    var photoCount = info.photoCount || 0;

    var W = 1080, H = 1440;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var rand = seededRand(20261225);

    var bg = ctx.createRadialGradient(W / 2, 560, 80, W / 2, 720, 980);
    bg.addColorStop(0, '#171021');
    bg.addColorStop(0.55, '#0a0612');
    bg.addColorStop(1, '#030204');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 上半部树图面板
    var panelGrad = ctx.createRadialGradient(W / 2, 620, 60, W / 2, 620, 760);
    panelGrad.addColorStop(0, palette.bg);
    panelGrad.addColorStop(1, '#04060a');
    roundRectPath(ctx, 64, 64, W - 128, 900, 30);
    ctx.fillStyle = panelGrad;
    ctx.fill();
    ctx.save();
    roundRectPath(ctx, 64, 64, W - 128, 900, 30);
    ctx.clip();
    drawPosterTree(ctx, W / 2, 336, 912, palette, rand);
    ctx.restore();
    roundRectPath(ctx, 64, 64, W - 128, 900, 30);
    ctx.strokeStyle = 'rgba(248,212,123,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 面板顶部文字
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(248,212,123,0.9)';
    ctx.font = '600 25px system-ui,-apple-system,"PingFang SC",sans-serif';
    try { ctx.letterSpacing = '6px'; } catch (e) { /* 旧浏览器忽略 */ }
    ctx.fillText('✦ HAPPY 24TH BIRTHDAY ✦', W / 2, 130);
    try { ctx.letterSpacing = '0px'; } catch (e) { /* 忽略 */ }
    var greetingSize = 96;
    ctx.font = 'italic ' + greetingSize + 'px "Great Vibes","Snell Roundhand","Apple Chancery",cursive';
    while (ctx.measureText(greeting).width > 880 && greetingSize > 44) {
      greetingSize -= 6;
      ctx.font = 'italic ' + greetingSize + 'px "Great Vibes","Snell Roundhand","Apple Chancery",cursive';
    }
    ctx.shadowColor = 'rgba(246,211,123,0.85)';
    ctx.shadowBlur = 26;
    ctx.fillStyle = '#fdf2d6';
    ctx.fillText(greeting, W / 2, 222);
    ctx.shadowBlur = 12;
    ctx.font = '46px "Long Cang","STKaiti","Kaiti SC",serif';
    ctx.fillText(fitText(ctx, recipient, 840), W / 2, 286);
    ctx.shadowBlur = 0;

    // 下半部左下：白色二维码
    var qrBox = 296, qrX = 76, qrY = 992;
    roundRectPath(ctx, qrX, qrY, qrBox, qrBox, 24);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    var count = qr.getModuleCount();
    var quiet = 4;
    var cells = count + quiet * 2;
    var qrInner = qrBox - 36;
    var cell = qrInner / cells;
    ctx.fillStyle = '#111111';
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          ctx.fillRect(
            Math.round(qrX + 18 + (c + quiet) * cell),
            Math.round(qrY + 18 + (r + quiet) * cell),
            Math.ceil(cell), Math.ceil(cell));
        }
      }
    }

    // 下半部右侧文字
    ctx.textAlign = 'left';
    var textX = qrX + qrBox + 44;
    var textW = W - 76 - textX;
    ctx.fillStyle = '#f3c96b';
    ctx.font = '700 56px system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText('微信扫码', textX, qrY + 76);
    ctx.fillStyle = '#fff6e8';
    ctx.font = '500 38px system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(fitText(ctx,
      sharer ? '查收「' + sharer + '」送的生日惊喜' : '查收这份生日惊喜', textW), textX, qrY + 146);
    ctx.fillStyle = 'rgba(255,240,214,0.72)';
    ctx.font = '28px system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(fitText(ctx, '旋转赏树 · 星云看照片 · 读生日祝福', textW), textX, qrY + 206);
    ctx.fillStyle = 'rgba(255,240,214,0.52)';
    ctx.font = '26px system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(fitText(ctx,
      themeName + (photoCount ? ' · 共 ' + photoCount + ' 张星河照片' : ''), textW),
      textX, qrY + 254);

    // 署名小字
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,235,200,0.42)';
    ctx.font = '21px system-ui,-apple-system,"PingFang SC",sans-serif';
    ctx.fillText('开源项目 zwxll/galaxy-christmas-tree · 作者抖音 Vvxxx1223', W / 2, H - 62);

    // 双层金边圆角框
    roundRectPath(ctx, 26, 26, W - 52, H - 52, 40);
    ctx.strokeStyle = 'rgba(248,212,123,0.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    roundRectPath(ctx, 42, 42, W - 84, H - 84, 32);
    ctx.strokeStyle = 'rgba(248,212,123,0.26)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    return { canvas: canvas, dataUrl: canvas.toDataURL('image/png') };
  }

  function posterInfo(state, sharer, photoCount) {
    return {
      greeting: state.greeting,
      recipient: state.blessing && state.blessing.to,
      sharer: sharer || (state.blessing && state.blessing.sender) || '',
      themeId: state.themeId,
      photoCount: photoCount
    };
  }

  function posterFile(poster) {
    var b64 = poster.dataUrl.slice(poster.dataUrl.indexOf(',') + 1);
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], '生日惊喜分享海报.png', { type: 'image/png' });
  }

  // 保存到相册：优先系统分享存图（iOS/微信里选「存储图像」），
  // 不支持时下载图片，再不行就提示长按海报保存。
  function savePoster(poster) {
    var file = null;
    try { file = posterFile(poster); } catch (e) { /* 走下载 */ }
    if (file && navigator.share && navigator.canShare &&
        navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: '生日惊喜分享海报' }).then(function () {
        status.textContent = '在系统弹窗里选「存储图像」就能存到相册，发给对方扫码打开';
      }).catch(function (e) {
        if (!e || e.name !== 'AbortError') downloadPoster(poster);
        else status.textContent = '也可以长按海报图片，保存为照片';
      });
      return;
    }
    downloadPoster(poster);
  }

  function downloadPoster(poster) {
    var a = document.createElement('a');
    a.href = poster.dataUrl;
    a.download = '生日惊喜分享海报.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
    status.textContent = '海报图片已保存；如果没存上，长按海报图片保存为照片';
  }

  // 管理分享里展开的海报卡片
  function makePosterCard(link, info) {
    var poster = makePoster(link, info);
    if (!poster) return null;
    var card = el('div', '', 'my-qr-card');
    var img = el('img', '', 'my-poster-img');
    img.src = poster.dataUrl;
    img.alt = '生日惊喜分享海报，微信扫码打开这份惊喜';
    var saveBtn = el('button', '保存到相册', 'tool-btn active');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', function () { savePoster(poster); });
    card.append(img, saveBtn);
    return card;
  }

  function openDialog(text) {
    title.textContent = text;
    content.replaceChildren();
    status.textContent = '';
    if (!dialog.open) dialog.showModal();
  }

  function showShareForm() {
    var state = currentState();
    var photos = currentPhotos();
    openDialog('分享生日惊喜');

    var tip = el('p',
      '生成的链接打开就是这份生日惊喜：生日歌、挂在树上的照片、祝福和主题都一起带过去，最多 25 张照片全挂上。' +
      '「短链接」把照片上传到原项目的分享服务器，生成公开 https 链接和分享海报，可保存海报到相册发微信扫码，拿到链接的人都能看，之后可在「管理分享」里撤销；' +
      '「不上传」把照片直接带在链接里，不经过服务器，但链接很长、做不了海报二维码、照片压得更小。' +
      '如果对方在微信里打不开，让他点右上角「…」选「在浏览器打开」。',
      'photo-modal-tip');

    var sharerField = el('label', '', 'blessing-field');
    sharerField.appendChild(el('span', '分享者署名（选填）'));
    var sharerInput = el('input', '', 'blessing-input');
    sharerInput.type = 'text';
    sharerInput.maxLength = 24;
    sharerInput.placeholder = '例如：你的名字';
    sharerInput.value = state.sharer || '';
    sharerField.appendChild(sharerInput);

    var grid = el('div', '', 'photo-grid my-share-grid');
    var checks = photos.map(function (src, i) {
      var card = el('label', '', 'photo-thumb-card');
      var img = el('img');
      img.src = src;
      img.alt = '';
      img.loading = 'lazy';
      var check = el('input');
      check.type = 'checkbox';
      check.checked = true;
      check.setAttribute('aria-label', '带上第 ' + (i + 1) + ' 张照片');
      card.append(img, check);
      grid.appendChild(card);
      return check;
    });

    var actions = el('div', '', 'photo-modal-actions');
    var cloudBtn = el('button', '生成短链接（推荐）', 'tool-btn active');
    cloudBtn.type = 'button';
    var inlineBtn = el('button', '不上传，照片带在链接里', 'tool-btn');
    inlineBtn.type = 'button';
    actions.append(cloudBtn, inlineBtn);

    var syncStatus = function () {
      var n = checks.filter(function (c) { return c.checked; }).length;
      status.textContent = photos.length
        ? '已选 ' + n + ' 张照片 · 不想带过去的取消勾选'
        : '当前没有照片 · 将分享生日惊喜、祝福和生日歌';
    };
    grid.addEventListener('change', syncStatus);

    var generate = function (mode) {
      var selected = photos.filter(function (_, i) { return checks[i].checked; });
      if (selected.length > MAX_PHOTOS) {
        status.textContent = '最多带 ' + MAX_PHOTOS + ' 张照片，请取消勾选几张再生成，不会偷偷丢照片。';
        return;
      }
      var sharer = sharerInput.value.trim();
      try { localStorage.setItem('galaxy_tree_sharer_name', sharer); } catch (e) { /* 忽略 */ }
      cloudBtn.disabled = true;
      inlineBtn.disabled = true;
      var onProgress = function (text) { status.textContent = text; };
      var job = mode === 'cloud'
        ? makeCloudLink(state, sharer, selected, onProgress)
        : makeInlineLink(state, sharer, selected, onProgress);
      job.then(function (link) {
        showLink(link, selected.length, mode, state, sharer);
      }).catch(function (err) {
        cloudBtn.disabled = false;
        inlineBtn.disabled = false;
        status.textContent = err.message +
          (mode === 'cloud' ? ' 也可以改用「不上传，照片带在链接里」。' : '');
      });
    };
    cloudBtn.addEventListener('click', function () { generate('cloud'); });
    inlineBtn.addEventListener('click', function () { generate('inline'); });

    content.append(tip, sharerField);
    if (photos.length) content.appendChild(grid);
    content.appendChild(actions);
    syncStatus();
  }

  function showLink(link, photoCount, mode, state, sharer) {
    var poster = makePoster(link, posterInfo(state, sharer, photoCount));
    openDialog(poster ? '生日惊喜分享海报' : '分享链接已生成');

    var tipText;
    if (poster) {
      tipText = '点击「保存到相册」后在系统弹窗中选择「存储图像」，或长按海报保存为照片。' +
        '对方微信扫码打开就是这份生日惊喜' +
        (photoCount ? '，' + photoCount + ' 张照片全挂在树上' : '') +
        '，点一下页面就放《祝你生日快乐》。';
    } else if (link.length > 1200) {
      tipText = '这条链接把照片带在里面、没有上传，但很长（约 ' +
        Math.round(link.length / 1000) + ' 千字），太长做不了海报二维码，微信里也可能点不开；' +
        '想要分享海报请改用「生成短链接」。';
    } else {
      tipText = '把链接发给对方，打开就是这份生日惊喜' +
        (photoCount ? '，' + photoCount + ' 张照片全挂在树上' : '') +
        '，点一下页面就放《祝你生日快乐》。';
    }
    if (mode === 'cloud') {
      tipText += '不想让对方看了，在「管理分享」里撤销即可。';
    }
    tipText += '如果在微信里打不开，点右上角「…」选「在浏览器打开」，或复制链接到浏览器打开。';
    var tip = el('p', tipText, 'photo-modal-tip');
    content.appendChild(tip);

    if (poster) {
      var img = el('img', '', 'my-poster-img');
      img.src = poster.dataUrl;
      img.alt = '生日惊喜分享海报，微信扫码打开这份惊喜';
      content.appendChild(img);
    }

    var input = el('input', '', 'blessing-input my-share-link');
    input.readOnly = true;
    input.value = link;
    input.setAttribute('aria-label', '分享链接');
    input.addEventListener('focus', function () { input.select(); });
    content.appendChild(input);

    var actions = el('div', '', 'my-poster-actions');
    if (poster) {
      var saveBtn = el('button', '保存到相册', 'tool-btn active');
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', function () { savePoster(poster); });
      actions.appendChild(saveBtn);
    }
    var shareBtn = el('button', '系统分享', poster ? 'tool-btn' : 'tool-btn active');
    shareBtn.type = 'button';
    shareBtn.addEventListener('click', function () {
      var data = { title: '祝司一凡24岁生日快乐', text: '送你一份生日惊喜，点开看看', url: link };
      if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
        navigator.share(data).then(function () {
          status.textContent = '已打开系统分享';
        }).catch(function (e) {
          if (e && e.name !== 'AbortError') copyLink();
        });
      } else {
        copyLink();
      }
    });
    var copyBtn = el('button', '复制链接', 'tool-btn');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', copyLink);
    var openBtn = el('a', '打开分享', 'tool-btn');
    openBtn.href = link;
    openBtn.target = '_blank';
    openBtn.rel = 'noopener';
    actions.append(shareBtn, copyBtn, openBtn);
    content.appendChild(actions);
    status.textContent = '';

    function copyLink() {
      var done = function () { status.textContent = '链接已复制，发给对方就行'; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(done).catch(function () {
          input.focus();
          status.textContent = '请长按选中链接手动复制';
        });
      } else {
        input.focus();
        input.select();
        status.textContent = '请长按选中链接手动复制';
      }
    }
  }

  function showManage() {
    openDialog('管理分享');
    var identity = loadIdentity();
    if (!identity) {
      content.appendChild(el('p',
        '这个浏览器还没有生成过短链接分享，没有可管理的记录。' +
        '「不上传」方式生成的链接没有存在服务器上，不想让别人看就不要再转发那条链接。',
        'photo-modal-tip'));
      return;
    }
    status.textContent = '正在读取分享记录…';
    shareApi(Object.assign({ action: 'list' }, identity)).then(function (body) {
      status.textContent = '';
      var shares = Array.isArray(body.shares) ? body.shares : [];
      if (!shares.length) {
        content.appendChild(el('p', '这个浏览器没有可管理的分享。', 'photo-modal-tip'));
        return;
      }
      shares.forEach(function (share) {
        var row = el('section', '', 'tree-share-history-row');
        var when = share.updatedAt ? new Date(share.updatedAt).toLocaleString() : '';
        row.appendChild(el('strong', share.greeting || '生日惊喜分享'));
        row.appendChild(el('p',
          (share.kind === 'published' ? '已发布' : '上传草稿') + ' · ' +
          (share.photoCount || 0) + ' 张照片' + (when ? ' · ' + when : ''),
          'photo-modal-tip'));
        var rowActions = el('div', '', 'photo-modal-actions');
        if (share.kind === 'published' && UUID_RE.test(share.shareId || '')) {
          var copyBtn = el('button', '复制链接', 'tool-btn');
          copyBtn.type = 'button';
          copyBtn.addEventListener('click', function () {
            var link = publicBase() + '?s=' + share.shareId;
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(link).then(function () {
                status.textContent = '链接已复制，发给对方就行';
              }).catch(function () { status.textContent = link; });
            } else {
              status.textContent = link;
            }
          });
          rowActions.appendChild(copyBtn);
          var qrBtn = el('button', '分享海报', 'tool-btn');
          qrBtn.type = 'button';
          qrBtn.setAttribute('aria-expanded', 'false');
          var qrSlot = el('div');
          qrBtn.addEventListener('click', function () {
            if (qrSlot.firstChild) {
              qrSlot.replaceChildren();
              qrBtn.setAttribute('aria-expanded', 'false');
              return;
            }
            var card = makePosterCard(publicBase() + '?s=' + share.shareId, posterInfo(currentState(), '', share.photoCount || 0));
            if (card) {
              qrSlot.appendChild(card);
              qrBtn.setAttribute('aria-expanded', 'true');
            } else {
              status.textContent = '海报生成失败，请复制链接发送';
            }
          });
          rowActions.appendChild(qrBtn);
          row.dataset.qrSlot = '1';
          row._qrSlot = qrSlot;
        }
        var revokeBtn = el('button',
          share.kind === 'published' ? '撤销分享' : '删除草稿', 'tool-btn');
        revokeBtn.type = 'button';
        var armed = false;
        revokeBtn.addEventListener('click', function () {
          if (!armed) {
            armed = true;
            revokeBtn.textContent = '确认撤销？原链接将失效';
            return;
          }
          revokeBtn.disabled = true;
          shareApi(Object.assign(
            { action: 'revoke', shareId: share.shareId }, identity)
          ).then(function () {
            row.remove();
            status.textContent = '已撤销，对方再打开那条链接就看不到了';
          }).catch(function (err) {
            revokeBtn.disabled = false;
            status.textContent = err.message;
          });
        });
        rowActions.appendChild(revokeBtn);
        row.appendChild(rowActions);
        if (row._qrSlot) row.appendChild(row._qrSlot);
        content.appendChild(row);
      });
      content.appendChild(el('p',
        '「不上传」方式生成的链接没有存在服务器上，无法撤销，不想让别人看就不要再转发。',
        'photo-modal-tip'));
    }).catch(function (err) {
      status.textContent = err.message;
    });
  }

  // 抢在原版分享逻辑之前接管三个分享入口，链接始终指向当前页面。
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('#btn-share-main, #btn-tree-share')) {
      e.preventDefault();
      e.stopPropagation();
      // 等本地存的照片读完再打开表单，避免照片还没挂上就生成了
      // 没有照片的分享（对方打开树上就没照片）。
      var ui = window.__treeUI;
      if (ui && ui.storedPhotosReady && !ui.shared) {
        Promise.race([
          ui.storedPhotosReady,
          new Promise(function (resolve) { setTimeout(resolve, 4000); })
        ]).then(showShareForm, showShareForm);
      } else {
        showShareForm();
      }
    } else if (e.target.closest('#btn-tree-share-manage')) {
      e.preventDefault();
      e.stopPropagation();
      showManage();
    } else if (e.target.closest('#make-own-tree')) {
      // 原版把这个按钮指向当前内部地址，接收方点了打不开，改走公开地址。
      e.preventDefault();
      e.stopPropagation();
      window.location.href = publicBase();
    }
  }, true);
})();
