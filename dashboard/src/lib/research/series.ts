/**
 * Reading /api/quant/experiments/{id}/series/{model}.
 *
 * The endpoint answers with both views of a model's prediction series under
 * their own keys: `folds` (rank IC fold by fold, and through time) and
 * `spread_curve` (the top-minus-bottom path). Each view carries its own
 * status, "ok" or "unavailable". A refusal (nothing stored on this
 * deployment) has neither key and is read as it is.
 */

interface View { status?: string; detail?: string }

export interface SeriesAnswer<F, C> {
  status?: string
  experiment_id?: string
  model_id?: string
  target?: string
  message?: string | null
  reason?: string | null
  remedy?: string | null
  detail?: unknown
  folds?: (F & View) | unknown[]
  spread_curve?: C & View
}

/** The fold view, or the answer itself when it is a refusal or already flat. */
export function foldView<F extends object>(answer: SeriesAnswer<F, object>): (F & View) | SeriesAnswer<F, object> {
  const folds = answer.folds
  if (!folds || Array.isArray(folds)) return answer
  return folds.status === 'ok'
    ? folds
    : { status: 'unavailable', detail: folds.detail ?? 'The fold series could not be summarized.' } as F & View
}

/** The spread curve as an availability payload: AVAILABLE with its fields,
 *  or INSUFFICIENT_DATA saying why the stored series made no curve. */
export function curveView<C extends object>(answer: SeriesAnswer<object, C>): (C & View & { experiment_id?: string }) | SeriesAnswer<object, C> {
  const curve = answer.spread_curve
  if (!curve) return answer.status === 'ok' ? { ...answer, status: 'AVAILABLE' } : answer
  if (curve.status === 'ok') return { ...curve, status: 'AVAILABLE', experiment_id: answer.experiment_id }
  return {
    status: 'INSUFFICIENT_DATA',
    message: 'A prediction series is stored for this model, but no spread curve could be built from it.',
    reason: 'INSUFFICIENT_SERIES',
    detail: curve.detail ? { note: curve.detail } : undefined,
    experiment_id: answer.experiment_id,
    model_id: answer.model_id,
    target: answer.target,
  }
}
