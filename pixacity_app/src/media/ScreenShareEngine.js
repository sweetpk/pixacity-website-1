export function isScreenShareSupported(isMobileDevice = false) {
  if (isMobileDevice) return false;
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function')
  );
}

export class ScreenShareEngine {
  constructor() {
    this.stream = null;
    this.onEnded = null;
  }

  async start(onEndedCallback, isMobileDevice = false) {
    if (!isScreenShareSupported(isMobileDevice)) {
      return {
        stream: null,
        unsupported: true,
        error: isMobileDevice
          ? 'Screen sharing is only available on desktop devices.'
          : 'Screen sharing is not supported by this browser.',
      };
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 24, max: 30 },
          width: { max: 1920 },
          height: { max: 1080 },
        },
        audio: false,
      });

      this.stop();
      this.stream = stream;
      this.onEnded = onEndedCallback || null;

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          this.stop(true);
        };
      }

      return { stream, unsupported: false, error: null };
    } catch (err) {
      const cancelled = err?.name === 'AbortError' || err?.name === 'NotAllowedError';
      return {
        stream: null,
        unsupported: false,
        cancelled,
        error: cancelled
          ? 'Screen sharing permission was cancelled.'
          : 'Unable to start screen sharing in this browser.',
      };
    }
  }

  stop(triggerCallback = false) {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.stream = null;
    }
    if (triggerCallback && this.onEnded) {
      const cb = this.onEnded;
      this.onEnded = null;
      cb();
    } else {
      this.onEnded = null;
    }
  }
}
