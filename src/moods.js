// Moods: light, fog and rock colours. They are only shader values, so a cave can change mood without being rebuilt.
// Colours are linear-light RGB. `gain` values scale each kind of light.
export const MOODS = Object.freeze({
  lantern: {
    label: 'Warm lantern', warm: [1.0, 0.50, 0.17], warmGain: 1.25, crystalA: [0.10, 0.52, 1.0], crystalB: [0.34, 0.26, 1.0], crystalGain: 0.8,
    fungi: [0.16, 0.85, 0.62], fungiGain: 0.55, sky: [0.55, 0.78, 1.0], skyGain: 1.1, fog: [0.011, 0.016, 0.030], fogDensity: 0.020, glow: 0.50, ambient: [0.032, 0.042, 0.072],
    rockA: [0.075, 0.058, 0.050], rockB: [0.27, 0.215, 0.175], moss: 0.05, cap: [0.40, 0.13, 0.09], motes: [1.0, 0.72, 0.42],
  },
  crystal: {
    label: 'Cold crystal', warm: [1.0, 0.52, 0.20], warmGain: 0.7, crystalA: [0.08, 0.62, 1.0], crystalB: [0.55, 0.20, 1.0], crystalGain: 1.2,
    fungi: [0.24, 0.66, 1.0], fungiGain: 0.42, sky: [0.60, 0.80, 1.0], skyGain: 1.0, fog: [0.010, 0.022, 0.046], fogDensity: 0.022, glow: 0.55, ambient: [0.024, 0.046, 0.088],
    rockA: [0.050, 0.060, 0.085], rockB: [0.20, 0.23, 0.30], moss: 0, cap: [0.16, 0.20, 0.42], motes: [0.55, 0.82, 1.0],
  },
  deepgreen: {
    label: 'Deep green', warm: [1.0, 0.60, 0.22], warmGain: 1.0, crystalA: [0.12, 0.95, 0.62], crystalB: [0.10, 0.62, 0.90], crystalGain: 0.7,
    fungi: [0.30, 0.95, 0.44], fungiGain: 0.72, sky: [0.80, 1.0, 0.72], skyGain: 1.15, fog: [0.008, 0.026, 0.020], fogDensity: 0.024, glow: 0.52, ambient: [0.024, 0.056, 0.042],
    rockA: [0.060, 0.066, 0.046], rockB: [0.21, 0.215, 0.145], moss: 0.85, cap: [0.42, 0.20, 0.07], motes: [0.68, 1.0, 0.45],
  },
})
