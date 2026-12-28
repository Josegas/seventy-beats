// Plain words for what the camera reports. Codes come from ValidationCode and SmartSpectraErrorCode.
export const VALIDATION = {
  0: ['Ok', ''],
  1: ['NoFaceFound', 'I can’t see your face. Sit in front of the camera.'],
  2: ['MultipleFacesFound', 'More than one face. One person at a time.'],
  3: ['FaceNotCentered', 'Move to the center.'],
  4: ['FaceSizeOutOfRange', 'Move a little closer or farther.'],
  5: ['TooDark', 'Too dark. Face a lamp or a window.'],
  6: ['TooBright', 'Too much light on your face. Move the lamp away, or turn a little.'],
  7: ['ChestNotVisible', 'Move back. Your head and shoulders must both fit.'],
  10: ['CameraTuning', 'Adjusting the camera. Hold still.'],
  11: ['FrameRateTooLow', 'The camera is too slow. Add more light.'],
  12: ['ExcessiveMotion', 'Hold still for a moment.'],
  13: ['FaceTooClose', 'Move back a little.'],
  14: ['FaceTooFar', 'Come a little closer.'],
  15: ['FaceTooHigh', 'Too high in the picture. Open the laptop a little more, or sit lower.'],
  16: ['FaceTooLow', 'Too low in the picture. Close the laptop a little, or sit taller.'],
  17: ['FaceNotForward', 'Look straight at the screen.'],
};

const PROBLEMS = {
  'no-key': 'Paste your Presage key first. Or try the simulated heart, which needs no key.',
  'bad-key': 'That does not look like a key. Copy it again, whole and without spaces.',
  'no-camera': 'No camera found. Connect one and try again.',
  'not-allowed': 'This computer did not let the app use the camera. Allow it in the system settings and try again.',
  'page-not-allowed': 'The browser did not let this page use the camera. Allow it next to the address, and try again.',
  2: 'Presage did not accept the key. Paste it again.',
  4: 'This Presage key has no credits left.',
  5: 'No connection to Presage. It needs the internet to check the key.',
  6: 'Presage’s server is not answering. Try again in a few minutes.',
  7: 'The camera is not available. Close other apps that use it and try again.',
  13: 'This Presage key cannot read pulse.',
  14: 'The camera was too slow for a good reading. Add light in front of you and try again.',
  'still-on': 'The camera did not confirm that it is off. Quit the app to be sure.',
};
export const problem = reason => PROBLEMS[reason] ?? `The reading stopped (code ${reason ?? 'unknown'}). Try again.`;
