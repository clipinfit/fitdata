import { compareDecimal } from "./decimal.js";
import type { MetricAmount, ValidationIssue } from "./index.js";

export type MetricDefinition = {
  units: readonly string[];
  minimum?: number;
  maximum?: number;
  integer?: boolean;
};
export type MetricRegistry = Readonly<Record<string, MetricDefinition>>;

// Shared measurement vocabulary spanning wearables, anthropometry, sleep, and training.
// Uses reviewed UCUM case-sensitive unit codes.
export const measurementMetrics: MetricRegistry = {
  // Cardiovascular
  "fitdata:heart_rate": { units: ["/min"], minimum: 0 },
  "fitdata:heart_rate_mean": { units: ["/min"], minimum: 0 },
  "fitdata:heart_rate_min": { units: ["/min"], minimum: 0 },
  "fitdata:heart_rate_max": { units: ["/min"], minimum: 0 },
  "fitdata:heart_rate_resting": { units: ["/min"], minimum: 0 },
  "fitdata:heart_rate_walking": { units: ["/min"], minimum: 0 },
  "fitdata:heart_rate_walking_mean": { units: ["/min"], minimum: 0 },
  "fitdata:heart_rate_recovery_1min": { units: ["/min"] },
  "fitdata:hrv_sdnn": { units: ["ms"], minimum: 0 },
  "fitdata:hrv_rmssd": { units: ["ms"], minimum: 0 },
  "fitdata:blood_pressure_systolic": { units: ["mm[Hg]", "kPa"], minimum: 0 },
  "fitdata:blood_pressure_diastolic": { units: ["mm[Hg]", "kPa"], minimum: 0 },
  "fitdata:peripheral_perfusion_index": { units: ["%", "1"], minimum: 0 },
  "fitdata:pulse_wave_velocity": { units: ["m/s"], minimum: 0 },

  // Blood & respiratory
  "fitdata:oxygen_saturation": { units: ["%"], minimum: 0, maximum: 100 },
  "fitdata:blood_glucose": { units: ["mg/dL", "mmol/L"], minimum: 0 },
  "fitdata:respiratory_rate": { units: ["/min"], minimum: 0 },
  "fitdata:breathing_disturbances": { units: ["1"], minimum: 0 },
  "fitdata:blood_alcohol": { units: ["mg/dL", "%"], minimum: 0 },
  "fitdata:forced_vital_capacity": { units: ["L", "mL"], minimum: 0 },
  "fitdata:fev1": { units: ["L", "mL"], minimum: 0 },
  "fitdata:peak_expiratory_flow": { units: ["L/min"], minimum: 0 },

  // Body composition & anthropometry (pair with laterality for bilateral limbs)
  "fitdata:height": { units: ["cm", "m", "[in_i]"], minimum: 0 },
  "fitdata:body_mass": { units: ["kg", "[lb_av]"], minimum: 0 },
  "fitdata:body_fat": { units: ["%"], minimum: 0, maximum: 100 },
  "fitdata:body_fat_mass": { units: ["kg", "[lb_av]"], minimum: 0 },
  "fitdata:lean_body_mass": { units: ["kg", "[lb_av]"], minimum: 0 },
  "fitdata:skeletal_muscle_mass": { units: ["kg", "[lb_av]"], minimum: 0 },
  "fitdata:bone_mass": { units: ["kg", "[lb_av]"], minimum: 0 },
  "fitdata:body_water": { units: ["%"], minimum: 0, maximum: 100 },
  "fitdata:body_water_mass": { units: ["kg", "[lb_av]"], minimum: 0 },
  "fitdata:bmi": { units: ["kg/m2"], minimum: 0 },
  "fitdata:body_temperature": { units: ["Cel", "K", "[degF]"] },
  "fitdata:basal_body_temperature": { units: ["Cel", "K", "[degF]"] },
  "fitdata:skin_temperature": { units: ["Cel", "K", "[degF]"] },
  // Differences from a personal baseline. 1 K equals a 1 Cel difference; never apply absolute-scale offsets.
  "fitdata:skin_temperature_deviation": { units: ["K"] },
  "fitdata:skin_temperature_trend_deviation": { units: ["K"] },
  "fitdata:waist_circumference": { units: ["cm", "m", "[in_i]"], minimum: 0 },
  "fitdata:hip_circumference": { units: ["cm", "m", "[in_i]"], minimum: 0 },
  "fitdata:chest_circumference": { units: ["cm", "m", "[in_i]"], minimum: 0 },
  "fitdata:bicep_circumference": { units: ["cm", "m", "[in_i]"], minimum: 0 },
  "fitdata:thigh_circumference": { units: ["cm", "m", "[in_i]"], minimum: 0 },
  "fitdata:calf_circumference": { units: ["cm", "m", "[in_i]"], minimum: 0 },
  "fitdata:neck_circumference": { units: ["cm", "m", "[in_i]"], minimum: 0 },

  // Fitness & activity
  "fitdata:vo2_max": { units: ["mL/min/kg"], minimum: 0 },
  "fitdata:six_minute_walk_distance": { units: ["m"], minimum: 0 },
  "fitdata:distance": { units: ["m", "km", "[mi_i]"], minimum: 0 },
  "fitdata:distance_walking_running": {
    units: ["m", "km", "[mi_i]"],
    minimum: 0,
  },
  "fitdata:distance_cycling": { units: ["m", "km", "[mi_i]"], minimum: 0 },
  "fitdata:distance_swimming": { units: ["m", "km", "[yd_i]"], minimum: 0 },
  "fitdata:distance_snow_sports": { units: ["m", "km", "[mi_i]"], minimum: 0 },
  "fitdata:distance_other": { units: ["m", "km", "[mi_i]"], minimum: 0 },
  "fitdata:duration": { units: ["s", "min", "h", "ms"], minimum: 0 },
  "fitdata:stand_time": { units: ["s", "min"], minimum: 0 },
  "fitdata:exercise_time": { units: ["s", "min"], minimum: 0 },
  "fitdata:active_time": { units: ["s", "min"], minimum: 0 },
  "fitdata:steps": { units: ["1"], minimum: 0, integer: true },
  "fitdata:floors_climbed": { units: ["1"], minimum: 0 },
  "fitdata:flights_climbed": { units: ["1"], minimum: 0 },
  "fitdata:average_met": { units: ["[MET]", "1"], minimum: 0 },
  "fitdata:energy_active": { units: ["kcal", "kJ", "J"], minimum: 0 },
  "fitdata:energy_basal": { units: ["kcal", "kJ", "J"], minimum: 0 },
  "fitdata:energy_total": { units: ["kcal", "kJ", "J"], minimum: 0 },
  "fitdata:mechanical_work": { units: ["kJ", "J"], minimum: 0 },

  // Power, speed, pace, kinematics & route
  "fitdata:power": { units: ["W"], minimum: 0 },
  "fitdata:power_mean": { units: ["W"], minimum: 0 },
  "fitdata:power_max": { units: ["W"], minimum: 0 },
  "fitdata:running_power": { units: ["W"], minimum: 0 },
  "fitdata:speed": { units: ["m/s", "km/h", "[mi_i]/h"], minimum: 0 },
  "fitdata:speed_mean": { units: ["m/s", "km/h", "[mi_i]/h"], minimum: 0 },
  "fitdata:speed_max": { units: ["m/s", "km/h", "[mi_i]/h"], minimum: 0 },
  "fitdata:walking_speed": { units: ["m/s", "km/h", "[mi_i]/h"], minimum: 0 },
  "fitdata:running_speed": { units: ["m/s", "km/h", "[mi_i]/h"], minimum: 0 },
  "fitdata:stair_ascent_speed": { units: ["m/s"], minimum: 0 },
  "fitdata:stair_descent_speed": { units: ["m/s"], minimum: 0 },
  "fitdata:pace": { units: ["s/km", "s/m", "s/[mi_i]"], minimum: 0 },
  "fitdata:cadence": { units: ["/min"], minimum: 0 },
  "fitdata:walking_step_length": { units: ["cm", "m"], minimum: 0 },
  "fitdata:walking_double_support": { units: ["%"], minimum: 0, maximum: 100 },
  "fitdata:walking_asymmetry": { units: ["%"], minimum: 0, maximum: 100 },
  "fitdata:walking_steadiness": { units: ["%"], minimum: 0, maximum: 100 },
  "fitdata:running_vertical_oscillation": { units: ["cm", "mm"], minimum: 0 },
  "fitdata:running_ground_contact_time": { units: ["ms", "s"], minimum: 0 },
  "fitdata:running_stride_length": { units: ["cm", "m"], minimum: 0 },
  "fitdata:running_stance_time_balance": {
    units: ["%"],
    minimum: 0,
    maximum: 100,
  },
  "fitdata:running_vertical_ratio": { units: ["%"], minimum: 0 },
  "fitdata:swimming_strokes": { units: ["1"], minimum: 0, integer: true },
  "fitdata:stroke_rate": { units: ["/min"], minimum: 0 },
  "fitdata:underwater_depth": { units: ["m"], minimum: 0 },
  "fitdata:latitude": { units: ["deg"], minimum: -90, maximum: 90 },
  "fitdata:longitude": { units: ["deg"], minimum: -180, maximum: 180 },
  "fitdata:altitude": { units: ["m"] },
  "fitdata:elevation_gain": { units: ["m"], minimum: 0 },
  "fitdata:elevation_loss": { units: ["m"], minimum: 0 },
  "fitdata:grade": { units: ["%"] },

  // Sleep summary metrics
  "fitdata:sleep_duration": { units: ["s", "min"], minimum: 0 },
  "fitdata:sleep_time_in_bed": { units: ["s", "min"], minimum: 0 },
  "fitdata:sleep_efficiency": { units: ["%"], minimum: 0, maximum: 100 },
  "fitdata:sleep_deep_duration": { units: ["s", "min"], minimum: 0 },
  "fitdata:sleep_rem_duration": { units: ["s", "min"], minimum: 0 },
  "fitdata:sleep_light_duration": { units: ["s", "min"], minimum: 0 },
  "fitdata:sleep_awake_duration": { units: ["s", "min"], minimum: 0 },
  "fitdata:sleep_latency": { units: ["s", "min"], minimum: 0 },

  // Environment & hydration
  "fitdata:air_temperature": { units: ["Cel", "K", "[degF]"] },
  "fitdata:water_temperature": { units: ["Cel", "K", "[degF]"] },
  "fitdata:weather_humidity": { units: ["%"], minimum: 0, maximum: 100 },
  "fitdata:audio_exposure_ambient": { units: ["dB"], minimum: 0 },
  "fitdata:audio_exposure_headphone": { units: ["dB"], minimum: 0 },
  "fitdata:sound_reduction": { units: ["dB"], minimum: 0 },
  "fitdata:time_in_daylight": { units: ["s", "min"], minimum: 0 },
  "fitdata:uv_exposure": { units: ["1"], minimum: 0 },
  "fitdata:inhaler_usage": { units: ["1"], minimum: 0, integer: true },
  "fitdata:water_intake": { units: ["mL", "L", "[foz_us]"], minimum: 0 },

  // Effort, recovery & wellness scores
  "fitdata:physical_effort": { units: ["1"], minimum: 0 },
  "fitdata:workout_effort_score": { units: ["1"], minimum: 0 },
  "fitdata:recovery_score": { units: ["1", "%"], minimum: 0, maximum: 100 },
  "fitdata:stress_score": { units: ["1"], minimum: 0, maximum: 100 },
  "fitdata:energy_reserve": { units: ["1", "%"], minimum: 0, maximum: 100 },
};

/** Create one checker per validation scope to deduplicate unknown-metric warnings. */
export function createMetricValidator(
  registry: MetricRegistry,
  emit: (issue: ValidationIssue) => void,
) {
  const unknownMetrics = new Set<string>();
  const add = (code: string, path: string, message: string) =>
    emit({ code, path, message, severity: "error" });
  function numeric(value: number | string, path: string) {
    const n = Number(value);
    if (!Number.isFinite(n))
      add(
        "numeric_range",
        path,
        "Value exceeds the supported numeric magnitude.",
      );
    if (
      typeof value === "number" &&
      Number.isInteger(n) &&
      !Number.isSafeInteger(n)
    )
      add(
        "unsafe_integer",
        path,
        "Use a decimal string for an integer outside the safe numeric range.",
      );
    return n;
  }
  function amount(a: MetricAmount, path: string) {
    const n = numeric(a.value, `${path}/value`);
    const definition = registry[a.metric];
    if (!definition) {
      if (!unknownMetrics.has(a.metric))
        emit({
          code: "unknown_metric",
          path,
          message: `No built-in unit rule for ${a.metric}; namespaced value retained.`,
          severity: "warning",
        });
      unknownMetrics.add(a.metric);
      return;
    }
    if (!definition.units.includes(a.unit))
      add(
        "metric_unit",
        `${path}/unit`,
        `Unsupported unit ${a.unit} for ${a.metric}.`,
      );
    if (
      (definition.minimum !== undefined &&
        compareDecimal(a.value, definition.minimum) < 0) ||
      (definition.maximum !== undefined &&
        compareDecimal(a.value, definition.maximum) > 0)
    )
      add(
        "metric_range",
        `${path}/value`,
        "Value is outside this metric's structural range.",
      );
    if (
      definition.integer &&
      (typeof a.value === "number"
        ? !Number.isInteger(n)
        : /\.\d*[1-9]/.test(a.value))
    )
      add("integer_metric", path, "Counts must be integral.");
  }
  function amounts(values: MetricAmount[], path: string) {
    const names = new Set<string>();
    values.forEach((a, i) => {
      if (names.has(a.metric))
        add(
          "duplicate_metric",
          `${path}/${i}`,
          "A metric occurs more than once.",
        );
      names.add(a.metric);
      amount(a, `${path}/${i}`);
    });
  }
  return { numeric, amount, amounts };
}
export type MetricValidator = ReturnType<typeof createMetricValidator>;
