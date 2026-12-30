/**
 * How finely every view asks for a curve: samples per series. More than a plot
 * is wide, so smoothing and an enlarged chart have real points to work on, and
 * the same for every view, so they share one read.
 */
export const POINTS_PER_SERIES = 2000;
