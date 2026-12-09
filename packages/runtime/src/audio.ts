import { Howl, Howler } from 'howler';

export interface ChannelVolumes {
  bgm: number;
  voice: number;
  se: number;
}

/**
 * Three-channel Visual Novel Audio Manager (BGM / Voice / SE) powered by Howler.js.
 * - BGM: loops continuously with smooth fade-in/fade-out; avoids restarting identical tracks.
 * - Voice: exclusive single-line channel (stops previous voice when advancing dialogue).
 * - SE: fire-and-forget overlapping sound effects.
 */
export class VnAudioManager {
  private currentBgmSrc: string | null = null;
  private currentBgmHowl: Howl | null = null;
  private currentVoiceHowl: Howl | null = null;
  private volumes: ChannelVolumes = { bgm: 0.7, voice: 1.0, se: 0.85 };
  private muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
    Howler.mute(muted);
  }

  isMuted(): boolean {
    return this.muted;
  }

  setChannelVolume(channel: keyof ChannelVolumes, volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    this.volumes[channel] = clamped;
    if (channel === 'bgm' && this.currentBgmHowl) {
      this.currentBgmHowl.volume(clamped);
    }
    if (channel === 'voice' && this.currentVoiceHowl) {
      this.currentVoiceHowl.volume(clamped);
    }
  }

  playBgm(src: string | null, volumeMultiplier = 1.0, fadeMs = 600): void {
    if (!src) {
      this.stopBgm(fadeMs);
      return;
    }
    if (this.currentBgmSrc === src && this.currentBgmHowl) {
      return;
    }

    // Fade out previous BGM cleanly
    this.stopBgm(Math.min(400, fadeMs));

    const targetVol = Math.max(0, Math.min(1, this.volumes.bgm * volumeMultiplier));
    const howl = new Howl({
      src: [src],
      html5: src.startsWith('blob:'),
      loop: true,
      volume: fadeMs > 0 ? 0 : targetVol,
    });

    howl.play();
    if (fadeMs > 0) {
      howl.fade(0, targetVol, fadeMs);
    }

    this.currentBgmSrc = src;
    this.currentBgmHowl = howl;
  }

  stopBgm(fadeMs = 400): void {
    const prev = this.currentBgmHowl;
    this.currentBgmSrc = null;
    this.currentBgmHowl = null;
    if (!prev) return;

    if (fadeMs > 0 && prev.playing()) {
      prev.fade(prev.volume(), 0, fadeMs);
      window.setTimeout(() => {
        prev.stop();
        prev.unload();
      }, fadeMs + 40);
    } else {
      prev.stop();
      prev.unload();
    }
  }

  playVoice(src: string | null | undefined): void {
    this.stopVoice();
    if (!src) return;
    const howl = new Howl({
      src: [src],
      html5: src.startsWith('blob:'),
      loop: false,
      volume: this.volumes.voice,
    });
    howl.play();
    this.currentVoiceHowl = howl;
  }

  stopVoice(): void {
    if (this.currentVoiceHowl) {
      this.currentVoiceHowl.stop();
      this.currentVoiceHowl.unload();
      this.currentVoiceHowl = null;
    }
  }

  playSe(src: string | null | undefined): void {
    if (!src) return;
    const howl = new Howl({
      src: [src],
      html5: src.startsWith('blob:'),
      loop: false,
      volume: this.volumes.se,
      onend: () => {
        howl.unload();
      },
    });
    howl.play();
  }

  destroy(): void {
    this.stopBgm(0);
    this.stopVoice();
  }
}
