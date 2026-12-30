// Data a face can show. Each field has a stable numeric code shared with the Monkey C engine
// (engine/source/DialedData.mc). Values are in canonical units: meters, °C, seconds, Pa.

export type FieldKind =
  | 'int' | 'count' | 'percent' | 'distance' | 'temp' | 'timeOfDay' | 'duration' | 'string'
  | 'altitude' | 'pressure' | 'hours' | 'condition' | 'highLow';

export interface FieldDef {
  id: FieldId;
  code: number;
  label: string;
  short: string; // short label for watch text, e.g. "BPM"
  kind: FieldKind;
  unit?: string; // metric unit
  unitImperial?: string;
  icon: string;
  sample: number | string;
  min: number; max: number; step?: number; // sample scrubber range
  goal?: 'device' | number; // progress denominator; number is a default in canonical units
  goalLabel?: string;
  group: 'Health' | 'Activity' | 'Training' | 'Weather & sun' | 'Watch';
  note?: string; // per-device support note
  solarOnly?: boolean;
}

export type FieldId =
  | 'heartRate' | 'restingHR' | 'steps' | 'calories' | 'floors' | 'activeMinutes' | 'distance'
  | 'battery' | 'batteryDays' | 'bodyBattery' | 'stress' | 'pulseOx' | 'respiration'
  | 'temperature' | 'weather' | 'highLow' | 'sunrise' | 'sunset' | 'nextSun'
  | 'notifications' | 'nextEvent' | 'vo2max' | 'recoveryTime' | 'trainingStatus'
  | 'weeklyRun' | 'weeklyBike' | 'race5k' | 'race10k' | 'raceHalf' | 'raceMarathon'
  | 'altitude' | 'pressure' | 'solar';

export const FIELDS: FieldDef[] = [
  { id: 'heartRate', code: 1, label: 'Heart rate', short: 'BPM', kind: 'int', unit: 'bpm', icon: 'heart', sample: 62, min: 40, max: 190, goal: 200, group: 'Health' },
  { id: 'restingHR', code: 32, label: 'Resting heart rate', short: 'RHR', kind: 'int', unit: 'bpm', icon: 'heart-pulse', sample: 52, min: 35, max: 90, goal: 100, group: 'Health' },
  { id: 'bodyBattery', code: 9, label: 'Body Battery', short: 'BB', kind: 'int', icon: 'zap', sample: 68, min: 0, max: 100, goal: 100, group: 'Health' },
  { id: 'stress', code: 10, label: 'Stress', short: 'STRESS', kind: 'int', icon: 'activity', sample: 24, min: 0, max: 100, goal: 100, group: 'Health' },
  { id: 'pulseOx', code: 20, label: 'Pulse Ox', short: 'SPO2', kind: 'percent', unit: '%', icon: 'droplet', sample: 97, min: 80, max: 100, goal: 100, group: 'Health' },
  { id: 'respiration', code: 21, label: 'Respiration', short: 'BRPM', kind: 'int', unit: 'brpm', icon: 'wind', sample: 14, min: 8, max: 30, goal: 30, group: 'Health' },

  { id: 'steps', code: 2, label: 'Steps', short: 'STEPS', kind: 'count', icon: 'footprints', sample: 8432, min: 0, max: 25000, step: 1, goal: 'device', goalLabel: 'Step goal (from the watch)', group: 'Activity' },
  { id: 'calories', code: 3, label: 'Calories', short: 'KCAL', kind: 'count', unit: 'kcal', icon: 'flame', sample: 1840, min: 0, max: 4000, goal: 2500, group: 'Activity' },
  { id: 'floors', code: 4, label: 'Floors climbed', short: 'FLOORS', kind: 'int', icon: 'trending-up', sample: 7, min: 0, max: 40, goal: 'device', goalLabel: 'Floors goal (from the watch)', group: 'Activity' },
  { id: 'activeMinutes', code: 5, label: 'Intensity minutes (week)', short: 'MIN', kind: 'int', unit: 'min', icon: 'timer', sample: 95, min: 0, max: 300, goal: 'device', goalLabel: 'Weekly goal (from the watch)', group: 'Activity' },
  { id: 'distance', code: 6, label: 'Distance today', short: 'DIST', kind: 'distance', unit: 'km', unitImperial: 'mi', icon: 'route', sample: 6200, min: 0, max: 30000, step: 100, goal: 10000, group: 'Activity' },

  { id: 'weeklyRun', code: 24, label: 'Weekly run distance', short: 'RUN', kind: 'distance', unit: 'km', unitImperial: 'mi', icon: 'footprints', sample: 32400, min: 0, max: 120000, step: 100, goal: 40000, group: 'Training' },
  { id: 'weeklyBike', code: 25, label: 'Weekly bike distance', short: 'BIKE', kind: 'distance', unit: 'km', unitImperial: 'mi', icon: 'bike', sample: 54000, min: 0, max: 300000, step: 500, goal: 100000, group: 'Training' },
  { id: 'vo2max', code: 17, label: 'VO2 max (running)', short: 'VO2', kind: 'int', icon: 'gauge', sample: 54, min: 30, max: 80, goal: 80, group: 'Training' },
  { id: 'recoveryTime', code: 18, label: 'Recovery time', short: 'REC', kind: 'hours', unit: 'h', icon: 'clock', sample: 1080, min: 0, max: 5760, step: 60, goal: 5760, group: 'Training', note: 'Value from the watch in minutes, shown in hours.' },
  { id: 'trainingStatus', code: 19, label: 'Training status', short: 'STATUS', kind: 'string', icon: 'trophy', sample: 'Productive', min: 0, max: 0, group: 'Training' },
  { id: 'race5k', code: 26, label: 'Race predictor 5K', short: '5K', kind: 'duration', icon: 'flag', sample: 1230, min: 900, max: 2400, step: 5, group: 'Training' },
  { id: 'race10k', code: 27, label: 'Race predictor 10K', short: '10K', kind: 'duration', icon: 'flag', sample: 2580, min: 1800, max: 4800, step: 5, group: 'Training' },
  { id: 'raceHalf', code: 28, label: 'Race predictor half', short: 'HALF', kind: 'duration', icon: 'flag', sample: 5700, min: 3600, max: 10800, step: 10, group: 'Training' },
  { id: 'raceMarathon', code: 29, label: 'Race predictor marathon', short: 'MARA', kind: 'duration', icon: 'flag', sample: 12300, min: 7200, max: 21600, step: 30, group: 'Training' },

  { id: 'temperature', code: 11, label: 'Temperature', short: 'TEMP', kind: 'temp', unit: '°', icon: 'thermometer', sample: 14, min: -20, max: 40, group: 'Weather & sun', note: 'From Garmin Connect weather on the phone.' },
  { id: 'weather', code: 12, label: 'Weather condition', short: 'WX', kind: 'condition', icon: 'cloud-sun', sample: 1, min: 0, max: 8, step: 1, group: 'Weather & sun' },
  { id: 'highLow', code: 13, label: 'High / low', short: 'H/L', kind: 'highLow', icon: 'thermometer', sample: 17, min: -20, max: 40, group: 'Weather & sun', note: 'Sample shows high; low is 8° below.' },
  { id: 'sunrise', code: 14, label: 'Sunrise', short: 'RISE', kind: 'timeOfDay', icon: 'sunrise', sample: 28680, min: 14400, max: 36000, step: 60, group: 'Weather & sun' },
  { id: 'sunset', code: 15, label: 'Sunset', short: 'SET', kind: 'timeOfDay', icon: 'sunset', sample: 61920, min: 54000, max: 77400, step: 60, group: 'Weather & sun' },
  { id: 'nextSun', code: 33, label: 'Next sunrise/sunset', short: 'SUN', kind: 'timeOfDay', icon: 'sunset', sample: 61920, min: 0, max: 86340, step: 60, group: 'Weather & sun' },

  { id: 'battery', code: 7, label: 'Battery', short: 'BATT', kind: 'percent', unit: '%', icon: 'battery-medium', sample: 76, min: 0, max: 100, goal: 100, group: 'Watch' },
  { id: 'batteryDays', code: 8, label: 'Battery days left', short: 'DAYS', kind: 'int', unit: 'd', icon: 'battery-medium', sample: 9, min: 0, max: 30, goal: 30, group: 'Watch' },
  { id: 'notifications', code: 16, label: 'Notifications', short: 'MSG', kind: 'int', icon: 'bell', sample: 3, min: 0, max: 20, goal: 10, group: 'Watch' },
  { id: 'nextEvent', code: 31, label: 'Next calendar event', short: 'NEXT', kind: 'string', icon: 'calendar', sample: '10:30', min: 0, max: 0, group: 'Watch' },
  { id: 'altitude', code: 22, label: 'Altitude', short: 'ALT', kind: 'altitude', unit: 'm', unitImperial: 'ft', icon: 'mountain', sample: 42, min: -100, max: 4000, group: 'Watch' },
  { id: 'pressure', code: 23, label: 'Barometer', short: 'HPA', kind: 'pressure', unit: 'hPa', icon: 'gauge', sample: 101320, min: 95000, max: 105000, step: 10, group: 'Watch' },
  { id: 'solar', code: 30, label: 'Solar intensity', short: 'SUN', kind: 'percent', unit: '%', icon: 'sun', sample: 40, min: 0, max: 100, goal: 100, group: 'Watch', solarOnly: true, note: 'Solar models only; shows -- elsewhere.' },
];

export const FIELD_BY_ID = Object.fromEntries(FIELDS.map((f) => [f.id, f])) as Record<FieldId, FieldDef>;
export const FIELD_BY_CODE = Object.fromEntries(FIELDS.map((f) => [f.code, f])) as Record<number, FieldDef>;

export const FIELD_GROUPS: FieldDef['group'][] = ['Health', 'Activity', 'Training', 'Weather & sun', 'Watch'];

/** Fields that make sense on a progress gauge (they have a goal or a natural maximum). */
export const GOAL_FIELDS = FIELDS.filter((f) => f.goal !== undefined);

export function isFieldId(x: unknown): x is FieldId {
  return typeof x === 'string' && Object.hasOwn(FIELD_BY_ID, x);
}

/** Weather condition groups. The engine maps Garmin's 54 Weather.CONDITION_* codes onto these. */
export const WEATHER_GROUPS = [
  { name: 'Clear', icon: 'sun' },
  { name: 'Partly cloudy', icon: 'cloud-sun' },
  { name: 'Cloudy', icon: 'cloud' },
  { name: 'Rain', icon: 'cloud-rain' },
  { name: 'Snow', icon: 'cloud-snow' },
  { name: 'Storm', icon: 'cloud-lightning' },
  { name: 'Fog', icon: 'cloud-fog' },
  { name: 'Wind', icon: 'wind' },
  { name: '--', icon: 'cloud' },
];

/** Garmin Weather.CONDITION_* (0..53) to WEATHER_GROUPS index. Mirrored in DialedData.mc. */
export const CONDITION_TO_GROUP = [
  0, 1, 2, 3, 4, 7, 5, 4, 6, 6, 3, 3, 5, 3, 3, 3, 4, 4, 4, 4, 2, 4, 1, 0, 3, 3, 3, 3, 5, 6,
  6, 3, 7, 6, 4, 6, 7, 7, 6, 6, 0, 7, 7, 4, 4, 3, 4, 4, 4, 3, 4, 4, 1, 8,
];

/** Sample values for the preview, keyed by field id. */
export type SampleData = Record<FieldId, number | string | null>;

export function defaultSamples(): SampleData {
  return Object.fromEntries(FIELDS.map((f) => [f.id, f.sample])) as SampleData;
}

/** Device goals used in the preview for fields whose goal comes from the watch. */
export const SAMPLE_DEVICE_GOALS: Partial<Record<FieldId, number>> = {
  steps: 10000,
  floors: 10,
  activeMinutes: 150,
};
