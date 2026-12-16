// 换成自己的音乐：从手机选一首歌在本机播放，不上传服务器。
// 内置音乐是《祝你生日快乐》；选了自己的歌后内置音乐静默，
// 点「内置」或「生日歌」切回内置，点右上角音乐钮或按 M 暂停/继续自己的歌。
(function () {
  var btnMyMusic = document.getElementById('btn-my-music');
  var musicInput = document.getElementById('music-input');
  var chip = document.getElementById('my-music-chip');
  var chipName = document.getElementById('my-music-name');
  var btnToggle = document.getElementById('btn-my-music-toggle');
  var btnBuiltin = document.getElementById('btn-my-music-builtin');
  var btnSound = document.getElementById('btn-sound');
  var btnMusicNext = document.getElementById('btn-music-next');
  if (!btnMyMusic || !musicInput || !chip) return;

  var audio = new Audio();
  audio.loop = true;
  audio.preload = 'auto';

  var customSelected = false; // 自己的歌已选上（播放中或暂停中）
  var objectUrl = null;
  var songTitle = '';

  function syncUI() {
    chip.classList.toggle('hidden', !customSelected);
    chip.classList.toggle('playing', customSelected && !audio.paused);
    btnMyMusic.classList.toggle('active', customSelected);
    var playing = customSelected && !audio.paused;
    btnToggle.textContent = playing ? '暂停' : '播放';
    btnToggle.setAttribute('aria-label', playing ? '暂停我的音乐' : '播放我的音乐');
    if (btnSound && customSelected) {
      btnSound.setAttribute('aria-pressed', String(playing));
      btnSound.title = (playing ? '暂停' : '播放') + '我的音乐 (M)';
      btnSound.setAttribute('aria-label', (playing ? '暂停' : '播放') + '我的音乐');
    }
  }

  function setMediaSession() {
    try {
      if ('mediaSession' in navigator && window.MediaMetadata) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: songTitle || '我的音乐',
          artist: '祝司一凡24岁生日快乐'
        });
        navigator.mediaSession.setActionHandler('play', function () { playCustom(); });
        navigator.mediaSession.setActionHandler('pause', function () { audio.pause(); });
      }
    } catch (e) { /* 不支持就跳过 */ }
  }

  function playCustom() {
    var p = audio.play();
    if (p && p.catch) {
      p.catch(function () {
        // 浏览器拦下了自动播放：留在暂停态，用户点「播放」即可
        syncUI();
      });
    }
  }

  function stopBuiltinIfPlaying() {
    // 内置音乐正在响时点一下音乐钮停掉它；只是待解锁时不用动，
    // window.__customMusicActive 会挡住它被任意点击唤醒。
    if (btnSound && btnSound.classList.contains('active')) btnSound.click();
  }

  function startCustom(file) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    songTitle = file.name.replace(/\.[^.]+$/, '');
    chipName.textContent = songTitle;
    chipName.title = file.name;
    window.__customMusicActive = true;
    stopBuiltinIfPlaying();
    customSelected = true;
    audio.src = objectUrl;
    setMediaSession();
    playCustom();
    syncUI();
  }

  // 卸下自己的歌。resumeBuiltin=true 时顺手把内置音乐打开；
  // 经「生日歌」切回时由原版播放逻辑自己打开，这里只清理。
  function leaveCustom(resumeBuiltin) {
    customSelected = false;
    window.__customMusicActive = false;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    syncUI();
    if (resumeBuiltin && btnSound && !btnSound.classList.contains('active')) {
      btnSound.click();
    }
  }

  function toggleCustom() {
    if (!customSelected) return;
    if (audio.paused) playCustom();
    else audio.pause();
  }

  btnMyMusic.addEventListener('click', function () { musicInput.click(); });

  musicInput.addEventListener('change', function () {
    var file = musicInput.files && musicInput.files[0];
    musicInput.value = ''; // 允许下次再选同一首
    if (!file) return;
    var looksAudio = /^audio\//.test(file.type) ||
      /\.(mp3|m4a|aac|ogg|oga|wav|flac|opus)$/i.test(file.name);
    if (!looksAudio) {
      chipName.textContent = '这个文件放不了，换一首歌试试';
      chip.classList.remove('hidden');
      if (!customSelected) {
        setTimeout(function () { if (!customSelected) chip.classList.add('hidden'); }, 3200);
      }
      return;
    }
    startCustom(file);
  });

  btnToggle.addEventListener('click', toggleCustom);
  btnBuiltin.addEventListener('click', function () { leaveCustom(true); });

  audio.addEventListener('play', syncUI);
  audio.addEventListener('pause', syncUI);
  audio.addEventListener('error', function () {
    if (!customSelected) return;
    chipName.textContent = '这首歌放不了，换一首试试';
    syncUI();
  });

  // 自己的歌在场时，右上角音乐钮改成暂停/继续自己的歌，
  // 不让原版逻辑把内置音乐 toggle 起来。
  window.addEventListener('click', function (e) {
    if (!customSelected || !e.target.closest) return;
    if (e.target.closest('#btn-sound')) {
      e.stopPropagation();
      e.preventDefault();
      toggleCustom();
    } else if (e.target.closest('#btn-music-next')) {
      // 生日歌 = 切回内置《祝你生日快乐》：只清理自己的歌，放行原版播放
      leaveCustom(false);
    }
  }, true);

  window.addEventListener('keydown', function (e) {
    if (!customSelected || e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' ||
              t.tagName === 'SELECT' || t.isContentEditable)) return;
    var key = (e.key || '').toLowerCase();
    if (key === 'm') {
      e.stopPropagation();
      toggleCustom();
    } else if (key === 'n') {
      leaveCustom(false); // 放行原版 N 播放生日歌
    }
  }, true);

  syncUI();
})();

// 工具栏「分享」由 assets/share-link.js 接管：链接指向当前页面，
// 照片、祝福、署名和主题编码进链接，对方打开就是这棵树（生日歌+照片挂树）。
