/**
 * How the player starts and stops the film it shows. The app with its own Chromium has another (chromium/playback.js),
 * which stands in for the viewer's film while the TV gets to the spot it was moved to.
 */
export function createPlayback(video: HTMLVideoElement, _root: ShadowRoot, _onChange: () => void) {
  return {
    paused: () => video.paused,
    play: (): Promise<void> => video.play(),
    pause: () => video.pause(),
    end() {},
  };
}
