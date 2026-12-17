import { useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import Button from "./Button";

/**
 * Optional token-called sound (Phase 6). Off by default; only plays
 * after the user explicitly enables it (no autoplay). Preference is
 * a UI setting, not sensitive data, so localStorage is fine.
 */
const SOUND_KEY = "queueless-called-sound";

export function isCalledSoundEnabled() {
  try {
    return window.localStorage.getItem(SOUND_KEY) === "on";
  } catch {
    return false;
  }
}

export function playCalledSound() {
  if (!isCalledSoundEnabled()) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.12, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.6);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.6);
    oscillator.onended = () => context.close();
  } catch {
    /* sound is best-effort */
  }
}

export function CalledSoundToggle() {
  const [enabled, setEnabled] = useState(isCalledSoundEnabled);
  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    try {
      window.localStorage.setItem(SOUND_KEY, next ? "on" : "off");
    } catch {
      /* ignore */
    }
    if (next) {
      // User gesture: safe to preview the sound once.
      window.setTimeout(playCalledSound, 50);
    }
  };
  return (
    <Button
      variant="secondary"
      onClick={toggle}
      aria-pressed={enabled}
      title="Play a sound when your token is called"
    >
      {enabled ? (
        <Volume2 className="h-4 w-4" aria-hidden="true" />
      ) : (
        <VolumeX className="h-4 w-4" aria-hidden="true" />
      )}
      {enabled ? "Sound on" : "Sound off"}
    </Button>
  );
}
