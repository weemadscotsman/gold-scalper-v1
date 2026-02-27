import { Bar } from '../types';

export const calculateSMA = (data: number[], period: number): number => {
  if (data.length < period) return NaN;
  const slice = data.slice(-period);
  const sum = slice.reduce((a, b) => a + b, 0);
  return sum / period;
};

// RMA is essentially an EMA with alpha = 1/length
export const calculateRMA = (current: number, previous: number, length: number): number => {
  const alpha = 1 / length;
  return alpha * current + (1 - alpha) * previous;
};

export const calculateEMA = (current: number, previous: number, length: number): number => {
  const alpha = 2 / (length + 1);
  return alpha * current + (1 - alpha) * previous;
};

export const calculateTrueRange = (current: Bar, prev: Bar | null): number => {
  if (!prev) return current.high - current.low;
  const hl = current.high - current.low;
  const hc = Math.abs(current.high - prev.close);
  const lc = Math.abs(current.low - prev.close);
  return Math.max(hl, hc, lc);
};
