// How the player starts, stops and moves a film on this Chromium, in place of src/inject/video/playback.ts.
//
// A film can only be decoded from a complete picture on. After a move the browser therefore begins at the last one
// before the new spot, up to ten seconds earlier, and hands the TV's decoder everything from there in one go. The TV
// shows all of it (upstream patch 0023 marks nothing as "not to be shown"): on screen the film raced to its new spot.
// Pausing alone only puts that off, because a paused film sends the first picture and the rest when it goes on.
//
// So the picture is covered and the sound is off while that happens, the film waits at its new spot until the TV must
// be through, and then goes on. The page is not told of the pause and the sound: some sites answer a pause with an ad,
// and players keep "sound off" for the next film.

/** The browser's clock stops 0.3 s after the new spot until the pictures up to there have been sent. */
const SENT_AFTER = 0.35;
/** As many pictures as belong to the new spot itself: half a second, at 60 a second. */
const OWN_FRAMES = 30;
/** What the TV is given to get its decoder ready, and for each picture. It does not tell when it is through. */
const LOAD_MS = 500;
const FRAME_MS = 1000 / 60;
const LONGEST_WAIT_MS = 4_500;
/** Something else is wrong then, and the viewer should see what. */
const GIVE_UP_MS = 25_000;

export function createPlayback(video, root, onChange) {
  /** What the viewer wants, while the film itself may be doing something else. */
  let wanted = !video.paused;
  /** '' | 'moving' until the browser is at the new spot | 'sending' the pictures | 'waiting' for the TV */
  let stage = '';
  /** Moved while paused: the pictures come with the next start. */
  let owed = false;
  let quieted = false;
  let spot = 0;
  let frames = 0;
  let readyAt = 0;
  let begun = 0;
  let timer = 0;
  let ended = false;
  const count = () => video.getVideoPlaybackQuality().totalVideoFrames;

  // One step short of black, which nobody can see: the TV's picture is under a hole in the page, and Chromium leaves
  // the hole out while something covers it completely.
  const shade = document.createElement('div');
  shade.className = 'shade';
  shade.hidden = true;
  shade.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.996);pointer-events:none';
  const ring = document.createElement('div');
  ring.style.cssText = 'position:absolute;left:50%;top:50%;width:9vmin;height:9vmin;margin:-4.5vmin;box-sizing:border-box;' +
    'border:.8vmin solid rgba(255,255,255,.2);border-top-color:var(--a);border-radius:50%';
  ring.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(1turn)' }], { duration: 900, iterations: Infinity });
  shade.append(ring);
  root.prepend(shade);
  const cover = on => {
    if (on && shade.hidden) ring.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], 300);
    shade.hidden = !on;
  };

  // Our own doings, which the page is not to hear of.
  const kept = { play: 0, pause: 0, volumechange: 0 };
  let unheardPause = false;
  let announcing = false;
  const start = () => {
    if (!video.paused) return Promise.resolve();
    kept.play++;
    unheardPause = false;
    return video.play();
  };
  const stop = () => {
    if (video.paused) return;
    kept.pause++;
    unheardPause = true;
    video.pause();
  };
  const sound = on => {
    if (on ? !quieted : quieted || video.muted) return;
    quieted = !on;
    kept.volumechange++;
    video.muted = !on;
  };

  const finish = () => {
    clearInterval(timer);
    stage = '';
    sound(true);
    // Starting a film that is over would show it from the beginning.
    if (video.ended) wanted = false;
    if (wanted) {
      start().catch(() => {
        wanted = false;
        onChange();
      });
    } else if (!video.paused) video.pause();
    else if (unheardPause) {
      unheardPause = false;
      announcing = true;
      video.dispatchEvent(new Event('pause'));
      announcing = false;
    }
    cover(false);
    onChange();
  };

  const look = () => {
    const now = performance.now();
    if (video.ended || video.error || now - begun > GIVE_UP_MS) return finish();
    // The site has paused it. The rest comes with the next start.
    if (stage === 'sending' && video.paused && !wanted) {
      owed = true;
      return finish();
    }
    if (stage === 'sending' && video.currentTime >= spot + SENT_AFTER) {
      const extra = Math.max(0, count() - frames - OWN_FRAMES);
      // On a slow network they have only just come, long after the decoder was ready for them.
      readyAt = Math.max(readyAt, now) + Math.min(extra * FRAME_MS, LONGEST_WAIT_MS);
      stage = 'waiting';
      // Nothing of the film is missed that way. For a moment it is not worth it.
      if (readyAt - now > 200) stop();
    }
    if (stage === 'waiting' && now >= readyAt) finish();
  };
  /** The pictures are on their way, and will be `ready` ms after the TV has begun with them. */
  const send = ready => {
    stage = 'sending';
    owed = false;
    spot = video.currentTime;
    begun = performance.now();
    readyAt = begun + ready;
    clearInterval(timer);
    timer = setInterval(look, 40);
  };

  const onSeeking = () => {
    if (ended) return;
    if (!stage) wanted = !video.paused;
    clearInterval(timer);
    stage = 'moving';
    frames = count();
    cover(true);
    if (wanted) sound(false);
  };
  const onSeeked = () => {
    if (ended || video.seeking || stage !== 'moving') return;
    if (!wanted) {
      owed = true;
      return finish();
    }
    send(LOAD_MS);
    start().catch(error => { if (error.name !== 'AbortError' && stage) finish(); });
  };
  const startOwed = () => {
    frames = count();
    wanted = true;
    sound(false);
    cover(true);
    send(0);
  };

  const scope = video.getRootNode() === document ? window : video.getRootNode();
  const onChanged = event => {
    if (event.target !== video || announcing) return;
    if (kept[event.type] > 0) {
      kept[event.type]--;
      event.stopImmediatePropagation();
    } else if (ended || event.type === 'volumechange') return;
    else if (event.type === 'play' && owed) startOwed();
    // The site's own doing. A film that has come to its end pauses as well.
    else if (stage && event.type === 'pause') wanted = false;
  };
  for (const type in kept) scope.addEventListener(type, onChanged, true);
  video.addEventListener('seeking', onSeeking);
  video.addEventListener('seeked', onSeeked);

  return {
    paused: () => (stage ? !wanted : video.paused),
    play() {
      if (stage) {
        wanted = true;
        onChange();
        return Promise.resolve();
      }
      if (owed && video.paused) startOwed();
      return video.play().catch(error => {
        wanted = false;
        if (stage) finish();
        throw error;
      });
    },
    pause() {
      wanted = false;
      // Once they are being sent, the pictures up to the new spot have to go through first.
      if (stage !== 'sending') video.pause();
      if (stage) onChange();
    },
    end() {
      if (stage) finish();
      ended = true;
      shade.remove();
      video.removeEventListener('seeking', onSeeking);
      video.removeEventListener('seeked', onSeeked);
      // What we just did is still to be announced.
      setTimeout(() => { for (const type in kept) scope.removeEventListener(type, onChanged, true); }, 1_000);
    },
  };
}
