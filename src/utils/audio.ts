let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {
      // Ignore autoplay blocks before first user gesture
    });
  }
  return sharedAudioCtx;
}

/**
 * ปลุก AudioContext เมื่อผู้ใช้แตะปุ่มบนเบราว์เซอร์มือถือ (จำเป็นสำหรับ iOS/Chrome Android)
 */
export function unlockAudioEngine(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

/**
 * สร้างเสียงแจ้งเตือนแบบสังเคราะห์ด้วย Web Audio API (ไม่ต้องใช้ไฟล์ MP3/WAV ภายนอก)
 * - 'up': โทนเสียงขาขึ้น 2 จังหวะ (C5 -> E5 -> G5)
 * - 'down': โทนเสียงขาลงเตือนแนวรับ (G4 -> D4)
 * - 'test': โทนเสียงทดสอบระบบ Chime ชัดเจน
 */
export function playAlertChime(type: 'up' | 'down' | 'test' = 'test'): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  const playTone = (
    freq: number,
    startOffset: number,
    duration: number,
    oscType: OscillatorType = 'triangle',
    peakGain = 0.22
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = oscType;
    osc.frequency.setValueAtTime(freq, now + startOffset);

    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };

  if (type === 'up') {
    playTone(523.25, 0, 0.16, 'triangle', 0.24);
    playTone(659.25, 0.12, 0.18, 'triangle', 0.24);
    playTone(783.99, 0.24, 0.34, 'sine', 0.26);
  } else if (type === 'down') {
    playTone(440.0, 0, 0.2, 'sawtooth', 0.14);
    playTone(329.63, 0.18, 0.36, 'triangle', 0.22);
  } else {
    playTone(587.33, 0, 0.15, 'triangle', 0.22);
    playTone(880.0, 0.14, 0.32, 'sine', 0.24);
  }
}
