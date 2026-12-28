// The only page that gets the camera. Nobody sees this window: it has no picture, no sound and no internet.
// It hands every frame to the app's main process and forgets it.
try {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' } });
  const [track] = stream.getVideoTracks(), frames = new MediaStreamTrackProcessor({ track }).readable.getReader();
  for (;;) {
    const { value: frame, done } = await frames.read();
    if (done) break;
    const pixels = new Uint8Array(frame.allocationSize({ format: 'RGBA' }));
    await frame.copyTo(pixels, { format: 'RGBA' });
    window.eye.frame(frame.timestamp / 1e6, frame.visibleRect.width, frame.visibleRect.height, pixels);
    frame.close();
  }
  window.eye.ended('NotReadableError'); // for example, the camera was unplugged
} catch (error) { window.eye.ended(error.name); }
